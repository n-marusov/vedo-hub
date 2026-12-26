// @ctx: Comment endpoints — resolve project/ontology aliases to the canonical
// ontology id and proxy comment requests to commenting-service.
package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/proxy"
)

const maxCommentBodyBytes = 1 << 20

// CommentHandler proxies comment traffic to commenting-service after resolving
// the path identifier to the canonical ontology id. Project ids, paired
// ontology ids, and slugs therefore address one logical comment scope.
type CommentHandler struct {
	resolver          ProjectOntologyResolver
	commentingBaseURL string
	httpClient        *http.Client
}

// NewCommentHandler creates a comment handler backed by the org gRPC client.
func NewCommentHandler(orgClient *proxy.OrgServiceClient, commentingBaseURL string) *CommentHandler {
	return NewCommentHandlerWithResolver(&orgProjectOntologyResolver{client: orgClient}, commentingBaseURL)
}

// NewCommentHandlerWithResolver creates a comment handler with an injected resolver.
func NewCommentHandlerWithResolver(resolver ProjectOntologyResolver, commentingBaseURL string) *CommentHandler {
	if commentingBaseURL == "" {
		commentingBaseURL = "http://localhost:8087"
	}
	return &CommentHandler{
		resolver:          resolver,
		commentingBaseURL: strings.TrimRight(commentingBaseURL, "/"),
		httpClient:        &http.Client{Timeout: 10 * time.Second},
	}
}

// HandleListComments serves GET /ontologies/:id/comments and
// GET /projects/:id/comments.
func (h *CommentHandler) HandleListComments(c *gin.Context) {
	start := time.Now()
	route := "GET " + c.FullPath()
	rawID := strings.TrimSpace(c.Param("id"))

	canonicalID, ok := h.resolveCanonicalOntologyID(c, rawID, route)
	if !ok {
		return
	}

	query := cloneQueryValues(c.Request.URL.Query())
	entityID := strings.TrimSpace(query.Get("entity_id"))
	if entityID != "" && entityID == rawID {
		query.Set("entity_id", canonicalID)
		entityID = canonicalID
	}

	slog.Debug("gateway.comments.list",
		"canonical_ontology_id", canonicalID,
		"canonical_entity_id", entityID,
		"route", route,
		"request_id", requestID(c),
	)

	target := fmt.Sprintf("%s/api/v1/ontologies/%s/comments",
		h.commentingBaseURL, url.PathEscape(canonicalID))
	h.forward(c, http.MethodGet, target, query, nil, route, start)
}

// HandleCreateComment serves POST /ontologies/:id/comments and
// POST /projects/:id/comments.
func (h *CommentHandler) HandleCreateComment(c *gin.Context) {
	start := time.Now()
	route := "POST " + c.FullPath()
	rawID := strings.TrimSpace(c.Param("id"))

	canonicalID, ok := h.resolveCanonicalOntologyID(c, rawID, route)
	if !ok {
		return
	}

	body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxCommentBodyBytes+1))
	if err != nil {
		writeEnvelopeError(c, http.StatusBadRequest, "INVALID_REQUEST", "Unable to read request body.")
		return
	}
	if len(body) > maxCommentBodyBytes {
		writeEnvelopeError(c, http.StatusRequestEntityTooLarge, "REQUEST_TOO_LARGE", "Comment request body is too large.")
		return
	}

	entityID := ""
	var payload map[string]any
	if len(bytes.TrimSpace(body)) > 0 && json.Unmarshal(body, &payload) == nil {
		if rawEntity, ok := payload["entity_id"].(string); ok {
			entityID = strings.TrimSpace(rawEntity)
			if entityID == rawID {
				payload["entity_id"] = canonicalID
				if normalized, err := json.Marshal(payload); err == nil {
					body = normalized
				}
				entityID = canonicalID
			}
		}
	}

	slog.Debug("gateway.comments.create",
		"canonical_ontology_id", canonicalID,
		"canonical_entity_id", entityID,
		"route", route,
		"request_id", requestID(c),
	)

	target := fmt.Sprintf("%s/api/v1/ontologies/%s/comments",
		h.commentingBaseURL, url.PathEscape(canonicalID))
	h.forward(c, http.MethodPost, target, cloneQueryValues(c.Request.URL.Query()), body, route, start)
}

