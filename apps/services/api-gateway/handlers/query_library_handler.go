// @hlv:artifact query-library-handler implements REQ-FR-api.contract.query-export-api
// @ctx: Saved SPARQL/CYPHER query library and user-scoped query export jobs
// (US-browse.search.save-sparql-query, ADR-DES.DATA.query-export-strategy).
package handlers

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/lib/pq"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"

	"vedo-core/src/services/api-gateway/auth"
	"vedo-core/src/services/api-gateway/models"
)

var queryExportJobsTotal = promauto.NewCounterVec(
	prometheus.CounterOpts{
		Name: "vedo_query_export_jobs_total",
		Help: "Total query export jobs by outcome",
	},
	[]string{"outcome"},
)

const (
	exportDownloadTTL = 7 * 24 * time.Hour
	exportPurgeTTL    = 30 * 24 * time.Hour
	exportRateLimit   = 5
	exportRateWindow  = time.Hour
)

// SavedQuery is a user-owned SPARQL/CYPHER query bound to a project.
type SavedQuery struct {
	ID         string   `json:"id"`
	UserID     string   `json:"user_id"`
	ProjectID  string   `json:"project_id"`
	Name       string   `json:"name"`
	Dialect    string   `json:"dialect"`
	QueryText  string   `json:"query_text"`
	Visibility string   `json:"visibility"`
	Tags       []string `json:"tags"`
	IsPublic   bool     `json:"is_public"`
	CreatedAt  string   `json:"created_at"`
	UpdatedAt  string   `json:"updated_at"`
}

// QueryExportJob tracks a user-scoped query export archive.
type QueryExportJob struct {
	JobID       string    `json:"job_id"`
	UserID      string    `json:"user_id"`
	ProjectID   string    `json:"-"`
	Status      string    `json:"status"`
	DownloadURL string    `json:"download_url,omitempty"`
	Filename    string    `json:"filename,omitempty"`
	CreatedAt   time.Time `json:"-"`
	ExpiresAt   time.Time `json:"-"`
	Archive     []byte    `json:"-"`
	QueryCount  int       `json:"-"`
	Error       string    `json:"error,omitempty"`
	CreatedAtS  string    `json:"created_at"`
	ExpiresAtS  string    `json:"expires_at"`
}

// QueryLibraryStore is the query library and export job store. When db is set
// it persists to vedo_queries (001_query_library.sql + 002_query_export_archive)
// and reloads persisted state on AttachDB; nil db keeps the in-memory fallback.
type QueryLibraryStore struct {
	mu      sync.RWMutex
	queries map[string]*SavedQuery
	exports map[string]*QueryExportJob
	created map[string][]time.Time
	now     func() time.Time
	db      *sql.DB
}

// NewQueryLibraryStore creates an empty in-memory store.
func NewQueryLibraryStore() *QueryLibraryStore {
	return &QueryLibraryStore{
		queries: make(map[string]*SavedQuery),
		exports: make(map[string]*QueryExportJob),
		created: make(map[string][]time.Time),
		now:     time.Now,
	}
}

// NewQueryLibraryStoreWithDB creates a query library store backed by
// PostgreSQL when db is non-nil, reloading saved queries and export jobs.
func NewQueryLibraryStoreWithDB(db *sql.DB) *QueryLibraryStore {
	store := NewQueryLibraryStore()
	store.AttachDB(db)
	return store
}

// AttachDB attaches the vedo_queries pool and loads persisted saved queries
// and query export jobs. A nil pool keeps the in-memory fallback.
func (s *QueryLibraryStore) AttachDB(db *sql.DB) {
	if db == nil {
		return
	}
	s.db = db
	s.loadSavedQueries()
	s.loadExports()
}

