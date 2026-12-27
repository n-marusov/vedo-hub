// @ctx: Workspace draft persistence handler (KI-071).
//
// PUT /api/v1/ontologies/:id/draft stores the submitted change set in
// vedo_gateway.ontology_drafts (migration 004). Draft state is a coordination
// record only — it never writes ontology-service or Neo4j, preserving the
// write-path invariant (ADR-DES.API.write-path-invariant).
package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/models"
)

const (
	// DraftInvalidBodyCode is returned when the submitted draft body is invalid.
	DraftInvalidBodyCode = "GATEWAY-DRAFT-INVALID-BODY"
	// DraftSaveFailedCode is returned when draft persistence fails.
	DraftSaveFailedCode = "GATEWAY-DRAFT-SAVE-FAILED"
)

// DraftRecord is one persisted workspace draft change set.
type DraftRecord struct {
	OntologyID  string          `json:"ontology_id"`
	ProjectID   string          `json:"project_id"`
	UpdatedBy   string          `json:"updated_by,omitempty"`
	Changes     json.RawMessage `json:"changes"`
	ChangeCount int             `json:"change_count"`
	UpdatedAt   time.Time       `json:"updated_at"`
}

// DraftStore persists workspace drafts in vedo_gateway with an in-memory
// fallback when no database is configured (unit tests, DB-less dev runs).
type DraftStore struct {
	mu     sync.RWMutex
	db     *sql.DB
	drafts map[string]DraftRecord
}

// NewDraftStore creates an in-memory draft store.
func NewDraftStore() *DraftStore {
	return &DraftStore{drafts: make(map[string]DraftRecord)}
}

// NewDraftStoreWithDB creates a draft store backed by PostgreSQL when db is
// non-nil and reloads persisted drafts.
func NewDraftStoreWithDB(db *sql.DB) *DraftStore {
	store := NewDraftStore()
	store.AttachDB(db)
	return store
}

// AttachDB attaches a vedo_gateway pool and reloads persisted drafts. A nil
// pool keeps the in-memory fallback.
func (s *DraftStore) AttachDB(db *sql.DB) {
	if db == nil {
		return
	}
	s.db = db
	s.load()
}

func (s *DraftStore) load() {
	rows, err := s.db.Query(`
		SELECT ontology_id, project_id, updated_by, changes::text, change_count, updated_at
		FROM ontology_drafts`)
	if err != nil {
		slog.Error("gateway.draft.load_failed", "error", err)
		return
	}
	defer rows.Close()

	loaded := 0
	for rows.Next() {
		var (
			rec     DraftRecord
			changes string
		)
		if err := rows.Scan(&rec.OntologyID, &rec.ProjectID, &rec.UpdatedBy, &changes, &rec.ChangeCount, &rec.UpdatedAt); err != nil {
			slog.Error("gateway.draft.scan_failed", "error", err)
			continue
		}
		rec.Changes = json.RawMessage(changes)
		s.drafts[rec.OntologyID] = rec
		loaded++
	}
	if err := rows.Err(); err != nil {
		slog.Error("gateway.draft.load_rows_failed", "error", err)
		return
	}
	slog.Info("gateway.draft.loaded", "count", loaded)
}

