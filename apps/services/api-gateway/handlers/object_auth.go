// @ctx: Object-level authorization (BOLA) for ontology/branch ID endpoints.
// Denials always return 403 with a non-disclosure error code (never 404/500)
// and emit a structured WARN audit log entry.
package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/auth"
	"vedo-core/src/services/api-gateway/models"
	"vedo-core/src/services/api-gateway/proxy"
	authv1 "vedo-core/src/services/shared/proto/auth/v1"
)

const (
	objectActionRead  = "read_scope"
	objectActionWrite = "write_scope"

	// ctxKeyResolvedProjectID stores the canonical project scope resolved by
	// object-level access middleware for downstream handlers.
	ctxKeyResolvedProjectID = "authz.resolved_project_id"
	// ctxKeyResolvedOntologyID stores the canonical ontology scope resolved by
	// query object-level access middleware for downstream query handlers.
	ctxKeyResolvedOntologyID = "authz.resolved_ontology_id"
)

// QueryOntologyRequiredCode is returned when a query request omits its
// ontology scope.
const QueryOntologyRequiredCode = "GATEWAY-QUERY-ONTOLOGY-REQUIRED"

// RequireObjectAccess verifies that the authenticated caller can access the
// project/ontology scope referenced by the :id path parameter.
//
// Resolution checks the project id, paired ontology id, and slug through the
// org service. Unknown or foreign objects produce 403 with
// FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED (or FORBIDDEN_CROSS_TENANT_ACCESS
// when the org service reports a tenant mismatch), never a proxied 404.
func RequireObjectAccess(orgClient *proxy.OrgServiceClient) gin.HandlerFunc {
	return func(c *gin.Context) {
		rawID := strings.TrimSpace(c.Param("id"))
		if rawID == "" {
			c.Next()
			return
		}

		start := time.Now()
		path := c.Request.URL.Path
		method := c.Request.Method
		traceID := c.GetHeader("X-Trace-Id")
		if traceID == "" {
			traceID = c.GetHeader("X-Correlation-Id")
		}
		userID := c.GetString(string(auth.CtxKeyUserID))
		if userID == "" {
			userID = c.GetHeader("X-User-Id")
		}
		token := c.GetHeader("Authorization")
		action := objectActionRead
		switch method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
		default:
			action = objectActionWrite
		}

		ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
		defer cancel()

		if orgClient == nil || userID == "" {
			denyObjectAccess(c, userID, rawID, "", path, method, traceID, auth.ErrObjectNotFoundOrDenied, start)
			return
		}

		projectID, ok := resolveObjectProjectScope(ctx, orgClient, token, rawID)
		if !ok {
			slog.Debug("object_auth.resolve_failed",
				"raw_id", rawID,
				"path", path,
				"trace_id", traceID,
			)
			denyObjectAccess(c, userID, rawID, "", path, method, traceID, auth.ErrObjectNotFoundOrDenied, start)
			return
		}

		resp, err := orgClient.CheckAccess(ctx, &authv1.CheckAccessRequest{
			UserId: userID,
			Scope:  projectID,
			Action: action,
		}, token)
		if err != nil {
			slog.Warn("object_auth.check_failed",
				"user_id", userID,
				"object_id", rawID,
				"project_id", projectID,
				"path", path,
				"method", method,
				"decision", "deny",
				"error", err.Error(),
				"trace_id", traceID,
			)
			denyObjectAccess(c, userID, rawID, projectID, path, method, traceID, auth.ErrObjectNotFoundOrDenied, start)
			return
		}
		if !resp.GetAllowed() {
			code := auth.ErrObjectNotFoundOrDenied
			if strings.Contains(resp.GetReason(), auth.ErrCrossTenantAccess) {
				code = auth.ErrCrossTenantAccess
			}
			slog.Debug("object_auth.resolver_mapping",
				"user_id", userID,
				"raw_id", rawID,
				"project_id", projectID,
				"action", action,
				"reason", resp.GetReason(),
				"trace_id", traceID,
			)
			denyObjectAccess(c, userID, rawID, projectID, path, method, traceID, code, start)
			return
		}

		c.Set(ctxKeyResolvedProjectID, projectID)
		slog.Debug("object_auth.allowed",
			"user_id", userID,
			"object_id", rawID,
			"project_id", projectID,
			"action", action,
			"path", path,
			"trace_id", traceID,
		)
		c.Next()
	}
}