func (s *QueryLibraryStore) loadSavedQueries() {
	rows, err := s.db.Query(`
		SELECT id::text, user_id, project_id::text, name, dialect, query_text,
		       visibility, tags, created_at, updated_at
		FROM saved_queries
		ORDER BY created_at ASC, id ASC`)
	if err != nil {
		slog.Error("saved_query.load_failed", "error", err)
		return
	}
	defer rows.Close()

	loaded := 0
	for rows.Next() {
		var (
			q                    SavedQuery
			tags                 []string
			createdAt, updatedAt time.Time
		)
		if err := rows.Scan(&q.ID, &q.UserID, &q.ProjectID, &q.Name, &q.Dialect,
			&q.QueryText, &q.Visibility, pq.Array(&tags), &createdAt, &updatedAt); err != nil {
			slog.Error("saved_query.load_failed", "error", err)
			return
		}
		q.Tags = tags
		if q.Tags == nil {
			q.Tags = []string{}
		}
		q.IsPublic = q.Visibility == "project"
		q.CreatedAt = formatPGTime(createdAt)
		q.UpdatedAt = formatPGTime(updatedAt)
		s.mu.Lock()
		s.queries[q.ID] = &q
		s.mu.Unlock()
		loaded++
	}
	if err := rows.Err(); err != nil {
		slog.Error("saved_query.load_failed", "error", err)
		return
	}
	slog.Info("saved_query.loaded", "count", loaded)
}

func (s *QueryLibraryStore) loadExports() {
	rows, err := s.db.Query(`
		SELECT job_id, user_id, project_id::text, status, error_message,
		       filename, archive_bytes, query_count, created_at, expires_at
		FROM query_exports
		ORDER BY created_at ASC, job_id ASC`)
	if err != nil {
		slog.Error("query_export.load_failed", "error", err)
		return
	}
	defer rows.Close()

	loaded := 0
	for rows.Next() {
		var (
			job          QueryExportJob
			status       string
			errorMessage sql.NullString
			archive      []byte
			createdAt    time.Time
			expiresAt    sql.NullTime
		)
		if err := rows.Scan(&job.JobID, &job.UserID, &job.ProjectID, &status,
			&errorMessage, &job.Filename, &archive, &job.QueryCount, &createdAt, &expiresAt); err != nil {
			slog.Error("query_export.load_failed", "error", err)
			return
		}
		if status == "completed" {
			status = "ready"
		}
		job.Status = status
		if errorMessage.Valid {
			job.Error = errorMessage.String
		}
		job.Archive = archive
		job.CreatedAt = createdAt.UTC()
		if expiresAt.Valid {
			job.ExpiresAt = expiresAt.Time.UTC()
		} else {
			job.ExpiresAt = job.CreatedAt.Add(exportDownloadTTL)
		}
		job.CreatedAtS = formatPGTime(job.CreatedAt)
		job.ExpiresAtS = formatPGTime(job.ExpiresAt)
		if job.Status == "ready" && job.Archive != nil {
			job.DownloadURL = "/api/v1/user/queries/export/" + job.JobID + "/download"
		}
		s.mu.Lock()
		s.exports[job.JobID] = &job
		s.mu.Unlock()
		loaded++
	}
	if err := rows.Err(); err != nil {
		slog.Error("query_export.load_failed", "error", err)
		return
	}
	slog.Info("query_export.loaded", "count", loaded)
}

// SetClock overrides the clock (tests only).
func (s *QueryLibraryStore) SetClock(now func() time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.now = now
}

func randomID(prefix string) string {
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Sprintf("%s-%d", prefix, time.Now().UnixNano())
	}
	return prefix + "-" + hex.EncodeToString(buf)
}

// Cleanup applies 7-day download expiry and 30-day purge retention, mirroring
// transitions to PostgreSQL when configured.
func (s *QueryLibraryStore) Cleanup(now time.Time) {
	var expiredIDs, purgedIDs []string
	s.mu.Lock()
	for id, job := range s.exports {
		if now.Sub(job.CreatedAt) > exportPurgeTTL {
			delete(s.exports, id)
			purgedIDs = append(purgedIDs, id)
			continue
		}
		if job.Status == "ready" && now.After(job.ExpiresAt) {
			job.Status = "expired"
			job.Archive = nil
			job.DownloadURL = ""
			expiredIDs = append(expiredIDs, id)
		}
	}
	s.mu.Unlock()

	if s.db == nil {
		return
	}
	for _, id := range expiredIDs {
		if _, err := s.db.Exec(
			`UPDATE query_exports SET status = 'expired', archive_bytes = NULL WHERE job_id = $1`, id); err != nil {
			slog.Error("query_export.expire_failed", "job_id", id, "error", err)
			continue
		}
		slog.Debug("query_export.write", "operation", "expire", "job_id", id)
	}
	for _, id := range purgedIDs {
		if _, err := s.db.Exec(`DELETE FROM query_exports WHERE job_id = $1`, id); err != nil {
			slog.Error("query_export.purge_failed", "job_id", id, "error", err)
			continue
		}
		slog.Debug("query_export.write", "operation", "purge", "job_id", id)
	}
}

