// @ctx: In-memory inbox store and HTTP handlers for /api/v1/inbox.
package handlers

import (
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

// InboxStore is a concurrency-safe per-user notification store. Until the
// dedicated notification backend lands, the gateway owns the inbox state.
type InboxStore struct {
	mu    sync.RWMutex
	items map[string]map[string]InboxItem
}

// NewInboxStore creates an empty inbox store.
func NewInboxStore() *InboxStore {
	return &InboxStore{items: make(map[string]map[string]InboxItem)}
}

// Seed adds items for a user (used by tests and future ingestion jobs).
func (s *InboxStore) Seed(userID string, items []InboxItem) {
	s.mu.Lock()
	defer s.mu.Unlock()
	bucket := s.items[userID]
	if bucket == nil {
		bucket = make(map[string]InboxItem)
		s.items[userID] = bucket
	}
	for _, item := range items {
		if item.CreatedAt == "" {
			item.CreatedAt = time.Now().UTC().Format(time.RFC3339)
		}
		bucket[item.ID] = item
	}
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
	defer s.mu.Unlock()
	item, ok := s.items[userID][id]
	if !ok {
		return InboxItem{}, false
	}
	item.Read = true
	s.items[userID][id] = item
	return item, true
}

// MarkDone marks an item done for the user. The boolean reports existence.
func (s *InboxStore) MarkDone(userID, id string) (InboxItem, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	item, ok := s.items[userID][id]
	if !ok {
		return InboxItem{}, false
	}
	item.Done = true
	item.Read = true
	s.items[userID][id] = item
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
