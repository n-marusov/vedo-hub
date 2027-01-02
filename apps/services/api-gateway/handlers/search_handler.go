// @ctx: Authenticated global search handler scoped to caller-visible org scopes.
package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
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
	Author    string `json:"author,omitempty"`
	Branch    string `json:"branch,omitempty"`
}

// SearchHandler serves GET /api/v1/search.
type SearchHandler struct {
	scopes            ScopeSource
	ontologyBaseURL   string
	versioningBaseURL string
	commentingBaseURL string
	httpClient        *http.Client
}

// NewSearchHandler creates an authenticated search handler.
func NewSearchHandler(scopes ScopeSource) *SearchHandler {
	return &SearchHandler{
		scopes:     scopes,
		httpClient: &http.Client{Timeout: 3 * time.Second},
	}
}

// NewSearchHandlerWithSources creates a search handler backed by the three
// service sources used for scoped entity/MR/commit/comment search.
func NewSearchHandlerWithSources(scopes ScopeSource, ontologyURL, versioningURL, commentingURL string) *SearchHandler {
	h := NewSearchHandler(scopes)
	h.ontologyBaseURL = strings.TrimRight(ontologyURL, "/")
	h.versioningBaseURL = strings.TrimRight(versioningURL, "/")
	h.commentingBaseURL = strings.TrimRight(commentingURL, "/")
	return h
}

type searchRequest struct {
	query     string
	scope     string
	projectID string
	limit     int
	token     string
	traceID   string
	userID    string
	isOpen    bool
	author    string
	branch    string
}

func searchContainsFold(haystack, needle string) bool {
	return strings.Contains(strings.ToLower(haystack), strings.ToLower(needle))
}

func (h *SearchHandler) fetchJSON(ctx context.Context, rawURL string, req searchRequest, out any) error {
	if rawURL == "" {
		return fmt.Errorf("search source URL is not configured")
	}
	callCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	httpReq, err := http.NewRequestWithContext(callCtx, http.MethodGet, rawURL, nil)
	if err != nil {
		return err
	}
	if req.token != "" {
		httpReq.Header.Set("Authorization", "Bearer "+req.token)
	}
	if req.userID != "" {
		httpReq.Header.Set("X-User-Id", req.userID)
	}
	if req.traceID != "" {
		httpReq.Header.Set("X-Trace-Id", req.traceID)
	}
	resp, err := h.httpClient.Do(httpReq)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("upstream returned %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return err
	}
	return json.Unmarshal(body, out)
}

func appendQuery(path string, values url.Values) string {
	if encoded := values.Encode(); encoded != "" {
		return path + "?" + encoded
	}
	return path
}

func (h *SearchHandler) appendEntityResults(ctx context.Context, req searchRequest, project ProjectSummary, entityScope string) ([]SearchResultItem, error) {
	ontologyID := project.OntologyID
	if ontologyID == "" {
		ontologyID = project.ID
	}
	kinds := []string{"classes", "properties", "individuals"}
	if entityScope != "" && entityScope != "entities" && entityScope != "all" {
		kinds = []string{entityScope}
	}
	types := map[string]string{"classes": "class", "properties": "property", "individuals": "individual"}
	items := make([]SearchResultItem, 0)
	var errs []error
	for _, kind := range kinds {
		path := appendQuery(
			fmt.Sprintf("%s/api/v1/ontologies/%s/%s", h.ontologyBaseURL, url.PathEscape(ontologyID), kind),
			url.Values{"q": {req.query}, "per_page": {"20"}},
		)
		var payload struct {
			Items []map[string]any `json:"items"`
		}
		if err := h.fetchJSON(ctx, path, req, &payload); err != nil {
			slog.Warn("gateway.search.upstream_failed", "source", "ontology-service", "kind", kind, "project_id", project.ID, "error", err)
			errs = append(errs, fmt.Errorf("ontology-service/%s: %w", kind, err))
			continue
		}
		for _, item := range payload.Items {
			id, _ := item["id"].(string)
			label, _ := item["label"].(string)
			subtitle, _ := item["comment"].(string)
			if id == "" {
				continue
			}
			items = append(items, SearchResultItem{
				ID: id, Type: types[kind], Label: label, Subtitle: subtitle, ProjectID: project.ID,
				Route: fmt.Sprintf("/project/%s/workspace", project.ID),
			})
		}
	}
	return items, errors.Join(errs...)
}

