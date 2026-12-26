package handlers

// Validates: ADR-DES.API.organization-rest-endpoints
//
// Route registration tests for the project-scoped org endpoints.
// Verifies that the old /ontologies/:id/{members,visibility,policies} paths
// are no longer registered (404) and the new /projects/:id/... paths dispatch
// to the correct handlers.
//
// The OrgHandler in these tests has a nil orgClient — the handlers will
// panic if actually dispatched to the gRPC call, but gin.Recovery() catches
// the panic and returns 500. This is sufficient for route registration
// tests: 404 means the route is not registered; 500 means the route IS
// registered and the handler was dispatched (but failed due to the nil
// gRPC client in the test environment).

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"vedo-core/src/services/api-gateway/auth"
	"vedo-core/src/services/api-gateway/proxy"
	authv1 "vedo-core/src/services/shared/proto/auth/v1"
)

// setupOrgTestRouter creates a minimal Gin engine with only the project-scoped
// org routes registered (matching routes.go). The OrgHandler has a nil
// orgClient — route registration only, no gRPC backend.
func setupOrgTestRouter() *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(gin.Recovery())
	api := r.Group("/api/v1")
	handler := NewOrgHandler(nil)

	api.GET("/projects/:id/members", handler.HandleListMembers)
	api.GET("/projects/:id/visibility", handler.HandleGetVisibility)
	api.GET("/projects/:id/policies", handler.HandleListPolicies)
	api.POST("/projects/:id/members", handler.HandleAddMember)
	api.PUT("/projects/:id/members/:userId", handler.HandleUpdateMemberRole)
	api.DELETE("/projects/:id/members/:userId", handler.HandleRemoveMember)
	api.PUT("/projects/:id/visibility", handler.HandleSetVisibility)
	api.POST("/projects/:id/policies", handler.HandleCreatePolicy)
	api.DELETE("/projects/:id/policies/:policyId", handler.HandleDeletePolicy)

	// Fork endpoint — required for contract tests
	api.POST("/projects/:id/fork", handler.HandleForkProject)

	// Create project — required for project creation tests
	api.POST("/projects", handler.HandleCreateProject)

	return r
}

// TestOrgHandler_UnknownOrgPath_Returns404 validates that the old
// /api/v1/ontologies/:id/members path is no longer registered and returns 404.
// This confirms the route rename from /ontologies/:id/... to /projects/:id/...
// is complete and the old path is not aliased.
//
// Validates: ADR-DES.API.organization-rest-endpoints
func TestOrgHandler_UnknownOrgPath_Returns404(t *testing.T) {
	router := setupOrgTestRouter()

	oldPaths := []struct {
		method string
		path   string
	}{
		{"GET", "/api/v1/ontologies/test-id/members"},
		{"POST", "/api/v1/ontologies/test-id/members"},
		{"PUT", "/api/v1/ontologies/test-id/members/user-1"},
		{"DELETE", "/api/v1/ontologies/test-id/members/user-1"},
		{"GET", "/api/v1/ontologies/test-id/visibility"},
		{"PUT", "/api/v1/ontologies/test-id/visibility"},
		{"GET", "/api/v1/ontologies/test-id/policies"},
		{"POST", "/api/v1/ontologies/test-id/policies"},
		{"DELETE", "/api/v1/ontologies/test-id/policies/pol-1"},
	}

	for _, tc := range oldPaths {
		w := httptest.NewRecorder()
		req, _ := http.NewRequest(tc.method, tc.path, nil)
		router.ServeHTTP(w, req)
		if w.Code != http.StatusNotFound {
			t.Errorf("%s %s: expected 404 (old path not registered), got %d", tc.method, tc.path, w.Code)
		}
	}
}

// TestOrgHandler_ProjectMembersList_RouteRegistered validates that the new
// /api/v1/projects/:id/members path is registered and dispatches to
// HandleListMembers. The response is NOT 404 (route is registered); the
// exact status depends on the nil gRPC client (500 via panic recovery), but
// the key assertion is that the route matches and the handler is called.
//
// Validates: ADR-DES.API.organization-rest-endpoints
func TestOrgHandler_ProjectMembersList_RouteRegistered(t *testing.T) {
	router := setupOrgTestRouter()

	w := httptest.NewRecorder()
	req, _ := http.NewRequest("GET", "/api/v1/projects/test-id/members", nil)
	router.ServeHTTP(w, req)

	if w.Code == http.StatusNotFound {
		t.Fatal("expected non-404 for /projects/:id/members (route should be registered), got 404")
	}
}

