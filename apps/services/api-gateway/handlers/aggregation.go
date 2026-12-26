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
	ParentID    string
}

// GroupSummary is the gateway-side projection of an org group scope.
type GroupSummary struct {
	ID          string
	Name        string
	Description string
	Visibility  string
	Slug        string
	ParentID    string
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
	return projectSummariesFromScopes(resp.GetProjects()), nil
}

func (s *orgScopeSource) ListGroups(ctx context.Context, token, search string) ([]GroupSummary, error) {
	resp, err := s.client.ListGroups(ctx, &authv1.ListGroupsRequest{Search: search}, token)
	if err != nil {
		return nil, err
	}
	return groupSummariesFromScopes(resp.GetGroups()), nil
}

// projectSummariesFromScopes maps auth-service project scopes to gateway
// projections, preserving the parent group id for group filtering.
func projectSummariesFromScopes(scopes []*authv1.Scope) []ProjectSummary {
	out := make([]ProjectSummary, 0, len(scopes))
	for _, p := range scopes {
		if p == nil {
			continue
		}
		out = append(out, ProjectSummary{
			ID:          p.GetId(),
			Name:        p.GetName(),
			Description: p.GetDescription(),
			Visibility:  p.GetVisibility(),
			Slug:        p.GetSlug(),
			OntologyID:  p.GetOntologyId(),
			ParentID:    p.GetParentId(),
		})
	}
	return out
}

// groupSummariesFromScopes maps auth-service group scopes to gateway
// projections, preserving the parent group id for subtree filtering.
func groupSummariesFromScopes(scopes []*authv1.Scope) []GroupSummary {
	out := make([]GroupSummary, 0, len(scopes))
	for _, g := range scopes {
		if g == nil {
			continue
		}
		out = append(out, GroupSummary{
			ID:          g.GetId(),
			Name:        g.GetName(),
			Description: g.GetDescription(),
			Visibility:  g.GetVisibility(),
			Slug:        g.GetSlug(),
			ParentID:    g.GetParentId(),
		})
	}
	return out
}

// groupSubtreeIDs returns the root group id plus all descendant group ids.
func groupSubtreeIDs(groups []GroupSummary, rootID string) map[string]bool {
	ids := map[string]bool{rootID: true}
	changed := true
	for changed {
		changed = false
		for _, g := range groups {
			if g.ID != "" && g.ParentID != "" && ids[g.ParentID] && !ids[g.ID] {
				ids[g.ID] = true
				changed = true
			}
		}
	}
	return ids
}

// filterProjectsByGroup returns projects directly in the group or any of its
// descendant subgroups.
func filterProjectsByGroup(projects []ProjectSummary, groups []GroupSummary, groupID string) []ProjectSummary {
	ids := groupSubtreeIDs(groups, groupID)
	out := make([]ProjectSummary, 0)
	for _, p := range projects {
		if p.ParentID != "" && ids[p.ParentID] {
			out = append(out, p)
		}
	}
	return out
}

// findDemoGroup locates the VEDO Demos group by slug or display name.
func findDemoGroup(groups []GroupSummary) (GroupSummary, bool) {
	for _, g := range groups {
		if strings.EqualFold(strings.TrimSpace(g.Slug), "vedo-demos") ||
			strings.EqualFold(strings.TrimSpace(g.Name), "VEDO Demos") {
			return g, true
		}
	}
	return GroupSummary{}, false
}

func groupNameByID(groups []GroupSummary, id string) string {
	for _, g := range groups {
		if g.ID == id {
			return g.Name
		}
	}
	return ""
}

// projectSummaryPayload shapes a project for group/project list responses per
// the ProjectSummary OpenAPI schema.
func projectSummaryPayload(p ProjectSummary, groupName string) gin.H {
	return gin.H{
		"id":          p.ID,
		"name":        p.Name,
		"label":       p.Name,
		"description": p.Description,
		"visibility":  p.Visibility,
		"group_id":    p.ParentID,
		"group_name":  groupName,
		"ontology_id": p.OntologyID,
	}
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