func (h *SearchHandler) appendMergeRequestResults(ctx context.Context, req searchRequest, project ProjectSummary) ([]SearchResultItem, error) {
	values := url.Values{"search": {req.query}, "per_page": {"20"}}
	if req.isOpen {
		values.Set("state", "open")
	}
	path := appendQuery(fmt.Sprintf("%s/api/v1/projects/%s/merge_requests", h.versioningBaseURL, url.PathEscape(project.ID)), values)
	var payload struct {
		Items []map[string]any `json:"items"`
	}
	if err := h.fetchJSON(ctx, path, req, &payload); err != nil {
		slog.Warn("gateway.search.upstream_failed", "source", "versioning-service", "kind", "merge_requests", "project_id", project.ID, "error", err)
		return nil, fmt.Errorf("versioning-service/merge_requests: %w", err)
	}
	items := make([]SearchResultItem, 0)
	for _, item := range payload.Items {
		title, _ := item["title"].(string)
		state, _ := item["state"].(string)
		author, _ := item["author_name"].(string)
		if req.isOpen && state != "" && state != "open" && state != "opened" {
			continue
		}
		if req.author != "" && author != "" && !searchContainsFold(author, req.author) {
			continue
		}
		iid := fmt.Sprintf("%v", item["iid"])
		items = append(items, SearchResultItem{
			ID: iid, Type: "merge_request", Label: title, Subtitle: fmt.Sprintf("!%s %s", iid, state),
			ProjectID: project.ID, Route: fmt.Sprintf("/project/%s/merge_requests/%s", project.ID, iid),
			State: state, Author: author,
		})
	}
	return items, nil
}

func (h *SearchHandler) appendCommitResults(ctx context.Context, req searchRequest, project ProjectSummary) ([]SearchResultItem, error) {
	values := url.Values{"search": {req.query}, "per_page": {"20"}}
	if req.author != "" {
		values.Set("author", req.author)
	}
	if req.branch != "" {
		values.Set("branch", req.branch)
	}
	path := appendQuery(fmt.Sprintf("%s/api/v1/projects/%s/repository/commits", h.versioningBaseURL, url.PathEscape(project.ID)), values)
	var payload struct {
		Items []map[string]any `json:"items"`
	}
	if err := h.fetchJSON(ctx, path, req, &payload); err != nil {
		slog.Warn("gateway.search.upstream_failed", "source", "versioning-service", "kind", "commits", "project_id", project.ID, "error", err)
		return nil, fmt.Errorf("versioning-service/commits: %w", err)
	}
	items := make([]SearchResultItem, 0)
	for _, item := range payload.Items {
		message, _ := item["message"].(string)
		author, _ := item["author_name"].(string)
		id := fmt.Sprintf("%v", item["id"])
		items = append(items, SearchResultItem{
			ID: id, Type: "commit", Label: message, Subtitle: author, ProjectID: project.ID,
			Route: fmt.Sprintf("/project/%s/versioning/commits", project.ID), Author: author,
		})
	}
	return items, nil
}

func (h *SearchHandler) appendCommentResults(ctx context.Context, req searchRequest, project ProjectSummary) ([]SearchResultItem, error) {
	ontologyID := project.OntologyID
	if ontologyID == "" {
		ontologyID = project.ID
	}
	path := appendQuery(
		fmt.Sprintf("%s/api/v1/ontologies/%s/comment-feed", h.commentingBaseURL, url.PathEscape(ontologyID)),
		url.Values{"q": {req.query}, "limit": {"20"}},
	)
	var payload struct {
		Comments []map[string]any `json:"comments"`
	}
	if err := h.fetchJSON(ctx, path, req, &payload); err != nil {
		slog.Warn("gateway.search.upstream_failed", "source", "commenting-service", "kind", "comments", "project_id", project.ID, "error", err)
		return nil, fmt.Errorf("commenting-service/comments: %w", err)
	}
	items := make([]SearchResultItem, 0)
	for _, item := range payload.Comments {
		body, _ := item["body"].(string)
		author, _ := item["author_id"].(string)
		id := fmt.Sprintf("%v", item["id"])
		routeValues := url.Values{}
		if project.ID != "" {
			routeValues.Set("projectId", project.ID)
		}
		if ontologyID != "" {
			routeValues.Set("ontologyId", ontologyID)
		}
		if entityID, _ := item["entity_id"].(string); entityID != "" {
			routeValues.Set("entityId", entityID)
		}
		items = append(items, SearchResultItem{
			ID: id, Type: "comment", Label: body, Subtitle: author, ProjectID: project.ID,
			Route: appendQuery("/comments", routeValues), Author: author,
		})
	}
	return items, nil
}

