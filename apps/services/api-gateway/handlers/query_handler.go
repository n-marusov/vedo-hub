package handlers

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	ontologyv1 "vedo-core/src/services/shared/proto/ontology/v1"

	"vedo-core/src/services/api-gateway/proxy"
	"vedo-core/src/services/api-gateway/services"
)

const maxQueryBodyBytes = 1 << 20

// QueryRequest is the expected JSON body for SPARQL/CYPHER queries.
type QueryRequest struct {
	Query           string `json:"query"`
	OntologyID      string `json:"ontologyId,omitempty"`
	OntologyIDSnake string `json:"ontology_id,omitempty"`
}

func (r QueryRequest) requestedOntologyID() string {
	if id := strings.TrimSpace(r.OntologyID); id != "" {
		return id
	}
	return strings.TrimSpace(r.OntologyIDSnake)
}

// QueryHandler handles SPARQL and CYPHER query endpoints with read-only
// enforcement, mandatory LIMIT injection, rate limiting, and audit logging.
type QueryHandler struct {
	ontologyProxy *proxy.Proxy
	grpcClient    *proxy.OntologyServiceClient
	rateLimiter   *services.RateLimiter
	maxLimit      int
}

// NewQueryHandler creates a new QueryHandler with optional gRPC client.
func NewQueryHandler(ontologyProxy *proxy.Proxy, maxLimit int, grpcClient *proxy.OntologyServiceClient) *QueryHandler {
	if maxLimit <= 0 {
		maxLimit = 1000
	}
	return &QueryHandler{
		ontologyProxy: ontologyProxy,
		grpcClient:    grpcClient,
		rateLimiter:   services.NewRateLimiter(maxLimit),
		maxLimit:      maxLimit,
	}
}

// HandleSPARQL handles POST /api/v1/sparql.
func (h *QueryHandler) HandleSPARQL(c *gin.Context) {
	h.handleQuery(c, "sparql")
}

// HandleCYPHER handles POST /api/v1/cypher.
func (h *QueryHandler) HandleCYPHER(c *gin.Context) {
	h.handleQuery(c, "cypher")
}

func (h *QueryHandler) handleQuery(c *gin.Context, queryType string) {
	start := time.Now()
	traceID := c.GetHeader("X-Trace-Id")
	userID := c.GetHeader("X-User-Id")
	sourceIP := c.ClientIP()

	// Parse the request body with the documented 1 MiB boundary.
	if c.Request.Body != nil && c.Request.ContentLength > maxQueryBodyBytes {
		slog.Warn("query.body_too_large", "type", queryType, "trace_id", traceID)
		c.JSON(http.StatusBadRequest, gin.H{
			"error": gin.H{
				"code":    "GATEWAY-QUERY-BODY-TOO-LARGE",
				"message": "Query request body exceeds the 1 MiB limit.",
			},
		})
		return
	}
	if c.Request.Body != nil {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxQueryBodyBytes)
	}
	var req QueryRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		var maxErr *http.MaxBytesError
		code := "GATEWAY-QUERY-INVALID-BODY"
		message := "Invalid request body. Expected {\"query\": \"...\", \"ontologyId\": \"...\"}."
		if errors.As(err, &maxErr) {
			code = "GATEWAY-QUERY-BODY-TOO-LARGE"
			message = "Query request body exceeds the 1 MiB limit."
		}
		slog.Warn("query.invalid_body",
			"type", queryType,
			"trace_id", traceID,
			"error", err,
		)
		c.JSON(http.StatusBadRequest, gin.H{
			"error": gin.H{
				"code":    code,
				"message": message,
			},
		})
		return
	}

	// Require an ontology scope. The object-auth middleware resolves the
	// canonical ontology id into context; when the handler is invoked directly
	// (unit tests/internal callers) fall back to the request body value.
	ontologyID := strings.TrimSpace(c.GetString(ctxKeyResolvedOntologyID))
	if ontologyID == "" {
		ontologyID = req.requestedOntologyID()
	}
	if ontologyID == "" {
		slog.Warn("query.ontology_scope_missing",
			"type", queryType,
			"trace_id", traceID,
			"user_id", userID,
			"error_code", QueryOntologyRequiredCode,
		)
		c.JSON(http.StatusBadRequest, gin.H{
			"error": gin.H{
				"code":    QueryOntologyRequiredCode,
				"message": "ontologyId is required for query execution.",
			},
		})
		return
	}

	// Validate query
	var validation *services.QueryValidationResult
	switch queryType {
	case "sparql":
		validation = services.ValidateAndSanitizeSPARQL(req.Query, h.maxLimit)
	case "cypher":
		validation = services.ValidateAndSanitizeCYPHER(req.Query, h.maxLimit)
	}

	if !validation.Valid {
		slog.Warn("query.rejected",
			"type", queryType,
			"trace_id", traceID,
			"user_id", userID,
			"error_code", validation.ErrorCode,
		)
		c.JSON(http.StatusBadRequest, gin.H{
			"error": gin.H{
				"code":    validation.ErrorCode,
				"message": validation.ErrorMessage,
			},
		})
		return
	}

	// Rate limiting
	roles := c.GetStringSlice("auth_roles")
	tier := services.ResolveTier(roles)
	rateLimitKey := userID
	if rateLimitKey == "" {
		rateLimitKey = sourceIP
	}

	allowed, retryAfter := h.rateLimiter.Allow(rateLimitKey, tier)
	if !allowed {
		seconds := int(retryAfter.Seconds()) + 1
		slog.Warn("query.rate_limited",
			"type", queryType,
			"tier", tier,
			"trace_id", traceID,
			"user_id", userID,
			"retry_after", seconds,
		)
		c.Header("Retry-After", fmt.Sprintf("%d", seconds))
		c.JSON(http.StatusTooManyRequests, gin.H{
			"error": gin.H{
				"code":    "GATEWAY-RATE-LIMITED",
				"message": fmt.Sprintf("Rate limit exceeded. Retry after %d seconds.", seconds),
			},
		})
		return
	}

	// Audit logging
	queryHash := sha256Hash(req.Query)
	slog.Info("query.executing",
		"type", queryType,
		"ontology_id", ontologyID,
		"trace_id", traceID,
		"user_id", userID,
		"source_ip", sourceIP,
		"query_hash", queryHash[:16],
		"tier", tier,
	)

	// Try gRPC first; fallback to HTTP proxy
	if h.grpcClient != nil {
		if err := h.forwardViaGRPC(c, queryType, ontologyID, validation.SanitizedQuery); err == nil {
			duration := time.Since(start).Milliseconds()
			slog.Debug("query.completed.via_grpc",
				"type", queryType,
				"ontology_id", ontologyID,
				"trace_id", traceID,
				"duration_ms", duration,
			)
			return
		}
		slog.Debug("query.grpc_fallback_to_http",
			"type", queryType,
			"ontology_id", ontologyID,
			"trace_id", traceID,
		)
	}

	// Fallback: Replace the request body with the sanitized query and preserve
	// the canonical ontology scope for ontology-service node scoping.
	sanitizedBody, _ := json.Marshal(QueryRequest{
		Query:      validation.SanitizedQuery,
		OntologyID: ontologyID,
	})
	c.Request.Body = io.NopCloser(bytes.NewReader(sanitizedBody))
	c.Request.ContentLength = int64(len(sanitizedBody))

	// Forward to upstream via proxy
	h.ontologyProxy.ServeHTTP(c.Writer, c.Request)

	// Log completion
	duration := time.Since(start).Milliseconds()
	slog.Debug("query.completed",
		"type", queryType,
		"ontology_id", ontologyID,
		"trace_id", traceID,
		"duration_ms", duration,
	)
}