// newSavedQueryID returns a UUID id for DB-backed storage (saved_queries.id is
// UUID) and the existing prefixed random id for the in-memory fallback.
func (s *QueryLibraryStore) newSavedQueryID() string {
	if s.db != nil {
		return uuidV4()
	}
	return randomID("q")
}

// persistSavedQuery upserts a saved query into vedo_queries.saved_queries.
func (s *QueryLibraryStore) persistSavedQuery(q *SavedQuery, operation string) {
	if s.db == nil {
		return
	}
	if !isUUID(q.ID) || !isUUID(q.ProjectID) {
		slog.Error("saved_query.write_failed",
			"operation", operation,
			"query_id", q.ID,
			"project_id", q.ProjectID,
			"error", "saved_queries requires UUID id and project_id",
		)
		return
	}
	tags := q.Tags
	if tags == nil {
		tags = []string{}
	}
	_, err := s.db.Exec(`
		INSERT INTO saved_queries
			(id, user_id, project_id, name, dialect, query_text, visibility, tags, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
		ON CONFLICT (id) DO UPDATE SET
			name = EXCLUDED.name,
			dialect = EXCLUDED.dialect,
			query_text = EXCLUDED.query_text,
			visibility = EXCLUDED.visibility,
			tags = EXCLUDED.tags,
			updated_at = EXCLUDED.updated_at`,
		q.ID, q.UserID, q.ProjectID, q.Name, q.Dialect, q.QueryText, q.Visibility,
		pq.Array(tags), parsePGTime(q.CreatedAt), parsePGTime(q.UpdatedAt))
	if err != nil {
		slog.Error("saved_query.write_failed",
			"operation", operation,
			"query_id", q.ID,
			"project_id", q.ProjectID,
			"error", err,
		)
		return
	}
	slog.Debug("saved_query.write",
		"operation", operation,
		"query_id", q.ID,
		"project_id", q.ProjectID,
		"user_id", q.UserID,
	)
}

// deleteSavedQuery removes a saved query from vedo_queries.saved_queries.
func (s *QueryLibraryStore) deleteSavedQuery(id string) {
	if s.db == nil || !isUUID(id) {
		return
	}
	if _, err := s.db.Exec(`DELETE FROM saved_queries WHERE id = $1`, id); err != nil {
		slog.Error("saved_query.write_failed", "operation", "delete", "query_id", id, "error", err)
		return
	}
	slog.Debug("saved_query.write", "operation", "delete", "query_id", id)
}

// persistExport upserts a query export job (metadata + archive payload).
func (s *QueryLibraryStore) persistExport(job *QueryExportJob, operation string) {
	if s.db == nil {
		return
	}
	var errorMessage any
	if job.Error != "" {
		errorMessage = job.Error
	}
	status := job.Status
	if status == "ready" {
		status = "completed"
	}
	var completedAt any
	if status == "completed" && !job.CreatedAt.IsZero() {
		completedAt = job.CreatedAt
	}
	_, err := s.db.Exec(`
		INSERT INTO query_exports
			(job_id, user_id, project_id, query_text, format, status, error_message,
			 archive_bytes, filename, query_count, created_at, completed_at, expires_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
		ON CONFLICT (job_id) DO UPDATE SET
			status = EXCLUDED.status,
			error_message = EXCLUDED.error_message,
			archive_bytes = EXCLUDED.archive_bytes,
			filename = EXCLUDED.filename,
			query_count = EXCLUDED.query_count,
			completed_at = EXCLUDED.completed_at,
			expires_at = EXCLUDED.expires_at`,
		job.JobID, job.UserID, uuidOrZero(job.ProjectID), "", "json", status, errorMessage,
		job.Archive, job.Filename, job.QueryCount, job.CreatedAt, completedAt, job.ExpiresAt)
	if err != nil {
		slog.Error("query_export.write_failed",
			"operation", operation,
			"job_id", job.JobID,
			"user_id", job.UserID,
			"error", err,
		)
		return
	}
	slog.Debug("query_export.write",
		"operation", operation,
		"job_id", job.JobID,
		"user_id", job.UserID,
		"bytes", len(job.Archive),
	)
}

