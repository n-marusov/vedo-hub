// @ctx: Project-scoped validation endpoints — resolve project to ontology,
// proxy to ontology-service SHACL validation, persist validation history in
// vedo_gateway (in-memory fallback when no database is configured).
package handlers

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/proxy"
	authv1 "vedo-core/src/services/shared/proto/auth/v1"
)

var errValidationProjectNotFound = errors.New("project not found")

// ValidationHistoryEntry is one recorded validation run for a project.
type ValidationHistoryEntry struct {
	ID            string `json:"id"`
	Status        string `json:"status"`
	BlockingCount int    `json:"blockingCount"`
	WarningCount  int    `json:"warningCount"`
	CommitID      string `json:"commitId,omitempty"`
	CreatedAt     string `json:"createdAt"`
}

// ProjectOntologyResolver maps a project identifier to its paired ontology id.
type ProjectOntologyResolver interface {
	ResolveOntologyID(ctx context.Context, token, rawID string) (string, error)
}

type orgProjectOntologyResolver struct {
	client *proxy.OrgServiceClient
}

func (r *orgProjectOntologyResolver) ResolveOntologyID(ctx context.Context, token, rawID string) (string, error) {
	if r.client == nil {
		return "", errValidationProjectNotFound
	}
	if resp, err := r.client.GetProject(ctx, rawID, token); err == nil {
		if ontologyID := resp.GetProject().GetOntologyId(); ontologyID != "" {
			return ontologyID, nil
		}
		return resp.GetProject().GetId(), nil
	}
	listResp, err := r.client.ListProjects(ctx, &authv1.ListProjectsRequest{Search: rawID, PerPage: 100}, token)
	if err != nil {
		return "", err
	}
	resolvedID, ok := matchProjectIdentifier(listResp.GetProjects(), rawID)
	if !ok {
		return "", errValidationProjectNotFound
	}
	for _, scope := range listResp.GetProjects() {
		if scope.GetId() == resolvedID {
			if ontologyID := scope.GetOntologyId(); ontologyID != "" {
				return ontologyID, nil
			}
			return resolvedID, nil
		}
	}
	return "", errValidationProjectNotFound
}

// ValidationHandler serves project-scoped validation routes.
type ValidationHandler struct {
	resolver        ProjectOntologyResolver
	ontologyBaseURL string
	httpClient      *http.Client
	mu              sync.RWMutex
	history         map[string][]ValidationHistoryEntry
	db              *sql.DB
}

// NewValidationHandler creates a validation handler backed by the org gRPC client.
func NewValidationHandler(orgClient *proxy.OrgServiceClient, ontologyBaseURL string) *ValidationHandler {
	return NewValidationHandlerWithResolver(&orgProjectOntologyResolver{client: orgClient}, ontologyBaseURL)
}

// NewValidationHandlerWithResolver creates a validation handler with an injected resolver.
func NewValidationHandlerWithResolver(resolver ProjectOntologyResolver, ontologyBaseURL string) *ValidationHandler {
	if ontologyBaseURL == "" {
		ontologyBaseURL = "http://localhost:8082"
	}
	return &ValidationHandler{
		resolver:        resolver,
		ontologyBaseURL: strings.TrimRight(ontologyBaseURL, "/"),
		httpClient:      &http.Client{Timeout: 10 * time.Second},
		history:         make(map[string][]ValidationHistoryEntry),
	}
}

const validationHistoryLimit = 50