// forwardViaGRPC attempts to execute the query via gRPC with the resolved
// canonical ontology scope. Falls back to HTTP when gRPC is unavailable.
func (h *QueryHandler) forwardViaGRPC(c *gin.Context, queryType, ontologyID, sanitizedQuery string) error {
	if ontologyID == "" {
		return errGRPCNotAvailable
	}
	start := time.Now()

	switch queryType {
	case "sparql":
		resp, err := h.grpcClient.ExecuteSPARQL(c.Request.Context(), &ontologyv1.ExecuteSPARQLRequest{
			OntologyId: ontologyID,
			Query:      sanitizedQuery,
			MaxResults: int32(h.maxLimit),
		})
		if err != nil {
			slog.Debug("query.grpc_sparql_failed", "error", err)
			return err
		}
		if resp.GetError() != nil {
			return fmt.Errorf("sparql gRPC error: %s", resp.GetError().GetMessage())
		}
		return writeGRPCQueryResponse(c, resp.GetResultsJson(), resp.GetResultCount(), time.Since(start).Milliseconds())
	case "cypher":
		resp, err := h.grpcClient.ExecuteCYPHER(c.Request.Context(), &ontologyv1.ExecuteCYPHERRequest{
			OntologyId: ontologyID,
			Query:      sanitizedQuery,
			MaxResults: int32(h.maxLimit),
		})
		if err != nil {
			slog.Debug("query.grpc_cypher_failed", "error", err)
			return err
		}
		if resp.GetError() != nil {
			return fmt.Errorf("cypher gRPC error: %s", resp.GetError().GetMessage())
		}
		return writeGRPCQueryResponse(c, resp.GetResultsJson(), resp.GetResultCount(), time.Since(start).Milliseconds())
	}
	return fmt.Errorf("unsupported query type %q", queryType)
}

func writeGRPCQueryResponse(c *gin.Context, resultsJSON string, count int32, executionTimeMs int64) error {
	var results any = []any{}
	if resultsJSON != "" {
		if err := json.Unmarshal([]byte(resultsJSON), &results); err != nil {
			slog.Warn("[FIX] query grpc result decode failed", "error", err)
			return err
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"results":           results,
		"triple_count":      count,
		"execution_time_ms": executionTimeMs,
	})
	return nil
}

func sha256Hash(s string) string {
	h := sha256.Sum256([]byte(s))
	return fmt.Sprintf("%x", h)
}
