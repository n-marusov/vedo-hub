// @ctx: Authenticated global search handler scoped to caller-visible org scopes.
package handlers

import (
	"context"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// SearchResultItem is one authenticated search result.
type SearchResultItem struct {
	ID        string `json:"id"`
	Type      string `json:"type"`
	Label     string `json:"label"`
	Subtitle  string `json:"subtitle"`
	ProjectID string `json:"projectId,omitempty"`
	Route     string `json:"route,omitempty"`
	State     string `json:"state,omitempty"`
}

// SearchHandler serves GET /api/v1/search.
type SearchHandler struct {
	scopes ScopeSource
}

// NewSearchHandler creates an authenticated search handler.
func NewSearchHandler(scopes ScopeSource) *SearchHandler {
	return &SearchHandler{scopes: scopes}
}

// HandleSearch serves GET /api/v1/search?q=&scope=&project_id=&limit=.
func (h *SearchHandler) HandleSearch(c *gin.Context) {
	start := time.Now()
	reqID := requestID(c)
	query := strings.TrimSpace(c.Query("q"))
	scope := strings.TrimSpace(c.Query("scope"))
	projectID := strings.TrimSpace(c.Query("project_id"))
	limit := parseSearchLimit(c.Query("limit"))

	slog.Debug("gateway.search.start",
		"request_id", reqID,
		"route", "GET /api/v1/search",
		"scope", scope,
		"query_length", len(query),
	)

	if query == "" {
		writeEnvelope(c, http.StatusOK, gin.H{"items": []SearchResultItem{}, "total": 0}, nil)
		logRequestFinished(c, "GET /api/v1/search", start)
		return
	}
	if h.scopes == nil {
		writeEnvelopeError(c, http.StatusServiceUnavailable, "SEARCH-UNAVAILABLE", "Search backend is unavailable.")
		return
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 3*time.Second)
	defer cancel()
	token := bearerToken(c)
	items := make([]SearchResultItem, 0)

	includeProjects := scope == "" || scope == "all" || scope == "projects"
	includeGroups := scope == "" || scope == "all"

	if includeProjects {
		projects, err := h.scopes.ListProjects(ctx, token, query)
		if err != nil {
			logUpstreamFailure("GET /api/v1/search", reqID, "auth-service", err)
			writeEnvelopeError(c, http.StatusServiceUnavailable, "SEARCH-UNAVAILABLE", "Search backend is unavailable.")
			return
		}
		for _, project := range projects {
			if projectID != "" && project.ID != projectID {
				continue
			}
			subtitle := project.Slug
			if subtitle == "" {
				subtitle = project.Description
			}
			items = append(items, SearchResultItem{
				ID:        project.ID,
				Type:      "project",
				Label:     project.Name,
				Subtitle:  subtitle,
				ProjectID: project.ID,
				Route:     "/project/" + project.ID + "/workspace",
			})
		}
	}

	if includeGroups {
		groups, err := h.scopes.ListGroups(ctx, token, query)
		if err != nil {
			logUpstreamFailure("GET /api/v1/search", reqID, "auth-service", err)
			writeEnvelopeError(c, http.StatusServiceUnavailable, "SEARCH-UNAVAILABLE", "Search backend is unavailable.")
			return
		}
		for _, group := range groups {
			items = append(items, SearchResultItem{
				ID:       group.ID,
				Type:     "group",
				Label:    group.Name,
				Subtitle: group.Slug,
				Route:    "/dashboard/groups/" + group.ID,
			})
		}
	}

	total := len(items)
	if len(items) > limit {
		items = items[:limit]
	}

	writeEnvelope(c, http.StatusOK, gin.H{"items": items, "total": total}, map[string]any{
		"scope": scopeOrDefault(scope),
		"limit": limit,
	})
	logRequestFinished(c, "GET /api/v1/search", start)
}

func scopeOrDefault(scope string) string {
	if scope == "" {
		return "all"
	}
	return scope
}

func parseSearchLimit(raw string) int {
	const defaultLimit = 20
	const maxLimit = 50
	if raw == "" {
		return defaultLimit
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n <= 0 {
		return defaultLimit
	}
	if n > maxLimit {
		return maxLimit
	}
	return n
}