// Save persists a draft record (upsert by ontology id).
func (s *DraftStore) Save(ctx context.Context, rec DraftRecord) error {
	if rec.UpdatedAt.IsZero() {
		rec.UpdatedAt = time.Now().UTC()
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.db != nil {
		_, err := s.db.ExecContext(ctx, `
			INSERT INTO ontology_drafts
				(ontology_id, project_id, updated_by, changes, change_count, updated_at)
			VALUES ($1, $2, $3, $4::jsonb, $5, $6)
			ON CONFLICT (ontology_id) DO UPDATE SET
				project_id   = EXCLUDED.project_id,
				updated_by   = EXCLUDED.updated_by,
				changes      = EXCLUDED.changes,
				change_count = EXCLUDED.change_count,
				updated_at   = EXCLUDED.updated_at`,
			rec.OntologyID, rec.ProjectID, rec.UpdatedBy, string(rec.Changes), rec.ChangeCount, rec.UpdatedAt)
		if err != nil {
			slog.Error("gateway.draft.persist_failed",
				"ontology_id", rec.OntologyID,
				"project_id", rec.ProjectID,
				"error", err,
			)
			return err
		}
	}
	s.drafts[rec.OntologyID] = rec
	return nil
}

// Get returns a stored draft by ontology id.
func (s *DraftStore) Get(ontologyID string) (DraftRecord, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	rec, ok := s.drafts[ontologyID]
	return rec, ok
}

// DraftHandler handles PUT /api/v1/ontologies/:id/draft.
type DraftHandler struct {
	store *DraftStore
}

// NewDraftHandler creates a draft handler backed by db (nil keeps memory).
func NewDraftHandler(db *sql.DB) *DraftHandler {
	return &DraftHandler{store: NewDraftStoreWithDB(db)}
}

// NewDraftHandlerWithStore creates a draft handler with an explicit store.
func NewDraftHandlerWithStore(store *DraftStore) *DraftHandler {
	if store == nil {
		store = NewDraftStore()
	}
	return &DraftHandler{store: store}
}

// Store exposes the underlying store for tests.
func (h *DraftHandler) Store() *DraftStore { return h.store }

type draftPutBody struct {
	Changes *draftChanges `json:"changes"`
}

type draftChanges struct {
	Fields []json.RawMessage `json:"fields"`
}

// HandlePutDraft stores the submitted workspace change set.
func (h *DraftHandler) HandlePutDraft(c *gin.Context) {
	start := time.Now()
	reqID := requestID(c)
	traceID := c.GetHeader("X-Trace-Id")
	ontologyID := strings.TrimSpace(c.Param("id"))
	projectID := strings.TrimSpace(c.GetString(ctxKeyResolvedProjectID))
	if projectID == "" {
		projectID = ontologyID
	}
	userID := currentUserID(c)
	if userID == "" {
		userID = c.GetHeader("X-User-Id")
	}

	if ontologyID == "" {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
			Code:    DraftInvalidBodyCode,
			Message: "Ontology identifier is required.",
		}})
		return
	}

	var body draftPutBody
	if err := c.ShouldBindJSON(&body); err != nil || body.Changes == nil || body.Changes.Fields == nil {
		slog.Warn("gateway.draft.invalid_body",
			"request_id", reqID,
			"ontology_id", ontologyID,
			"trace_id", traceID,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
			Code:    DraftInvalidBodyCode,
			Message: "Invalid draft body. Expected {\"changes\":{\"fields\":[...]}}.",
		}})
		return
	}

	changesJSON, err := json.Marshal(body.Changes)
	if err != nil {
		slog.Error("gateway.draft.marshal_failed",
			"request_id", reqID,
			"ontology_id", ontologyID,
			"trace_id", traceID,
			"error", err,
		)
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{Error: models.ErrorDetail{
			Code:    DraftSaveFailedCode,
			Message: "Failed to save draft.",
		}})
		return
	}

	record := DraftRecord{
		OntologyID:  ontologyID,
		ProjectID:   projectID,
		UpdatedBy:   userID,
		Changes:     changesJSON,
		ChangeCount: len(body.Changes.Fields),
		UpdatedAt:   time.Now().UTC(),
	}
	if err := h.store.Save(c.Request.Context(), record); err != nil {
		slog.Error("gateway.draft.save_failed",
			"request_id", reqID,
			"ontology_id", ontologyID,
			"project_id", projectID,
			"change_count", record.ChangeCount,
			"trace_id", traceID,
			"error", err,
		)
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{Error: models.ErrorDetail{
			Code:    DraftSaveFailedCode,
			Message: "Failed to save draft.",
		}})
		return
	}

	slog.Info("gateway.draft.saved",
		"request_id", reqID,
		"ontology_id", ontologyID,
		"project_id", projectID,
		"change_count", record.ChangeCount,
		"idempotency_key_present", c.GetHeader("Idempotency-Key") != "",
		"trace_id", traceID,
		"duration_ms", time.Since(start).Milliseconds(),
	)
	c.JSON(http.StatusOK, gin.H{
		"saved":       true,
		"changeCount": record.ChangeCount,
	})
}