// QueryLibraryHandler serves saved-query CRUD and query export endpoints.
type QueryLibraryHandler struct {
	store *QueryLibraryStore
}

// NewQueryLibraryHandler creates a query library handler.
func NewQueryLibraryHandler(store *QueryLibraryStore) *QueryLibraryHandler {
	if store == nil {
		store = NewQueryLibraryStore()
	}
	return &QueryLibraryHandler{store: store}
}

// Store exposes the underlying store (tests and cleanup hooks).
func (h *QueryLibraryHandler) Store() *QueryLibraryStore { return h.store }

func requestUserID(c *gin.Context) string {
	if uid := c.GetString(string(auth.CtxKeyUserID)); uid != "" {
		return uid
	}
	return c.GetHeader("X-User-Id")
}

func savedQueryError(c *gin.Context, status int, code, message string) {
	c.JSON(status, models.ErrorResponse{Error: models.ErrorDetail{Code: code, Message: message}})
}

type savedQueryPayload struct {
	Name       string   `json:"name"`
	Dialect    string   `json:"dialect"`
	QueryText  string   `json:"query_text"`
	Visibility string   `json:"visibility"`
	Tags       []string `json:"tags"`
}

func validateSavedQueryPayload(p savedQueryPayload) (savedQueryPayload, string) {
	p.Name = strings.TrimSpace(p.Name)
	p.QueryText = strings.TrimSpace(p.QueryText)
	if p.Name == "" {
		return p, "name is required"
	}
	if len(p.Name) > 255 {
		return p, "name is too long"
	}
	if p.QueryText == "" {
		return p, "query_text is required"
	}
	p.Dialect = strings.ToLower(strings.TrimSpace(p.Dialect))
	if p.Dialect == "" {
		p.Dialect = "sparql"
	}
	if p.Dialect != "sparql" && p.Dialect != "cypher" {
		return p, "dialect must be sparql or cypher"
	}
	p.Visibility = strings.ToLower(strings.TrimSpace(p.Visibility))
	if p.Visibility == "" {
		p.Visibility = "private"
	}
	if p.Visibility != "private" && p.Visibility != "project" {
		return p, "visibility must be private or project"
	}
	if p.Tags == nil {
		p.Tags = []string{}
	}
	return p, ""
}

