// Validates: US-projects.lifecycle.fork
// Validates: ADR-DES.PROCESS.templates-via-forks
// Validates: REQ-FR-ui.experience.gui-implementation
package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestDashboard_DemoProjectsAndWidgetIDs_PopulatedFromDemoGroup(t *testing.T) {
	// given: VEDO Demos group with nested subgroup projects plus an unrelated project
	scopes := &fakeScopeSource{
		groups: []GroupSummary{
			{ID: "g-demos", Name: "VEDO Demos", Slug: "vedo-demos"},
			{ID: "g-sub", Name: "Nested Demos", Slug: "nested-demos", ParentID: "g-demos"},
			{ID: "g-other", Name: "Other", Slug: "other"},
		},
		projects: []ProjectSummary{
			{ID: "p-org", Name: "Organization", Description: "Org demo", ParentID: "g-demos", OntologyID: "o-org"},
			{ID: "p-prod", Name: "Product", Description: "Product demo", ParentID: "g-demos", OntologyID: "o-prod"},
			{ID: "p-proc", Name: "Process", Description: "Process demo", ParentID: "g-demos", OntologyID: "o-proc"},
			{ID: "p-gloss", Name: "Glossary", Description: "Glossary demo", ParentID: "g-demos", OntologyID: "o-gloss"},
			{ID: "p-event", Name: "Event", Description: "Event demo", ParentID: "g-sub", OntologyID: "o-event"},
			{ID: "p-other", Name: "Unrelated", Description: "Not a demo", ParentID: "g-other", OntologyID: "o-other"},
		},
	}
	router := workspaceTestRouter(scopes, NewInboxStore(), "", "")

	// when: GET /api/v1/dashboard is requested
	req := httptest.NewRequest(http.MethodGet, "/api/v1/dashboard", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	// then: 200 with 5 typed demo projects (including subgroup) sorted by name
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
	}
	var env struct {
		Data struct {
			Widgets []struct {
				ID    string `json:"id"`
				Title string `json:"title"`
			} `json:"widgets"`
			DemoProjects []DashboardDemoProject `json:"demoProjects"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode envelope: %v", err)
	}
	if len(env.Data.DemoProjects) != 5 {
		t.Fatalf("demoProjects = %d, want 5: %+v", len(env.Data.DemoProjects), env.Data.DemoProjects)
	}
	wantNames := []string{"Event", "Glossary", "Organization", "Process", "Product"}
	for i, want := range wantNames {
		if env.Data.DemoProjects[i].Name != want {
			t.Errorf("demoProjects[%d].Name = %q, want %q", i, env.Data.DemoProjects[i].Name, want)
		}
		if env.Data.DemoProjects[i].ID == "" || env.Data.DemoProjects[i].Description == "" {
			t.Errorf("demoProjects[%d] missing id/description: %+v", i, env.Data.DemoProjects[i])
		}
	}
	ids := map[string]bool{}
	for _, w := range env.Data.Widgets {
		ids[w.ID] = true
	}
	for _, wantID := range []string{"review_requested", "mentions", "waiting_for_me", "projects"} {
		if !ids[wantID] {
			t.Errorf("widget id %q missing; got %+v", wantID, ids)
		}
	}
}

func TestDashboard_DemoProjects_EmptyWhenNoDemoGroup(t *testing.T) {
	// given: no VEDO Demos group
	scopes := &fakeScopeSource{
		groups:   []GroupSummary{{ID: "g-other", Name: "Other", Slug: "other"}},
		projects: []ProjectSummary{{ID: "p-1", Name: "Project", ParentID: "g-other"}},
	}
	router := workspaceTestRouter(scopes, NewInboxStore(), "", "")

	// when: dashboard is requested
	req := httptest.NewRequest(http.MethodGet, "/api/v1/dashboard", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	// then: demoProjects is an empty array, not null
	var env map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode: %v", err)
	}
	data, _ := env["data"].(map[string]any)
	rawDemos, ok := data["demoProjects"].([]any)
	if !ok {
		t.Fatalf("demoProjects must be an array, got %T", data["demoProjects"])
	}
	if len(rawDemos) != 0 {
		t.Fatalf("demoProjects = %+v, want empty", rawDemos)
	}
}

func TestFilterProjectsByGroup_IncludesNestedSubgroups(t *testing.T) {
	// given: a root group, child group, grandchild group, and unrelated group
	groups := []GroupSummary{
		{ID: "root"},
		{ID: "child", ParentID: "root"},
		{ID: "grandchild", ParentID: "child"},
		{ID: "other"},
	}
	projects := []ProjectSummary{
		{ID: "p-root", ParentID: "root"},
		{ID: "p-child", ParentID: "child"},
		{ID: "p-grand", ParentID: "grandchild"},
		{ID: "p-other", ParentID: "other"},
	}

	// when: filtering by the root group
	got := filterProjectsByGroup(projects, groups, "root")

	// then: all descendant projects are returned and unrelated ones excluded
	if len(got) != 3 {
		t.Fatalf("filtered = %+v, want 3 projects", got)
	}
	for _, p := range got {
		if p.ID == "p-other" {
			t.Fatal("unrelated project leaked into group filter")
		}
	}
}