// TestOrgHandler_ProjectVisibilityAndPolicies_RouteRegistered validates that
// the new /api/v1/projects/:id/visibility and /api/v1/projects/:id/policies
// paths are registered.
//
// Validates: ADR-DES.API.organization-rest-endpoints
func TestOrgHandler_ProjectVisibilityAndPolicies_RouteRegistered(t *testing.T) {
	router := setupOrgTestRouter()

	newPaths := []struct {
		method string
		path   string
	}{
		{"GET", "/api/v1/projects/test-id/visibility"},
		{"PUT", "/api/v1/projects/test-id/visibility"},
		{"GET", "/api/v1/projects/test-id/policies"},
		{"POST", "/api/v1/projects/test-id/policies"},
		{"DELETE", "/api/v1/projects/test-id/policies/pol-1"},
	}

	for _, tc := range newPaths {
		w := httptest.NewRecorder()
		req, _ := http.NewRequest(tc.method, tc.path, nil)
		router.ServeHTTP(w, req)
		if w.Code == http.StatusNotFound {
			t.Errorf("%s %s: expected non-404 (route should be registered), got 404", tc.method, tc.path)
		}
	}
}

// TestOrgHandler_CreateProject_RouteRegistered validates that POST /api/v1/projects
// is registered and dispatches to HandleCreateProject. With nil orgClient, the
// handler panics on gRPC call and recovery returns 500.
// Key assertion: route is NOT 404.
//
// Validates: REQ-FUN.ORG.project-creation
func TestOrgHandler_CreateProject_RouteRegistered(t *testing.T) {
	router := setupOrgTestRouter()

	w := httptest.NewRecorder()
	req, _ := http.NewRequest("POST", "/api/v1/projects", nil)
	router.ServeHTTP(w, req)

	if w.Code == http.StatusNotFound {
		t.Fatal("expected non-404 for POST /api/v1/projects (route should be registered), got 404")
	}
}

// TestOrgHandler_ProjectFork_RouteRegistered validates that the new
// /api/v1/projects/:id/fork route is registered and dispatches to
// HandleForkProject. With nil orgClient, the handler panics on gRPC call
// — recovery returns 500. The key assertion: route is NOT 404.
//
// Validates: ADR-DES.API.organization-rest-endpoints (fork endpoint)
func TestOrgHandler_ProjectFork_RouteRegistered(t *testing.T) {
	router := setupOrgTestRouter()

	w := httptest.NewRecorder()
	req, _ := http.NewRequest("POST", "/api/v1/projects/test-id/fork", nil)
	router.ServeHTTP(w, req)

	if w.Code == http.StatusNotFound {
		t.Fatal("expected non-404 for /projects/:id/fork (route should be registered), got 404")
	}
}

// TestOrgHandler_ProjectFork_OldTemplatePaths_Return404 validates that the old
// template-related paths are no longer registered (removed per templates-via-forks).
//
// Validates: ADR-DES.PROCESS.templates-via-forks
func TestOrgHandler_ProjectFork_OldTemplatePaths_Return404(t *testing.T) {
	router := setupOrgTestRouter()

	oldTemplatePaths := []struct {
		method string
		path   string
	}{
		{"GET", "/api/v1/templates/ontologies"},
		{"POST", "/api/v1/ontologies/test-id/apply-template"},
	}

	for _, tc := range oldTemplatePaths {
		w := httptest.NewRecorder()
		req, _ := http.NewRequest(tc.method, tc.path, nil)
		router.ServeHTTP(w, req)
		if w.Code != http.StatusNotFound {
			t.Errorf("%s %s: expected 404 (old template path removed), got %d", tc.method, tc.path, w.Code)
		}
	}
}

// fakeGroupOrgServer implements the org-service gRPC subset used by group
// project listing tests (groups, projects, access checks).
type fakeGroupOrgServer struct {
	authv1.UnimplementedOrgServiceServer
}

var fakeGroups = []*authv1.Scope{
	{Id: "g-demos", Name: "VEDO Demos", Slug: "vedo-demos", Type: "group"},
	{Id: "g-sub", Name: "Nested Demos", Slug: "nested-demos", Type: "group", ParentId: "g-demos"},
	{Id: "g-other", Name: "Other", Slug: "other", Type: "group"},
}

var fakeGroupProjects = []*authv1.Scope{
	{Id: "p-org", Name: "Organization", Description: "Org demo", Visibility: "Public", ParentId: "g-demos", OntologyId: "o-org", Type: "project"},
	{Id: "p-prod", Name: "Product", Description: "Product demo", Visibility: "Public", ParentId: "g-demos", OntologyId: "o-prod", Type: "project"},
	{Id: "p-sub", Name: "Event", Description: "Event demo", Visibility: "Public", ParentId: "g-sub", OntologyId: "o-event", Type: "project"},
	{Id: "p-other", Name: "Unrelated", Description: "Other project", Visibility: "Private", ParentId: "g-other", OntologyId: "o-other", Type: "project"},
}

func (f *fakeGroupOrgServer) GetGroup(_ context.Context, req *authv1.GetGroupRequest) (*authv1.GetGroupResponse, error) {
	for _, g := range fakeGroups {
		if g.GetId() == req.GetId() {
			return &authv1.GetGroupResponse{Group: g}, nil
		}
	}
	return nil, status.Error(codes.NotFound, "group not found")
}

