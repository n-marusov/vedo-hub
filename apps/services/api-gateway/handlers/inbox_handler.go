// @ctx: PostgreSQL-backed (with in-memory fallback) inbox store and HTTP
// handlers for /api/v1/inbox. Persisted in vedo_gateway (KI-044).
package handlers

import (
	"database/sql"
	"log/slog"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// InboxItem is a single notification entry owned by one user.
type InboxItem struct {
	ID              string `json:"id"`
	Kind            string `json:"kind"`
	Title           string `json:"title"`
	Subtitle        string `json:"subtitle"`
	ProjectID       string `json:"projectId,omitempty"`
	MergeRequestIid *int   `json:"mergeRequestIid,omitempty"`
	CommentID       string `json:"commentId,omitempty"`
	CheckID         string `json:"checkId,omitempty"`
	DeepLink        string `json:"deepLink,omitempty"`
	CreatedAt       string `json:"createdAt"`
	Read            bool   `json:"read"`
	Done            bool   `json:"done"`
}

// InboxCounters holds aggregate counters for shell badges and filters.
type InboxCounters struct {
	Unread           int `json:"unread"`
	ReviewRequested  int `json:"reviewRequested"`
	Mentions         int `json:"mentions"`
	Returned         int `json:"returned"`
	FailedValidation int `json:"failedValidation"`
	WaitingForMe     int `json:"waitingForMe"`
}

// InboxStore is a concurrency-safe per-user notification store owned by the
// gateway. When db is set, writes persist to vedo_gateway.inbox_items and the
// store reloads persisted items at startup; nil db keeps the in-memory fallback.
type InboxStore struct {
	mu    sync.RWMutex
	items map[string]map[string]InboxItem
	db    *sql.DB
}

// NewInboxStore creates an empty in-memory inbox store.
func NewInboxStore() *InboxStore {
	return &InboxStore{items: make(map[string]map[string]InboxItem)}
}

// NewInboxStoreWithDB creates an inbox store backed by PostgreSQL when db is
// non-nil, loading persisted items before returning.
func NewInboxStoreWithDB(db *sql.DB) *InboxStore {
	store := NewInboxStore()
	store.AttachDB(db)
	return store
}

// AttachDB attaches a PostgreSQL pool and loads persisted inbox items. A nil
// pool leaves the in-memory fallback untouched.
func (s *InboxStore) AttachDB(db *sql.DB) {
	if db == nil {
		return
	}
	s.db = db
	rows, err := db.Query(`
		SELECT user_id, id, kind, title, subtitle, project_id, merge_request_iid,
		       comment_id, check_id, deep_link, created_at, read, done
		FROM inbox_items
		ORDER BY created_at ASC, id ASC`)
	if err != nil {
		slog.Error("inbox.load_failed", "error", err)
		return
	}
	defer rows.Close()

	s.mu.Lock()
	defer s.mu.Unlock()
	loaded := 0
	for rows.Next() {
		var (
			userID, id, kind, title, subtitle string
			projectID, commentID, checkID     string
			deepLink                          string
			mergeRequestIID                   sql.NullInt64
			createdAt                         time.Time
			item                              InboxItem
		)
		if err := rows.Scan(&userID, &id, &kind, &title, &subtitle, &projectID,
			&mergeRequestIID, &commentID, &checkID, &deepLink, &createdAt, &item.Read, &item.Done); err != nil {
			slog.Error("inbox.load_failed", "error", err)
			return
		}
		item.ID = id
		item.Kind = kind
		item.Title = title
		item.Subtitle = subtitle
		item.ProjectID = projectID
		item.CommentID = commentID
		item.CheckID = checkID
		item.DeepLink = deepLink
		item.CreatedAt = formatPGTime(createdAt)
		if mergeRequestIID.Valid {
			iid := int(mergeRequestIID.Int64)
			item.MergeRequestIid = &iid
		}
		if s.items[userID] == nil {
			s.items[userID] = make(map[string]InboxItem)
		}
		s.items[userID][id] = item
		loaded++
	}
	if err := rows.Err(); err != nil {
		slog.Error("inbox.load_failed", "error", err)
		return
	}
	slog.Info("inbox.loaded", "count", loaded)
}

// Seed adds items for a user idempotently: existing item ids keep their state
// (read/done flags) so repeated dev seeds do not reset notifications. It
// returns the number of inserted and skipped items.
func (s *InboxStore) Seed(userID string, items []InboxItem) (inserted, skipped int) {
	now := time.Now().UTC().Format(time.RFC3339)
	toPersist := make([]InboxItem, 0, len(items))

	s.mu.Lock()
	bucket := s.items[userID]
	if bucket == nil {
		bucket = make(map[string]InboxItem)
		s.items[userID] = bucket
	}
	for _, item := range items {
		if item.CreatedAt == "" {
			item.CreatedAt = now
		}
		if _, exists := bucket[item.ID]; exists {
			skipped++
			continue
		}
		bucket[item.ID] = item
		toPersist = append(toPersist, item)
		inserted++
	}
	s.mu.Unlock()

	for _, item := range toPersist {
		s.persistInboxItem(userID, item, "seed", true)
	}
	slog.Debug("inbox.seeded", "user_id", userID, "inserted", inserted, "skipped", skipped)
	return inserted, skipped
}

// persistInboxItem writes one item to PostgreSQL. insertOnly uses DO NOTHING
// for idempotent seeding; state changes upsert the read/done flags.
func (s *InboxStore) persistInboxItem(userID string, item InboxItem, operation string, insertOnly bool) {
	if s.db == nil {
		return
	}
	var mergeRequestIID any
	if item.MergeRequestIid != nil {
		mergeRequestIID = *item.MergeRequestIid
	}
	const insertSQL = `
		INSERT INTO inbox_items
			(user_id, id, kind, title, subtitle, project_id, merge_request_iid,
			 comment_id, check_id, deep_link, created_at, read, done)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
		ON CONFLICT (user_id, id) DO NOTHING`
	const upsertSQL = `
		INSERT INTO inbox_items
			(user_id, id, kind, title, subtitle, project_id, merge_request_iid,
			 comment_id, check_id, deep_link, created_at, read, done)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
		ON CONFLICT (user_id, id) DO UPDATE SET
			kind = EXCLUDED.kind,
			title = EXCLUDED.title,
			subtitle = EXCLUDED.subtitle,
			project_id = EXCLUDED.project_id,
			merge_request_iid = EXCLUDED.merge_request_iid,
			comment_id = EXCLUDED.comment_id,
			check_id = EXCLUDED.check_id,
			deep_link = EXCLUDED.deep_link,
			read = EXCLUDED.read,
			done = EXCLUDED.done`
	query := upsertSQL
	if insertOnly {
		query = insertSQL
	}
	_, err := s.db.Exec(query, userID, item.ID, item.Kind, item.Title, item.Subtitle,
		item.ProjectID, mergeRequestIID, item.CommentID, item.CheckID, item.DeepLink,
		parsePGTime(item.CreatedAt), item.Read, item.Done)
	if err != nil {
		slog.Error("inbox.write_failed",
			"operation", operation,
			"user_id", userID,
			"item_id", item.ID,
			"error", err,
		)
		return
	}
	slog.Debug("inbox.write", "operation", operation, "user_id", userID, "item_id", item.ID)
}

// List returns a user's items, optionally filtered by inbox kind, newest first.
func (s *InboxStore) List(userID, filter string) []InboxItem {
	s.mu.RLock()
	defer s.mu.RUnlock()
	result := make([]InboxItem, 0, len(s.items[userID]))
	for _, item := range s.items[userID] {
		if filter != "" && filter != "all" && !matchesInboxFilter(item.Kind, filter) {
			continue
		}
		result = append(result, item)
	}
	sort.Slice(result, func(i, j int) bool {
		if result[i].CreatedAt == result[j].CreatedAt {
			return result[i].ID < result[j].ID
		}
		return result[i].CreatedAt > result[j].CreatedAt
	})
	return result
}

func matchesInboxFilter(kind, filter string) bool {
	switch filter {
	case "mentions":
		return kind == "mention"
	case "review_requested":
		return kind == "review_requested"
	case "returned":
		return kind == "returned"
	case "failed_validation":
		return kind == "failed_validation"
	case "waiting_for_me":
		return kind == "waiting_for_me"
	default:
		return false
	}
}

// Counters computes inbox counters for a user.
func (s *InboxStore) Counters(userID string) InboxCounters {
	items := s.List(userID, "all")
	var counters InboxCounters
	for _, item := range items {
		if !item.Read {
			counters.Unread++
		}
		if item.Done {
			continue
		}
		switch item.Kind {
		case "review_requested":
			counters.ReviewRequested++
		case "mention":
			counters.Mentions++
		case "returned":
			counters.Returned++
		case "failed_validation":
			counters.FailedValidation++
		case "waiting_for_me":
			counters.WaitingForMe++
		}
	}
	return counters
}

// MarkRead marks an item read for the user. The boolean reports existence.
func (s *InboxStore) MarkRead(userID, id string) (InboxItem, bool) {
	s.mu.Lock()
	item, ok := s.items[userID][id]
	if !ok {
		s.mu.Unlock()
		return InboxItem{}, false
	}
	item.Read = true
	s.items[userID][id] = item
	s.mu.Unlock()
	s.persistInboxItem(userID, item, "mark_read", false)
	return item, true
}

// MarkDone marks an item done for the user. The boolean reports existence.
func (s *InboxStore) MarkDone(userID, id string) (InboxItem, bool) {
	s.mu.Lock()
	item, ok := s.items[userID][id]
	if !ok {
		s.mu.Unlock()
		return InboxItem{}, false
	}
	item.Done = true
	item.Read = true
	s.items[userID][id] = item
	s.mu.Unlock()
	s.persistInboxItem(userID, item, "mark_done", false)
	return item, true
}

// InboxHandler serves authenticated inbox endpoints.
type InboxHandler struct {
	store *InboxStore
}

// NewInboxHandler creates an inbox handler backed by store.
func NewInboxHandler(store *InboxStore) *InboxHandler {
	return &InboxHandler{store: store}
}

func (h *InboxHandler) HandleList(c *gin.Context) {
	start := time.Now()
	userID := currentUserID(c)
	filter := strings.TrimSpace(c.Query("filter"))
	if !isValidInboxFilter(filter) {
		writeEnvelopeError(c, http.StatusBadRequest, "GATEWAY-INVALID-FILTER", "Unsupported inbox filter.")
		return
	}
	items := h.store.List(userID, filter)
	writeEnvelope(c, http.StatusOK, gin.H{"items": items}, map[string]any{"total": len(items)})
	logRequestFinished(c, "GET /api/v1/inbox", start)
}

func (h *InboxHandler) HandleCounters(c *gin.Context) {
	start := time.Now()
	counters := h.store.Counters(currentUserID(c))
	writeEnvelope(c, http.StatusOK, counters, nil)
	logRequestFinished(c, "GET /api/v1/inbox/counters", start)
}

func (h *InboxHandler) HandleMarkRead(c *gin.Context) {
	h.mark(c, false)
}

func (h *InboxHandler) HandleMarkDone(c *gin.Context) {
	h.mark(c, true)
}

func (h *InboxHandler) mark(c *gin.Context, done bool) {
	start := time.Now()
	userID := currentUserID(c)
	id := strings.TrimSpace(c.Param("id"))
	if id == "" {
		writeEnvelopeError(c, http.StatusBadRequest, "GATEWAY-MISSING-INBOX-ID", "Inbox item id is required.")
		return
	}
	var (
		item InboxItem
		ok   bool
	)
	if done {
		item, ok = h.store.MarkDone(userID, id)
	} else {
		item, ok = h.store.MarkRead(userID, id)
	}
	if !ok {
		writeEnvelopeError(c, http.StatusNotFound, "INBOX-NOT-FOUND", "Inbox item not found.")
		return
	}
	writeEnvelope(c, http.StatusOK, item, nil)
	logRequestFinished(c, "PUT /api/v1/inbox/"+id, start)
}

func isValidInboxFilter(filter string) bool {
	switch filter {
	case "", "all", "review_requested", "mentions", "returned", "failed_validation", "waiting_for_me":
		return true
	default:
		return false
	}
}
