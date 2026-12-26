package handlers

// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-FR-ui.experience.notification-inbox
// Validates: REQ-FR-ui.experience.command-palette
// Validates: REQ-NFR-ui.usability.error-feedback

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

type fakeScopeSource struct {
	projects []ProjectSummary
	groups   []GroupSummary
	err      error
}

func (f *fakeScopeSource) ListProjects(_ context.Context, _, search string) ([]ProjectSummary, error) {
	if f.err != nil {
		return nil, f.err
	}
	out := make([]ProjectSummary, 0, len(f.projects))
	for _, p := range f.projects {
		if search == "" || containsFold(p.Name, search) || containsFold(p.Slug, search) {
			out = append(out, p)
		}
	}
	return out, nil
}

func (f *fakeScopeSource) ListGroups(_ context.Context, _, search string) ([]GroupSummary, error) {
	if f.err != nil {
		return nil, f.err
	}
	out := make([]GroupSummary, 0, len(f.groups))
	for _, g := range f.groups {
		if search == "" || containsFold(g.Name, search) || containsFold(g.Slug, search) {
			out = append(out, g)
		}
	}
	return out, nil
}

func containsFold(haystack, needle string) bool {
	if needle == "" {
		return true
	}
	return len(haystack) >= len(needle) && (haystack == needle ||
		len(haystack) > len(needle) && (indexFold(haystack, needle) >= 0))
}

func indexFold(haystack, needle string) int {
	hl := []rune(haystack)
	nl := []rune(needle)
	for i := 0; i+len(nl) <= len(hl); i++ {
		match := true
		for j := range nl {
			a, b := hl[i+j], nl[j]
			if 'A' <= a && a <= 'Z' {
				a += 'a' - 'A'
			}
			if 'A' <= b && b <= 'Z' {
				b += 'a' - 'A'
			}
			if a != b {
				match = false
				break
			}
		}
		if match {
			return i
		}
	}
	return -1
}

func testUserMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetHeader("X-Test-User")
		if userID == "" {
			userID = "user-1"
		}
		c.Set("auth_user_id", userID)
		c.Next()
	}
}

func workspaceTestRouter(
	scopes ScopeSource,
	inbox *InboxStore,
	versioningURL, commentingURL string,
) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(testUserMiddleware())
	api := r.Group("/api/v1")
	dashboard := NewDashboardHandler(scopes, inbox, versioningURL, commentingURL)
	inboxHandler := NewInboxHandler(inbox)
	search := NewSearchHandler(scopes)
	api.GET("/dashboard", dashboard.HandleGetDashboard)
	api.GET("/inbox", inboxHandler.HandleList)
	api.GET("/inbox/counters", inboxHandler.HandleCounters)
	api.PUT("/inbox/:id/read", inboxHandler.HandleMarkRead)
	api.PUT("/inbox/:id/done", inboxHandler.HandleMarkDone)
	api.GET("/search", search.HandleSearch)
	return r
}

func decodeEnvelope(t *testing.T, body []byte) apiEnvelope {
	t.Helper()
	var env apiEnvelope
	if err := json.Unmarshal(body, &env); err != nil {
		t.Fatalf("invalid envelope JSON: %v (body=%s)", err, string(body))
	}
	return env
}