// AttachDB attaches a PostgreSQL pool and loads persisted validation history
// (newest first, capped at validationHistoryLimit entries per project). A nil
// pool keeps the in-memory fallback.
func (h *ValidationHandler) AttachDB(db *sql.DB) {
	if db == nil {
		return
	}
	h.db = db
	rows, err := db.Query(`
		SELECT id, project_id, status, blocking_count, warning_count, commit_id, created_at
		FROM validation_history
		ORDER BY created_at DESC, id DESC`)
	if err != nil {
		slog.Error("validation.history.load_failed", "error", err)
		return
	}
	defer rows.Close()

	loaded := 0
	loadedByProject := make(map[string][]ValidationHistoryEntry)
	for rows.Next() {
		var (
			entry     ValidationHistoryEntry
			projectID string
			createdAt time.Time
		)
		if err := rows.Scan(&entry.ID, &projectID, &entry.Status, &entry.BlockingCount,
			&entry.WarningCount, &entry.CommitID, &createdAt); err != nil {
			slog.Error("validation.history.load_failed", "error", err)
			return
		}
		entry.CreatedAt = formatPGTime(createdAt)
		if len(loadedByProject[projectID]) < validationHistoryLimit {
			loadedByProject[projectID] = append(loadedByProject[projectID], entry)
			loaded++
		}
	}
	if err := rows.Err(); err != nil {
		slog.Error("validation.history.load_failed", "error", err)
		return
	}
	h.mu.Lock()
	for projectID, entries := range loadedByProject {
		h.history[projectID] = entries
	}
	h.mu.Unlock()
	slog.Info("validation.history.loaded", "entries", loaded)
}

// HandleRunProjectValidation serves POST /projects/:id/repository/validate.
func (h *ValidationHandler) HandleRunProjectValidation(c *gin.Context) {
	start := time.Now()
	rawID := strings.TrimSpace(c.Param("id"))
	token := extractToken(c)
	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()

	ontologyID, err := h.resolver.ResolveOntologyID(ctx, token, rawID)
	if err != nil {
		if errors.Is(err, errValidationProjectNotFound) {
			writeEnvelopeError(c, http.StatusNotFound, "PROJECT-NOT-FOUND", "Project not found.")
			return
		}
		logUpstreamFailure("POST /projects/:id/repository/validate", requestID(c), "auth-service", err)
		writeEnvelopeError(c, http.StatusServiceUnavailable, "VALIDATION-UNAVAILABLE", "Project resolution is unavailable.")
		return
	}

	body, err := io.ReadAll(io.LimitReader(c.Request.Body, 1024*1024))
	if err != nil {
		writeEnvelopeError(c, http.StatusBadRequest, "INVALID_REQUEST", "Unable to read request body.")
		return
	}
	if len(bytes.TrimSpace(body)) == 0 {
		body = []byte("{}")
	}

	upstreamURL := fmt.Sprintf("%s/api/v1/ontologies/%s/validate%s",
		h.ontologyBaseURL, url.PathEscape(ontologyID), validationRefQuery(c))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, upstreamURL, bytes.NewReader(body))
	if err != nil {
		writeEnvelopeError(c, http.StatusInternalServerError, "VALIDATION-REQUEST-FAILED", "Unable to build validation request.")
		return
	}
	req.Header.Set("Content-Type", "application/json")
	if authHeader := c.GetHeader("Authorization"); authHeader != "" {
		req.Header.Set("Authorization", authHeader)
	}
	if traceID := c.GetHeader("X-Trace-Id"); traceID != "" {
		req.Header.Set("X-Trace-Id", traceID)
	}
	if idem := c.GetHeader("Idempotency-Key"); idem != "" {
		req.Header.Set("Idempotency-Key", idem)
	}

	resp, err := h.httpClient.Do(req)
	if err != nil {
		logUpstreamFailure("POST /projects/:id/repository/validate", requestID(c), "ontology-service", err)
		writeEnvelopeError(c, http.StatusServiceUnavailable, "VALIDATION-UNAVAILABLE", "Validation service is unavailable.")
		return
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("gateway.validation.upstream_status",
			"route", "POST /projects/:id/repository/validate",
			"request_id", requestID(c),
			"service", "ontology-service",
			"status", resp.StatusCode,
		)
		c.Data(resp.StatusCode, "application/json", respBody)
		logRequestFinished(c, "POST /projects/:id/repository/validate", start)
		return
	}

	h.recordHistory(rawID, respBody, c.GetHeader("X-Commit-Id"))
	c.Data(resp.StatusCode, "application/json", respBody)
	logRequestFinished(c, "POST /projects/:id/repository/validate", start)
}

func validationRefQuery(c *gin.Context) string {
	ref := strings.TrimSpace(c.Query("ref"))
	if ref == "" {
		return ""
	}
	return "?ref=" + url.QueryEscape(ref)
}