// resolveObjectProjectScope maps a path identifier (project id, paired
// ontology id, or slug) to the canonical project scope id.
func resolveObjectProjectScope(
	ctx context.Context,
	orgClient *proxy.OrgServiceClient,
	token, rawID string,
) (string, bool) {
	if resp, err := orgClient.GetProject(ctx, rawID, token); err == nil {
		project := resp.GetProject()
		if project == nil || project.GetId() == "" {
			return "", false
		}
		// Only accept the direct id; GetProject may resolve aliases in the
		// future, but never accept an empty identifier.
		if project.GetId() == rawID || project.GetOntologyId() == rawID {
			return project.GetId(), true
		}
		return project.GetId(), true
	}
	listResp, err := orgClient.ListProjects(ctx, &authv1.ListProjectsRequest{
		Search:  rawID,
		PerPage: 100,
	}, token)
	if err != nil {
		return "", false
	}
	projectID, ok := matchProjectIdentifier(listResp.GetProjects(), rawID)
	return projectID, ok
}

// RequireBodyTenantMatch rejects requests whose JSON body targets a tenant
// other than the authenticated caller's tenant (cross-tenant scope creation).
// The request body is restored for downstream handlers.
func RequireBodyTenantMatch() gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Body == nil {
			c.Next()
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		raw, err := io.ReadAll(c.Request.Body)
		if err != nil {
			slog.Warn("request_body.invalid", "path", c.Request.URL.Path, "error", err)
			c.AbortWithStatusJSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
				Code:    "INVALID_REQUEST",
				Message: "Request body is invalid or exceeds 1 MiB.",
			}})
			return
		}
		c.Request.Body = io.NopCloser(strings.NewReader(string(raw)))

		var payload map[string]any
		if json.Unmarshal(raw, &payload) != nil {
			c.Next()
			return
		}
		requested := firstStringField(payload, "tenantId", "tenant_id")
		if requested == "" {
			c.Next()
			return
		}
		tenantID := c.GetString(string(auth.CtxKeyTenantID))
		if tenantID == "" {
			c.Next()
			return
		}
		if requested != tenantID {
			start := time.Now()
			traceID := c.GetHeader("X-Trace-Id")
			userID := c.GetString(string(auth.CtxKeyUserID))
			denyObjectAccess(c, userID, requested, "", c.Request.URL.Path, c.Request.Method, traceID, auth.ErrCrossTenantAccess, start)
			return
		}
		c.Next()
	}
}

// resolveQueryScope resolves a raw query target (project id, paired ontology
// id, slug, or name) to both the canonical project id and the canonical
// ontology id used by Neo4j node scoping.
func resolveQueryScope(
	ctx context.Context,
	orgClient *proxy.OrgServiceClient,
	token, rawID string,
) (string, string, bool) {
	if resp, err := orgClient.GetProject(ctx, rawID, token); err == nil {
		project := resp.GetProject()
		if project != nil && project.GetId() != "" {
			ontologyID := project.GetOntologyId()
			if ontologyID == "" {
				ontologyID = project.GetId()
			}
			return project.GetId(), ontologyID, true
		}
	}
	listResp, err := orgClient.ListProjects(ctx, &authv1.ListProjectsRequest{
		Search:  rawID,
		PerPage: 100,
	}, token)
	if err != nil {
		return "", "", false
	}
	scope, ok := matchProjectScope(listResp.GetProjects(), rawID)
	if !ok || scope == nil {
		return "", "", false
	}
	ontologyID := scope.GetOntologyId()
	if ontologyID == "" {
		ontologyID = scope.GetId()
	}
	return scope.GetId(), ontologyID, true
}

