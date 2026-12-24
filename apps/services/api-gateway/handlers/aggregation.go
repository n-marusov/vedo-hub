// @ctx: Shared aggregation helpers for dashboard, inbox, and search handlers.
package handlers

import (
	"context"
	"encoding/json"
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

// ProjectSummary is the gateway-side projection of an org project scope.
type ProjectSummary struct {
	ID          string
	Name        string
	Description string
	Visibility  string
	Slug        string
	OntologyID  string
}

// GroupSummary is the gateway-side projection of an org group scope.
type GroupSummary struct {
	ID          string
	Name        string
	Description string
	Visibility  string
	Slug        string
}

// ScopeSource lists organization scopes visible to the authenticated caller.
type ScopeSource interface {
	ListProjects(ctx context.Context, token, search string) ([]ProjectSummary, error)
	ListGroups(ctx context.Context, token, search string) ([]GroupSummary, error)
}

type orgScopeSource struct {
	client *proxy.OrgServiceClient
}

// NewOrgScopeSource adapts the auth-service gRPC org client to ScopeSource.
func NewOrgScopeSource(client *proxy.OrgServiceClient) ScopeSource {
	return &orgScopeSource{client: client}
}

func (s *orgScopeSource) ListProjects(ctx context.Context, token, search string) ([]ProjectSummary, error) {
	resp, err := s.client.ListProjects(ctx, &authv1.ListProjectsRequest{Search: search}, token)
	if err != nil {
		return nil, err
	}
	projects := make([]ProjectSummary, 0, len(resp.GetProjects()))
	for _, p := range resp.GetProjects() {
		if p == nil {
			continue
		}
		projects = append(projects, ProjectSummary{
			ID:          p.GetId(),
			Name:        p.GetName(),
			Description: p.GetDescription(),
			Visibility:  p.GetVisibility(),
			Slug:        p.GetSlug(),
			OntologyID:  p.GetOntologyId(),
		})
	}
	return projects, nil
}

func (s *orgScopeSource) ListGroups(ctx context.Context, token, search string) ([]GroupSummary, error) {
	resp, err := s.client.ListGroups(ctx, &authv1.ListGroupsRequest{Search: search}, token)
	if err != nil {
		return nil, err
	}
	groups := make([]GroupSummary, 0, len(resp.GetGroups()))
	for _, g := range resp.GetGroups() {
		if g == nil {
			continue
		}
		groups = append(groups, GroupSummary{
			ID:          g.GetId(),
			Name:        g.GetName(),
			Description: g.GetDescription(),
			Visibility:  g.GetVisibility(),
			Slug:        g.GetSlug(),
		})
	}
	return groups, nil
}

// apiEnvelope is the uniform contract envelope for new gateway endpoints:
// {success, data, error, metadata}.
type apiEnvelope struct {
	Success  bool                `json:"success"`
	Data     any                 `json:"data"`
	Error    *models.ErrorDetail `json:"error"`
	Metadata map[string]any      `json:"metadata,omitempty"`
}

func writeEnvelope(c *gin.Context, status int, data any, metadata map[string]any) {
	c.JSON(status, apiEnvelope{Success: true, Data: data, Error: nil, Metadata: metadata})
}

func writeEnvelopeError(c *gin.Context, status int, code, message string) {
	c.JSON(status, apiEnvelope{
		Success: false,
		Data:    nil,
		Error:   &models.ErrorDetail{Code: code, Message: message},
	})
}

// bearerToken returns the raw JWT without the "Bearer " prefix.
func bearerToken(c *gin.Context) string {
	return strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer ")
}

func currentUserID(c *gin.Context) string {
	return c.GetString(string(auth.CtxKeyUserID))
}

func requestID(c *gin.Context) string {
	if id := c.GetHeader("X-Request-Id"); id != "" {
		return id
	}
	if id := c.GetHeader("X-Trace-Id"); id != "" {
		return id
	}
	return c.GetHeader("X-Correlation-Id")
}

// fetchUpstreamJSON GETs a URL with the caller's Authorization header and
// decodes the JSON body into out. It returns the upstream HTTP status.
func fetchUpstreamJSON(ctx context.Context, client *http.Client, url, authorization, traceID string, out any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return 0, err
	}
	if authorization != "" {
		req.Header.Set("Authorization", authorization)
	}
	if traceID != "" {
		req.Header.Set("X-Trace-Id", traceID)
	}
	resp, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 32*1024))
		return resp.StatusCode, nil
	}
	limited := io.LimitReader(resp.Body, 2*1024*1024)
	if err := json.NewDecoder(limited).Decode(out); err != nil {
		return resp.StatusCode, err
	}
	return resp.StatusCode, nil
}

func logUpstreamFailure(route, requestID, service string, err error) {
	if err != nil {
		slog.Error("gateway.aggregation.upstream_failed",
			"route", route,
			"request_id", requestID,
			"service", service,
			"error_kind", classifyAggregationError(err),
		)
		return
	}
	slog.Error("gateway.aggregation.upstream_unavailable",
		"route", route,
		"request_id", requestID,
		"service", service,
		"error_kind", "unavailable",
	)
}

func classifyAggregationError(err error) string {
	if err == nil {
		return "none"
	}
	msg := strings.ToLower(err.Error())
	switch {
	case strings.Contains(msg, "timeout"), strings.Contains(msg, "deadline"):
		return "timeout"
	case strings.Contains(msg, "connection refused"), strings.Contains(msg, "no such host"):
		return "connection"
	default:
		return "upstream"
	}
}

func aggregationHTTPClient() *http.Client {
	return &http.Client{Timeout: 2 * time.Second}
}

func logRequestFinished(c *gin.Context, route string, start time.Time) {
	slog.Info("gateway.request.finished",
		"route", route,
		"method", c.Request.Method,
		"status", c.Writer.Status(),
		"duration_ms", time.Since(start).Milliseconds(),
		"request_id", requestID(c),
	)
}