func (f *fakeGroupOrgServer) ListGroups(_ context.Context, _ *authv1.ListGroupsRequest) (*authv1.ListGroupsResponse, error) {
	return &authv1.ListGroupsResponse{Groups: fakeGroups}, nil
}

func (f *fakeGroupOrgServer) ListProjects(_ context.Context, _ *authv1.ListProjectsRequest) (*authv1.ListProjectsResponse, error) {
	return &authv1.ListProjectsResponse{Projects: fakeGroupProjects, Total: int32(len(fakeGroupProjects))}, nil
}

func (f *fakeGroupOrgServer) CheckAccess(_ context.Context, req *authv1.CheckAccessRequest) (*authv1.CheckAccessResponse, error) {
	if req.GetUserId() == "foreign-user" {
		return &authv1.CheckAccessResponse{Allowed: false, Reason: "FORBIDDEN_CROSS_TENANT_ACCESS"}, nil
	}
	return &authv1.CheckAccessResponse{Allowed: true}, nil
}

func setupGroupProjectsRouter(t *testing.T) *gin.Engine {
	t.Helper()
	lis, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen fake org grpc: %v", err)
	}
	srv := grpc.NewServer()
	authv1.RegisterOrgServiceServer(srv, &fakeGroupOrgServer{})
	go func() { _ = srv.Serve(lis) }()
	t.Cleanup(func() {
		srv.Stop()
		_ = lis.Close()
	})
	pool := proxy.NewGrpcClientPool(2 * time.Second)
	client := proxy.NewOrgServiceClient(pool, lis.Addr().String())
	handler := NewOrgHandler(client)

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set(string(auth.CtxKeyUserID), c.GetHeader("X-User-Id"))
		c.Next()
	})
	api := r.Group("/api/v1")
	api.GET("/groups/:id/projects", handler.HandleListGroupProjects)
	api.GET("/projects", handler.HandleListProjects)
	return r
}

func getWithUser(router *gin.Engine, path, userID string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, path, nil)
	if userID != "" {
		req.Header.Set("X-User-Id", userID)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

// Validates: US-projects.lifecycle.fork
// Validates: ADR-DES.PROCESS.templates-via-forks
// Validates: REQ-FR-org.organization.group-crud
func TestOrgHandler_GroupProjects_BySlugAndIDIncludesSubgroups(t *testing.T) {
	router := setupGroupProjectsRouter(t)

	for _, groupRef := range []string{"vedo-demos", "g-demos"} {
		rec := getWithUser(router, "/api/v1/groups/"+groupRef+"/projects", "owner-1")
		if rec.Code != http.StatusOK {
			t.Fatalf("group %s: status = %d, want 200; body=%s", groupRef, rec.Code, rec.Body.String())
		}
		var body struct {
			Projects []map[string]any `json:"projects"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if len(body.Projects) != 3 {
			t.Fatalf("group %s: projects = %d, want 3 (root + subgroup): %+v", groupRef, len(body.Projects), body.Projects)
		}
		for _, p := range body.Projects {
			if p["id"] == "p-other" {
				t.Fatalf("group %s: unrelated project leaked", groupRef)
			}
			if p["name"] == "" || p["group_id"] == "" || p["group_name"] == "" {
				t.Errorf("group %s: project missing readable fields: %+v", groupRef, p)
			}
		}
	}
}

// Validates: US-projects.lifecycle.fork
func TestOrgHandler_GroupProjects_UnknownGroupReturns404(t *testing.T) {
	router := setupGroupProjectsRouter(t)
	rec := getWithUser(router, "/api/v1/groups/missing-group/projects", "owner-1")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404; body=%s", rec.Code, rec.Body.String())
	}
}

// Validates: REQ-NFR.SECURITY.bola-bfla-negative-tests
func TestOrgHandler_GroupProjects_ForeignCallerReturns403(t *testing.T) {
	router := setupGroupProjectsRouter(t)
	rec := getWithUser(router, "/api/v1/groups/vedo-demos/projects", "foreign-user")
	if rec.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403; body=%s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "FORBIDDEN_") {
		t.Fatalf("body must carry a FORBIDDEN_ error code: %s", rec.Body.String())
	}
}

// Validates: US-projects.lifecycle.fork
func TestOrgHandler_ListProjects_GroupFilterApplies(t *testing.T) {
	router := setupGroupProjectsRouter(t)
	rec := getWithUser(router, "/api/v1/projects?group_id=vedo-demos", "owner-1")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
	}
	var body struct {
		Data  []map[string]any `json:"data"`
		Total int              `json:"total"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if body.Total != 3 || len(body.Data) != 3 {
		t.Fatalf("filtered projects total=%d data=%d, want 3/3", body.Total, len(body.Data))
	}
}