func (h *ValidationHandler) recordHistory(projectID string, body []byte, commitID string) {
	var report struct {
		Conforms bool `json:"conforms"`
		Results  []struct {
			Severity string `json:"severity"`
		} `json:"results"`
	}
	if err := json.Unmarshal(body, &report); err != nil {
		return
	}
	blocking := 0
	warnings := 0
	for _, r := range report.Results {
		switch strings.ToLower(r.Severity) {
		case "violation", "error":
			blocking++
		case "warning":
			warnings++
		}
	}
	status := "passed"
	if !report.Conforms || blocking > 0 {
		status = "failed"
	}
	entry := ValidationHistoryEntry{
		ID:            fmt.Sprintf("val-%d", time.Now().UnixNano()),
		Status:        status,
		BlockingCount: blocking,
		WarningCount:  warnings,
		CommitID:      commitID,
		CreatedAt:     time.Now().UTC().Format(time.RFC3339),
	}
	h.mu.Lock()
	h.history[projectID] = append([]ValidationHistoryEntry{entry}, h.history[projectID]...)
	if len(h.history[projectID]) > validationHistoryLimit {
		h.history[projectID] = h.history[projectID][:validationHistoryLimit]
	}
	h.mu.Unlock()
	h.persistHistoryEntry(projectID, entry)
}

// persistHistoryEntry writes one validation history row and prunes the
// project's persisted history to the same 50-entry retention as memory.
func (h *ValidationHandler) persistHistoryEntry(projectID string, entry ValidationHistoryEntry) {
	if h.db == nil {
		return
	}
	_, err := h.db.Exec(`
		INSERT INTO validation_history
			(id, project_id, status, blocking_count, warning_count, commit_id, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
		ON CONFLICT (id) DO NOTHING`,
		entry.ID, projectID, entry.Status, entry.BlockingCount, entry.WarningCount,
		entry.CommitID, parsePGTime(entry.CreatedAt))
	if err != nil {
		slog.Error("validation.history.write_failed",
			"operation", "record",
			"project_id", projectID,
			"entry_id", entry.ID,
			"error", err,
		)
		return
	}
	if _, err := h.db.Exec(`
		DELETE FROM validation_history
		WHERE project_id = $1
		  AND id NOT IN (
			SELECT id FROM validation_history
			WHERE project_id = $1
			ORDER BY created_at DESC, id DESC
			LIMIT $2
		  )`, projectID, validationHistoryLimit); err != nil {
		slog.Error("validation.history.prune_failed", "project_id", projectID, "error", err)
		return
	}
	slog.Debug("validation.history.write",
		"operation", "record",
		"project_id", projectID,
		"entry_id", entry.ID,
		"status", entry.Status,
	)
}

// HandleListChecks serves GET /projects/:id/repository/validation/checks.
func (h *ValidationHandler) HandleListChecks(c *gin.Context) {
	writeEnvelope(c, http.StatusOK, gin.H{"items": []any{}}, map[string]any{"total": 0})
}

// HandleRerunChecks serves POST /projects/:id/repository/validation/checks/rerun.
func (h *ValidationHandler) HandleRerunChecks(c *gin.Context) {
	writeEnvelope(c, http.StatusOK, gin.H{"items": []any{}}, map[string]any{"total": 0})
}

// HandleHistory serves GET /projects/:id/repository/validation/history.
func (h *ValidationHandler) HandleHistory(c *gin.Context) {
	projectID := c.Param("id")
	h.mu.RLock()
	entries := append([]ValidationHistoryEntry{}, h.history[projectID]...)
	h.mu.RUnlock()
	if entries == nil {
		entries = []ValidationHistoryEntry{}
	}
	writeEnvelope(c, http.StatusOK, gin.H{"items": entries}, map[string]any{"total": len(entries)})
}

// HandleListTags serves GET /versioning/tags. The versioning service has no
// tag domain yet; return an explicit empty list (not a 404) so ref loading
// degrades to branches/commits instead of failing the whole refs request.
func HandleListTags(c *gin.Context) {
	start := time.Now()
	c.JSON(http.StatusOK, gin.H{"items": []any{}, "total": 0})
	logRequestFinished(c, "GET /versioning/tags", start)
}