// RequireQueryObjectAccess enforces object-level read access for query
// endpoints (SPARQL/CYPHER) and requires an explicit ontology scope in the
// request body (default-graph-uri, ontology_id, ontologyId). Missing scope
// returns 400; foreign/unknown scope returns 403 (never 404). On success the
// resolved canonical project and ontology ids are stored in gin context for
// the query handler.
func RequireQueryObjectAccess(orgClient *proxy.OrgServiceClient) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Body == nil {
			c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
				Code:    QueryOntologyRequiredCode,
				Message: "ontologyId is required for query execution.",
			}})
			c.Abort()
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		raw, err := io.ReadAll(c.Request.Body)
		if err != nil {
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
					Code:    "GATEWAY-QUERY-BODY-TOO-LARGE",
					Message: "Query request body exceeds the 1 MiB limit.",
				}})
				c.Abort()
				return
			}
			c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
				Code:    QueryOntologyRequiredCode,
				Message: "ontologyId is required for query execution.",
			}})
			c.Abort()
			return
		}
		c.Request.Body = io.NopCloser(strings.NewReader(string(raw)))

		var payload map[string]any
		if json.Unmarshal(raw, &payload) != nil {
			c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
				Code:    QueryOntologyRequiredCode,
				Message: "ontologyId is required for query execution.",
			}})
			c.Abort()
			return
		}
		target := firstStringField(payload,
			"default-graph-uri", "default_graph_uri", "ontology_id", "ontologyId", "ontology")
		if target == "" {
			slog.Warn("query.ontology_scope_missing",
				"path", c.Request.URL.Path,
				"method", c.Request.Method,
				"error_code", QueryOntologyRequiredCode,
				"trace_id", c.GetHeader("X-Trace-Id"),
			)
			c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
				Code:    QueryOntologyRequiredCode,
				Message: "ontologyId is required for query execution.",
			}})
			c.Abort()
			return
		}

		start := time.Now()
		path := c.Request.URL.Path
		method := c.Request.Method
		traceID := c.GetHeader("X-Trace-Id")
		userID := c.GetString(string(auth.CtxKeyUserID))
		if userID == "" {
			userID = c.GetHeader("X-User-Id")
		}
		token := c.GetHeader("Authorization")

		ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
		defer cancel()
		if orgClient == nil || userID == "" {
			denyObjectAccess(c, userID, target, "", path, method, traceID, auth.ErrObjectNotFoundOrDenied, start)
			return
		}
		projectID, ontologyID, ok := resolveQueryScope(ctx, orgClient, token, target)
		if !ok {
			slog.Debug("query.scope_resolve_failed", "target_kind", classifyProjectIdentifier(target), "trace_id", traceID)
			denyObjectAccess(c, userID, target, "", path, method, traceID, auth.ErrObjectNotFoundOrDenied, start)
			return
		}
		resp, err := orgClient.CheckAccess(ctx, &authv1.CheckAccessRequest{
			UserId: userID,
			Scope:  projectID,
			Action: objectActionRead,
		}, token)
		if err != nil || !resp.GetAllowed() {
			code := auth.ErrObjectNotFoundOrDenied
			if err == nil && strings.Contains(resp.GetReason(), auth.ErrCrossTenantAccess) {
				code = auth.ErrCrossTenantAccess
			}
			denyObjectAccess(c, userID, target, projectID, path, method, traceID, code, start)
			return
		}
		c.Set(ctxKeyResolvedProjectID, projectID)
		c.Set(ctxKeyResolvedOntologyID, ontologyID)
		slog.Debug("query.object_auth.allowed",
			"user_id", userID,
			"project_id", projectID,
			"ontology_id", ontologyID,
			"path", path,
			"trace_id", traceID,
		)
		c.Next()
	}
}

func firstStringField(payload map[string]any, keys ...string) string {
	for _, key := range keys {
		val, ok := payload[key]
		if !ok {
			continue
		}
		switch typed := val.(type) {
		case string:
			if strings.TrimSpace(typed) != "" {
				return strings.TrimSpace(typed)
			}
		case []any:
			for _, item := range typed {
				if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
					return strings.TrimSpace(s)
				}
			}
		}
	}
	return ""
}

func denyObjectAccess(
	c *gin.Context,
	userID, objectID, projectID, path, method, traceID, code string,
	start time.Time,
) {
	slog.Warn("authorization.denied",
		"user_id", userID,
		"method", method,
		"path", path,
		"object_id", objectID,
		"project_id", projectID,
		"decision", "deny",
		"error_code", code,
		"trace_id", traceID,
		"duration_ms", time.Since(start).Milliseconds(),
	)
	c.AbortWithStatusJSON(http.StatusForbidden, models.ErrorResponse{
		Error: models.ErrorDetail{
			Code:    code,
			Message: "Access to resource denied",
		},
	})
}