// HandleCountComments serves GET /comments/count. When ontology_id is
// supplied it is resolved to the canonical ontology id so project and
// ontology queries return the same count.
func (h *CommentHandler) HandleCountComments(c *gin.Context) {
	start := time.Now()
	route := "GET " + c.FullPath()
	query := cloneQueryValues(c.Request.URL.Query())
	rawOntologyID := strings.TrimSpace(query.Get("ontology_id"))

	if rawOntologyID != "" {
		canonicalID, ok := h.resolveCanonicalOntologyID(c, rawOntologyID, route)
		if !ok {
			return
		}
		if entityID := strings.TrimSpace(query.Get("entity_id")); entityID != "" && entityID == rawOntologyID {
			query.Set("entity_id", canonicalID)
		}
		query.Set("ontology_id", canonicalID)

		slog.Debug("gateway.comments.count",
			"canonical_ontology_id", canonicalID,
			"canonical_entity_id", strings.TrimSpace(query.Get("entity_id")),
			"route", route,
			"request_id", requestID(c),
		)
	}

	target := h.commentingBaseURL + "/api/v1/comments/count"
	h.forward(c, http.MethodGet, target, query, nil, route, start)
}

// resolveCanonicalOntologyID maps a project/ontology/slug identifier to the
// canonical ontology id. Unknown identifiers produce an explicit 404 envelope.
func (h *CommentHandler) resolveCanonicalOntologyID(c *gin.Context, rawID, route string) (string, bool) {
	if rawID == "" {
		writeEnvelopeError(c, http.StatusBadRequest, "MISSING_TARGET_ID", "Comment target identifier is required.")
		return "", false
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()

	ontologyID, err := h.resolver.ResolveOntologyID(ctx, extractToken(c), rawID)
	if err != nil {
		if errors.Is(err, errValidationProjectNotFound) {
			writeEnvelopeError(c, http.StatusNotFound, "PROJECT-NOT-FOUND", "Project or ontology not found.")
			return "", false
		}
		logUpstreamFailure(route, requestID(c), "auth-service", err)
		writeEnvelopeError(c, http.StatusServiceUnavailable, "COMMENTS-UNAVAILABLE", "Comment target resolution is unavailable.")
		return "", false
	}

	ontologyID = strings.TrimSpace(ontologyID)
	if ontologyID == "" {
		writeEnvelopeError(c, http.StatusNotFound, "PROJECT-NOT-FOUND", "Project or ontology not found.")
		return "", false
	}

	slog.Debug("gateway.comments.resolver_mapping",
		"project_id", rawID,
		"ontology_id", ontologyID,
		"mapping_changed", rawID != ontologyID,
		"route", route,
		"request_id", requestID(c),
	)
	return ontologyID, true
}

func (h *CommentHandler) forward(
	c *gin.Context,
	method, target string,
	query url.Values,
	body []byte,
	route string,
	start time.Time,
) {
	if encoded := query.Encode(); encoded != "" {
		target += "?" + encoded
	}

	var reader io.Reader
	if body != nil {
		reader = bytes.NewReader(body)
	}
	req, err := http.NewRequestWithContext(c.Request.Context(), method, target, reader)
	if err != nil {
		writeEnvelopeError(c, http.StatusInternalServerError, "COMMENTS-REQUEST-FAILED", "Unable to build comment request.")
		return
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for _, header := range []string{
		"Authorization",
		"Idempotency-Key",
		"X-Trace-Id",
		"X-Correlation-Id",
		"X-User-Id",
		"X-User-Roles",
		"X-User-Tenant-Id",
		"traceparent",
		"tracestate",
	} {
		if value := c.GetHeader(header); value != "" {
			req.Header.Set(header, value)
		}
	}
	if req.Header.Get("X-User-Id") == "" {
		if userID := currentUserID(c); userID != "" {
			req.Header.Set("X-User-Id", userID)
		}
	}

	resp, err := h.httpClient.Do(req)
	if err != nil {
		logUpstreamFailure(route, requestID(c), "commenting-service", err)
		writeEnvelopeError(c, http.StatusServiceUnavailable, "COMMENTS-UNAVAILABLE", "Commenting service is unavailable.")
		return
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 4*maxCommentBodyBytes))
	if err != nil {
		logUpstreamFailure(route, requestID(c), "commenting-service", err)
		writeEnvelopeError(c, http.StatusBadGateway, "COMMENTS-UPSTREAM-ERROR", "Commenting service returned an unreadable response.")
		return
	}

	contentType := resp.Header.Get("Content-Type")
	if contentType == "" {
		contentType = "application/json"
	}
	c.Data(resp.StatusCode, contentType, respBody)
	logRequestFinished(c, route, start)
}

func cloneQueryValues(values url.Values) url.Values {
	clone := make(url.Values, len(values))
	for key, entries := range values {
		clone[key] = append([]string(nil), entries...)
	}
	return clone
}