func TestDashboard_WithProjectsAndActivity_ReturnsAggregateEnvelope(t *testing.T) {
	// given: a visible project, upstream commit/comment fixtures, and inbox items
	versioning := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"items": []map[string]any{{
				"id": "c1", "message": "Add Person", "author_name": "alice", "created_at": "2026-12-24T10:00:00Z",
			}},
		})
	}))
	t.Cleanup(versioning.Close)
	commenting := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/ontologies/o1/comment-feed" {
			t.Errorf("comment feed path = %q, want canonical ontology id o1", r.URL.Path)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"comments": []map[string]any{{
				"id": "m1", "body": "Looks good", "author_id": "bob", "created_at": "2026-12-24T11:00:00Z",
			}},
		})
	}))
	t.Cleanup(commenting.Close)

	inbox := NewInboxStore()
	inbox.Seed("user-1", []InboxItem{
		{ID: "i1", Kind: "review_requested", Title: "Review MR !1"},
		{ID: "i2", Kind: "mention", Title: "Mentioned in comment"},
	})
	scopes := &fakeScopeSource{projects: []ProjectSummary{
		{ID: "p1", Name: "Demo", Description: "Demo project", Visibility: "Public", Slug: "demo-project", OntologyID: "o1"},
	}}
	router := workspaceTestRouter(scopes, inbox, versioning.URL, commenting.URL)

	// when: GET /api/v1/dashboard is requested
	req := httptest.NewRequest(http.MethodGet, "/api/v1/dashboard", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: the full aggregate envelope is returned
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	env := decodeEnvelope(t, w.Body.Bytes())
	if !env.Success || env.Error != nil {
		t.Fatalf("envelope = %+v, want success", env)
	}
	data, ok := env.Data.(map[string]any)
	if !ok {
		t.Fatalf("data type = %T, want object", env.Data)
	}
	if widgets, _ := data["widgets"].([]any); len(widgets) != 4 {
		t.Errorf("widgets = %v, want 4 entries", data["widgets"])
	}
	if recent, _ := data["recentOntologies"].([]any); len(recent) != 1 {
		t.Errorf("recentOntologies = %v, want 1", data["recentOntologies"])
	}
	if activity, _ := data["activityFeed"].([]any); len(activity) != 2 {
		t.Errorf("activityFeed = %v, want 2", data["activityFeed"])
	}
	if partial, _ := env.Metadata["partial"].(bool); partial {
		t.Errorf("metadata.partial = true, want false")
	}
}

func TestDashboard_WhenProjectsUnavailable_ReturnsPartialWithErrorMarker(t *testing.T) {
	// given: project source fails; upstreams are unreachable
	inbox := NewInboxStore()
	scopes := &fakeScopeSource{err: errors.New("connection refused")}
	router := workspaceTestRouter(scopes, inbox, "http://127.0.0.1:1", "http://127.0.0.1:1")

	// when: GET /api/v1/dashboard is requested
	req := httptest.NewRequest(http.MethodGet, "/api/v1/dashboard", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: partial 200 with metadata error markers and a failing project widget
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 partial response", w.Code)
	}
	env := decodeEnvelope(t, w.Body.Bytes())
	if partial, _ := env.Metadata["partial"].(bool); !partial {
		t.Errorf("metadata.partial = false, want true")
	}
	errs, _ := env.Metadata["errors"].(map[string]any)
	if errs["projects"] == nil {
		t.Errorf("metadata.errors.projects missing: %v", env.Metadata["errors"])
	}
	data := env.Data.(map[string]any)
	widgets, _ := data["widgets"].([]any)
	var projectWidget map[string]any
	for _, w := range widgets {
		m := w.(map[string]any)
		if m["icon"] == "folder" {
			projectWidget = m
		}
	}
	if projectWidget == nil || projectWidget["error"] == nil {
		t.Errorf("project widget missing error marker: %v", widgets)
	}
}