// HandleSearch serves GET /api/v1/search?q=&scope=&project_id=&limit=.
func (h *SearchHandler) HandleSearch(c *gin.Context) {
	start := time.Now()
	reqID := requestID(c)
	req := searchRequest{
		query:     strings.TrimSpace(c.Query("q")),
		scope:     strings.TrimSpace(c.Query("scope")),
		projectID: strings.TrimSpace(c.Query("project_id")),
		limit:     parseSearchLimit(c.Query("limit")),
		token:     bearerToken(c),
		traceID:   requestID(c),
		userID:    requestUserID(c),
		isOpen:    strings.EqualFold(c.Query("is_open"), "true"),
		author:    strings.TrimSpace(c.Query("author")),
		branch:    strings.TrimSpace(c.Query("branch")),
	}
	if req.scope == "" {
		req.scope = "all"
	}

	slog.Debug("gateway.search.start",
		"request_id", reqID,
		"route", "GET /api/v1/search",
		"scope", req.scope,
		"query_length", len(req.query),
	)

	if req.query == "" {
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
	items := make([]SearchResultItem, 0)

	includeProjects := req.scope == "all" || req.scope == "projects"
	includeGroups := req.scope == "all"
	includeEntities := req.scope == "all" || req.scope == "entities" || req.scope == "classes" || req.scope == "properties" || req.scope == "individuals"
	includeMR := req.scope == "all" || req.scope == "merge_requests"
	includeCommits := req.scope == "all" || req.scope == "commits"
	includeComments := req.scope == "all" || req.scope == "comments"
	needProjects := includeProjects || includeEntities || includeMR || includeCommits || includeComments

	projects := make([]ProjectSummary, 0)
	if needProjects {
		projectSearch := ""
		if req.scope == "projects" {
			projectSearch = req.query
		}
		listed, err := h.scopes.ListProjects(ctx, req.token, projectSearch)
		if err != nil {
			logUpstreamFailure("GET /api/v1/search", reqID, "auth-service", err)
			writeEnvelopeError(c, http.StatusServiceUnavailable, "SEARCH-UNAVAILABLE", "Search backend is unavailable.")
			return
		}
		for _, project := range listed {
			if req.projectID != "" && project.ID != req.projectID {
				continue
			}
			projects = append(projects, project)
		}
	}

	if includeProjects {
		for _, project := range projects {
			if req.scope != "projects" && !searchContainsFold(project.Name, req.query) && !searchContainsFold(project.Slug, req.query) && !searchContainsFold(project.Description, req.query) {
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
		groups, err := h.scopes.ListGroups(ctx, req.token, req.query)
		if err != nil {
			logUpstreamFailure("GET /api/v1/search", reqID, "auth-service", err)
			writeEnvelopeError(c, http.StatusServiceUnavailable, "SEARCH-UNAVAILABLE", "Search backend is unavailable.")
			return
		}
		for _, group := range groups {
			items = append(items, SearchResultItem{
				ID: group.ID, Type: "group", Label: group.Name, Subtitle: group.Slug,
				Route: "/dashboard/groups/" + group.ID,
			})
		}
	}

	// Bound fan-out work across projects/services and run independent source
	// calls concurrently so the shared 3s context is not consumed serially.
	const maxFanoutProjects = 8
	type searchTask func() ([]SearchResultItem, error)
	tasks := make([]searchTask, 0)
	for index, project := range projects {
		if index >= maxFanoutProjects {
			break
		}
		p := project
		if includeEntities {
			tasks = append(tasks, func() ([]SearchResultItem, error) {
				return h.appendEntityResults(ctx, req, p, req.scope)
			})
		}
		if includeMR {
			tasks = append(tasks, func() ([]SearchResultItem, error) {
				return h.appendMergeRequestResults(ctx, req, p)
			})
		}
		if includeCommits {
			tasks = append(tasks, func() ([]SearchResultItem, error) {
				return h.appendCommitResults(ctx, req, p)
			})
		}
		if includeComments {
			tasks = append(tasks, func() ([]SearchResultItem, error) {
				return h.appendCommentResults(ctx, req, p)
			})
		}
	}
	found := make([][]SearchResultItem, len(tasks))
	taskErrors := make([]string, len(tasks))
	var wg sync.WaitGroup
	for index, task := range tasks {
		wg.Add(1)
		go func(idx int, t searchTask) {
			defer wg.Done()
			result, err := t()
			found[idx] = result
			if err != nil {
				taskErrors[idx] = err.Error()
			}
		}(index, task)
	}
	wg.Wait()
	partialErrors := make([]string, 0)
	for index := range tasks {
		items = append(items, found[index]...)
		if taskErrors[index] != "" {
			partialErrors = append(partialErrors, taskErrors[index])
		}
	}

	// Scope=specific entity types: keep only the requested remote result kind.
	if req.scope == "classes" || req.scope == "properties" || req.scope == "individuals" {
		wantType := map[string]string{"classes": "class", "properties": "property", "individuals": "individual"}[req.scope]
		filtered := items[:0]
		for _, item := range items {
			if item.Type == wantType {
				filtered = append(filtered, item)
			}
		}
		items = filtered
	}

	total := len(items)
	if len(items) > req.limit {
		items = items[:req.limit]
	}

	meta := map[string]any{
		"scope": req.scope,
		"limit": req.limit,
	}
	if len(partialErrors) > 0 {
		meta["partial"] = true
		meta["errors"] = partialErrors
	}
	writeEnvelope(c, http.StatusOK, gin.H{"items": items, "total": total}, meta)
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