// HandleListSavedQueries handles GET /projects/:id/saved_queries.
func (h *QueryLibraryHandler) HandleListSavedQueries(c *gin.Context) {
	userID := requestUserID(c)
	if userID == "" {
		savedQueryError(c, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	projectID := c.Param("id")
	h.store.Cleanup(h.store.now())

	slog.Debug("saved_query.list", "project_id", projectID, "user_id", userID)
	h.store.mu.RLock()
	out := make([]SavedQuery, 0)
	for _, q := range h.store.queries {
		if q.ProjectID != projectID {
			continue
		}
		if q.UserID == userID || q.Visibility == "project" {
			out = append(out, *q)
		}
	}
	h.store.mu.RUnlock()
	sort.Slice(out, func(i, j int) bool {
		if out[i].CreatedAt == out[j].CreatedAt {
			return out[i].ID < out[j].ID
		}
		return out[i].CreatedAt < out[j].CreatedAt
	})
	c.JSON(http.StatusOK, gin.H{"queries": out, "total": len(out)})
}

// HandleCreateSavedQuery handles POST /projects/:id/saved_queries.
func (h *QueryLibraryHandler) HandleCreateSavedQuery(c *gin.Context) {
	userID := requestUserID(c)
	if userID == "" {
		savedQueryError(c, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	projectID := c.Param("id")
	var payload savedQueryPayload
	if err := c.ShouldBindJSON(&payload); err != nil {
		savedQueryError(c, http.StatusBadRequest, "GATEWAY-INVALID-BODY", "Invalid request body.")
		return
	}
	payload, msg := validateSavedQueryPayload(payload)
	if msg != "" {
		savedQueryError(c, http.StatusBadRequest, "GATEWAY-INVALID-SAVED-QUERY", msg)
		return
	}
	now := h.store.now().UTC().Format(time.RFC3339)
	q := &SavedQuery{
		ID:         h.store.newSavedQueryID(),
		UserID:     userID,
		ProjectID:  projectID,
		Name:       payload.Name,
		Dialect:    payload.Dialect,
		QueryText:  payload.QueryText,
		Visibility: payload.Visibility,
		Tags:       payload.Tags,
		IsPublic:   payload.Visibility == "project",
		CreatedAt:  now,
		UpdatedAt:  now,
	}
	h.store.mu.Lock()
	h.store.queries[q.ID] = q
	h.store.mu.Unlock()
	h.store.persistSavedQuery(q, "create")
	slog.Info("saved_query.created", "query_id", q.ID, "project_id", projectID, "user_id", userID, "dialect", q.Dialect)
	c.JSON(http.StatusCreated, q)
}

func (h *QueryLibraryHandler) findQuery(c *gin.Context, userID, projectID, queryID string) (*SavedQuery, int, string) {
	h.store.mu.RLock()
	q, ok := h.store.queries[queryID]
	h.store.mu.RUnlock()
	if !ok || q.ProjectID != projectID {
		return nil, http.StatusNotFound, "Saved query not found."
	}
	if q.UserID != userID {
		if q.Visibility == "project" && c.Request.Method == http.MethodGet {
			return q, 0, ""
		}
		return nil, http.StatusForbidden, "You do not own this saved query."
	}
	return q, 0, ""
}

// HandleGetSavedQuery handles GET /projects/:id/saved_queries/:queryId.
func (h *QueryLibraryHandler) HandleGetSavedQuery(c *gin.Context) {
	userID := requestUserID(c)
	if userID == "" {
		savedQueryError(c, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	slog.Debug("saved_query.load", "query_id", c.Param("queryId"), "user_id", userID)
	q, status, msg := h.findQuery(c, userID, c.Param("id"), c.Param("queryId"))
	if q == nil {
		code := "GATEWAY-SAVED-QUERY-NOT-FOUND"
		if status == http.StatusForbidden {
			code = "FORBIDDEN_NOT_OWNER"
		}
		savedQueryError(c, status, code, msg)
		return
	}
	c.JSON(http.StatusOK, q)
}

// HandleUpdateSavedQuery handles PUT /projects/:id/saved_queries/:queryId.
func (h *QueryLibraryHandler) HandleUpdateSavedQuery(c *gin.Context) {
	userID := requestUserID(c)
	if userID == "" {
		savedQueryError(c, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	q, status, msg := h.findQuery(c, userID, c.Param("id"), c.Param("queryId"))
	if q == nil {
		savedQueryError(c, status, "FORBIDDEN_NOT_OWNER", msg)
		return
	}
	var payload savedQueryPayload
	if err := c.ShouldBindJSON(&payload); err != nil {
		savedQueryError(c, http.StatusBadRequest, "GATEWAY-INVALID-BODY", "Invalid request body.")
		return
	}
	payload, msg = validateSavedQueryPayload(payload)
	if msg != "" {
		savedQueryError(c, http.StatusBadRequest, "GATEWAY-INVALID-SAVED-QUERY", msg)
		return
	}
	h.store.mu.Lock()
	q.Name = payload.Name
	q.Dialect = payload.Dialect
	q.QueryText = payload.QueryText
	q.Visibility = payload.Visibility
	q.Tags = payload.Tags
	q.IsPublic = payload.Visibility == "project"
	q.UpdatedAt = h.store.now().UTC().Format(time.RFC3339)
	updated := *q
	h.store.mu.Unlock()
	h.store.persistSavedQuery(&updated, "update")
	slog.Info("saved_query.updated", "query_id", updated.ID, "user_id", userID)
	c.JSON(http.StatusOK, updated)
}

// HandleDeleteSavedQuery handles DELETE /projects/:id/saved_queries/:queryId.
func (h *QueryLibraryHandler) HandleDeleteSavedQuery(c *gin.Context) {
	userID := requestUserID(c)
	if userID == "" {
		savedQueryError(c, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	q, status, msg := h.findQuery(c, userID, c.Param("id"), c.Param("queryId"))
	if q == nil {
		savedQueryError(c, status, "FORBIDDEN_NOT_OWNER", msg)
		return
	}
	h.store.mu.Lock()
	delete(h.store.queries, q.ID)
	h.store.mu.Unlock()
	h.store.deleteSavedQuery(q.ID)
	slog.Info("saved_query.deleted", "query_id", q.ID, "user_id", userID)
	c.Status(http.StatusNoContent)
}

func (s *QueryLibraryStore) allowExport(userID string, now time.Time) (bool, time.Duration) {
	windowStart := now.Add(-exportRateWindow)
	kept := make([]time.Time, 0, len(s.created[userID]))
	for _, ts := range s.created[userID] {
		if ts.After(windowStart) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= exportRateLimit {
		retry := kept[0].Add(exportRateWindow).Sub(now)
		if retry < 0 {
			retry = 0
		}
		s.created[userID] = kept
		return false, retry
	}
	s.created[userID] = append(kept, now)
	return true, 0
}

type exportRequestBody struct {
	ProjectID string `json:"project_id"`
}

// HandleCreateExport handles POST /user/queries/export.
func (h *QueryLibraryHandler) HandleCreateExport(c *gin.Context) {
	userID := requestUserID(c)
	if userID == "" {
		savedQueryError(c, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	var body exportRequestBody
	if c.Request.ContentLength > 0 {
		_ = c.ShouldBindJSON(&body)
	}
	now := h.store.now().UTC()
	h.store.Cleanup(now)

	h.store.mu.Lock()
	allowed, retry := h.store.allowExport(userID, now)
	h.store.mu.Unlock()
	if !allowed {
		slog.Warn("query_export.rate_limited", "user_id", userID, "retry_after_s", int(retry.Seconds())+1)
		c.Header("Retry-After", strconv.Itoa(int(retry.Seconds())+1))
		savedQueryError(c, http.StatusTooManyRequests, "RATE_LIMITED", "Export rate limit exceeded (5 per hour).")
		return
	}

	// Collect only the current user's saved queries.
	h.store.mu.RLock()
	queries := make([]SavedQuery, 0)
	for _, q := range h.store.queries {
		if q.UserID == userID && (body.ProjectID == "" || q.ProjectID == body.ProjectID) {
			queries = append(queries, *q)
		}
	}
	h.store.mu.RUnlock()
	sort.Slice(queries, func(i, j int) bool { return queries[i].ID < queries[j].ID })

	archive, manifest, err := buildQueryExportArchive(userID, now, queries)
	if err != nil {
		slog.Error("query_export.build_failed", "user_id", userID, "error", err)
		savedQueryError(c, http.StatusInternalServerError, "GATEWAY-QUERY-EXPORT-FAILED", "Failed to build export archive.")
		return
	}
	jobID := randomID("exp")
	filename := fmt.Sprintf("query_export_%s_%d.zip", userID, now.Unix())
	job := &QueryExportJob{
		JobID:       jobID,
		UserID:      userID,
		ProjectID:   body.ProjectID,
		Status:      "ready",
		DownloadURL: "/api/v1/user/queries/export/" + jobID + "/download",
		Filename:    filename,
		CreatedAt:   now,
		ExpiresAt:   now.Add(exportDownloadTTL),
		Archive:     archive,
		QueryCount:  manifest.QueryCount,
		CreatedAtS:  now.Format(time.RFC3339),
		ExpiresAtS:  now.Add(exportDownloadTTL).Format(time.RFC3339),
	}
	h.store.mu.Lock()
	h.store.exports[jobID] = job
	h.store.mu.Unlock()
	h.store.persistExport(job, "create")
	slog.Info("query_export.created",
		"job_id", jobID,
		"user_id", userID,
		"queries", manifest.QueryCount,
		"bytes", len(archive),
	)
	queryExportJobsTotal.WithLabelValues("created").Inc()
	c.JSON(http.StatusAccepted, gin.H{
		"job_id":       jobID,
		"status":       job.Status,
		"download_url": job.DownloadURL,
		"expires_at":   job.ExpiresAtS,
		"query_count":  manifest.QueryCount,
	})
}

func (h *QueryLibraryHandler) exportJobForUser(c *gin.Context) *QueryExportJob {
	userID := requestUserID(c)
	if userID == "" {
		savedQueryError(c, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return nil
	}
	now := h.store.now().UTC()
	h.store.Cleanup(now)
	h.store.mu.RLock()
	job, ok := h.store.exports[c.Param("jobId")]
	if ok {
		copied := *job
		h.store.mu.RUnlock()
		if copied.UserID != userID {
			slog.Warn("query_export.cross_user_denied", "job_id", copied.JobID, "user_id", userID)
			savedQueryError(c, http.StatusForbidden, "FORBIDDEN_NOT_OWNER", "Export job belongs to another user.")
			return nil
		}
		return &copied
	}
	h.store.mu.RUnlock()
	savedQueryError(c, http.StatusNotFound, "GATEWAY-EXPORT-NOT-FOUND", "Export job not found.")
	return nil
}

// HandleGetExport handles GET /user/queries/export/:jobId.
func (h *QueryLibraryHandler) HandleGetExport(c *gin.Context) {
	job := h.exportJobForUser(c)
	if job == nil {
		return
	}
	if job.Status == "expired" {
		savedQueryError(c, http.StatusGone, "EXPORT_EXPIRED", "Export download link has expired (7-day retention).")
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"job_id":       job.JobID,
		"status":       job.Status,
		"download_url": job.DownloadURL,
		"filename":     job.Filename,
		"created_at":   job.CreatedAtS,
		"expires_at":   job.ExpiresAtS,
	})
}

// HandleDownloadExport handles GET /user/queries/export/:jobId/download.
func (h *QueryLibraryHandler) HandleDownloadExport(c *gin.Context) {
	job := h.exportJobForUser(c)
	if job == nil {
		return
	}
	if job.Status == "expired" || job.Archive == nil {
		savedQueryError(c, http.StatusGone, "EXPORT_EXPIRED", "Export download link has expired (7-day retention).")
		return
	}
	slog.Info("query_export.downloaded", "job_id", job.JobID, "user_id", job.UserID, "bytes", len(job.Archive))
	c.Header("Content-Type", "application/zip")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%q", job.Filename))
	c.Data(http.StatusOK, "application/zip", job.Archive)
}

// QueryExportManifest describes the archive contents and checksums.
type QueryExportManifest struct {
	GeneratedAt string            `json:"generated_at"`
	UserID      string            `json:"user_id"`
	QueryCount  int               `json:"query_count"`
	Files       []string          `json:"files"`
	Checksums   map[string]string `json:"checksums"`
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func buildQueryExportArchive(userID string, now time.Time, queries []SavedQuery) ([]byte, QueryExportManifest, error) {
	buf := &bytes.Buffer{}
	zw := zip.NewWriter(buf)
	checksums := make(map[string]string)
	files := make([]string, 0)

	addFile := func(name string, data []byte) error {
		w, err := zw.Create(name)
		if err != nil {
			return err
		}
		if _, err := w.Write(data); err != nil {
			return err
		}
		checksums[name] = sha256Hex(data)
		files = append(files, name)
		return nil
	}

	// metadata/queries.csv — summary table
	csvBuf := &bytes.Buffer{}
	cw := csv.NewWriter(csvBuf)
	_ = cw.Write([]string{"id", "project_id", "name", "dialect", "is_public", "created_at", "updated_at", "tags"})
	for _, q := range queries {
		_ = cw.Write([]string{q.ID, q.ProjectID, q.Name, q.Dialect, strconv.FormatBool(q.IsPublic), q.CreatedAt, q.UpdatedAt, strings.Join(q.Tags, ";")})
	}
	cw.Flush()
	if err := addFile("metadata/queries.csv", csvBuf.Bytes()); err != nil {
		return nil, QueryExportManifest{}, err
	}

	for _, q := range queries {
		tags := strings.Join(q.Tags, ", ")
		header := fmt.Sprintf("# name: %s\n# created_at: %s\n# updated_at: %s\n# type: %s\n# dialect: %s\n# is_public: %t\n# tags: %s\n\n",
			q.Name, q.CreatedAt, q.UpdatedAt, q.Dialect, q.Dialect, q.IsPublic, tags)
		content := []byte(header + q.QueryText + "\n")
		dir := "sparql"
		ext := "sparql"
		if q.Dialect == "cypher" {
			dir = "cypher"
			ext = "cypher"
		}
		if err := addFile(fmt.Sprintf("%s/%s.%s", dir, q.ID, ext), content); err != nil {
			return nil, QueryExportManifest{}, err
		}
	}

	manifest := QueryExportManifest{
		GeneratedAt: now.Format(time.RFC3339),
		UserID:      userID,
		QueryCount:  len(queries),
		Files:       files,
		Checksums:   checksums,
	}
	manifestBytes, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return nil, QueryExportManifest{}, err
	}
	addFile("manifest.json", manifestBytes)

	if err := zw.Close(); err != nil {
		return nil, QueryExportManifest{}, err
	}
	return buf.Bytes(), manifest, nil
}