func TestInbox_FilterCountersAndMarkRead_RespectUserScope(t *testing.T) {
	// given: items owned by user-1 and user-2
	inbox := NewInboxStore()
	inbox.Seed("user-1", []InboxItem{
		{ID: "i1", Kind: "review_requested", Title: "Review MR", CreatedAt: "2026-12-24T10:00:00Z"},
		{ID: "i2", Kind: "mention", Title: "Mention", CreatedAt: "2026-12-24T11:00:00Z"},
	})
	inbox.Seed("user-2", []InboxItem{
		{ID: "i3", Kind: "mention", Title: "Other user mention", CreatedAt: "2026-12-24T12:00:00Z"},
	})
	router := workspaceTestRouter(&fakeScopeSource{}, inbox, "", "")

	// when: user-1 lists mentions
	req := httptest.NewRequest(http.MethodGet, "/api/v1/inbox?filter=mentions", nil)
	req.Header.Set("X-Test-User", "user-1")
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: only user-1's mention is returned
	if w.Code != http.StatusOK {
		t.Fatalf("list status = %d, want 200", w.Code)
	}
	var listEnv struct {
		Data struct {
			Items []InboxItem `json:"items"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &listEnv); err != nil {
		t.Fatalf("decode list: %v", err)
	}
	if len(listEnv.Data.Items) != 1 || listEnv.Data.Items[0].ID != "i2" {
		t.Fatalf("items = %+v, want only i2", listEnv.Data.Items)
	}

	// when: user-2 tries to mark user-1's item read
	req = httptest.NewRequest(http.MethodPut, "/api/v1/inbox/i1/read", nil)
	req.Header.Set("X-Test-User", "user-2")
	w = httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: cross-user access is denied as not found
	if w.Code != http.StatusNotFound {
		t.Fatalf("cross-user mark-read status = %d, want 404", w.Code)
	}

	// when: user-1 marks i1 read and checks counters
	req = httptest.NewRequest(http.MethodPut, "/api/v1/inbox/i1/read", nil)
	req.Header.Set("X-Test-User", "user-1")
	w = httptest.NewRecorder()
	router.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("mark-read status = %d, want 200", w.Code)
	}
	req = httptest.NewRequest(http.MethodGet, "/api/v1/inbox/counters", nil)
	req.Header.Set("X-Test-User", "user-1")
	w = httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: the unread counter reflects the update
	var countersEnv struct {
		Data InboxCounters `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &countersEnv); err != nil {
		t.Fatalf("decode counters: %v", err)
	}
	if countersEnv.Data.ReviewRequested != 1 || countersEnv.Data.Unread != 1 {
		t.Errorf("counters = %+v, want reviewRequested=1 unread=1", countersEnv.Data)
	}
}

func TestSearch_ScopedToVisibleProjectsAndGroups(t *testing.T) {
	// given: one matching project and one matching group visible to the caller
	scopes := &fakeScopeSource{
		projects: []ProjectSummary{{ID: "p1", Name: "Demo Project", Slug: "demo-project"}},
		groups:   []GroupSummary{{ID: "g1", Name: "Demo Group", Slug: "demo-group"}},
	}
	router := workspaceTestRouter(scopes, NewInboxStore(), "", "")

	// when: searching all scopes for "demo"
	req := httptest.NewRequest(http.MethodGet, "/api/v1/search?q=demo&scope=all", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: both visible scopes are returned
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	var env struct {
		Data struct {
			Items []SearchResultItem `json:"items"`
			Total int                `json:"total"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode search: %v", err)
	}
	if len(env.Data.Items) != 2 || env.Data.Total != 2 {
		t.Fatalf("items = %+v total=%d, want 2", env.Data.Items, env.Data.Total)
	}

	// when: scope is restricted to projects
	req = httptest.NewRequest(http.MethodGet, "/api/v1/search?q=demo&scope=projects", nil)
	w = httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: only the project result remains
	if err := json.Unmarshal(w.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode scoped search: %v", err)
	}
	if len(env.Data.Items) != 1 || env.Data.Items[0].Type != "project" {
		t.Fatalf("scoped items = %+v, want only project", env.Data.Items)
	}
}

func TestSearch_WhenSourceFails_Returns503Envelope(t *testing.T) {
	// given: the org source fails
	router := workspaceTestRouter(&fakeScopeSource{err: errors.New("connection refused")}, NewInboxStore(), "", "")

	// when: searching
	req := httptest.NewRequest(http.MethodGet, "/api/v1/search?q=demo", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: an explicit 503 envelope error is returned
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", w.Code)
	}
	env := decodeEnvelope(t, w.Body.Bytes())
	if env.Success || env.Error == nil || env.Error.Code != "SEARCH-UNAVAILABLE" {
		t.Errorf("envelope = %+v, want SEARCH-UNAVAILABLE", env)
	}
}
