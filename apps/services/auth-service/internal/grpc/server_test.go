package grpcserver

// Validates: ADR-DES.API.organization-rest-endpoints
// Validates: REQ-NFR-security.functional-suitability.organization-access-model
import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"vedo-core/src/services/auth-service/org"
	authv1 "vedo-core/src/services/shared/proto/auth/v1"
)

const testScopeID = "11111111-1111-4111-8111-111111111111"

func newTestServer(t *testing.T) (*OrgGrpcServer, *org.MemStore) {
	t.Helper()
	store := org.NewMemStore()
	_ = store.UpsertScope(org.ScopeNode{
		ID:         testScopeID,
		Type:       org.ScopeProject,
		Visibility: org.VisibilityPrivate,
		Name:       "Test Project",
	})
	svc := org.NewOrgService(store)
	return NewOrgGrpcServerWithAuthenticator(svc, StaticAuthenticator{User: "system"}), store
}

func setupAuthorizedServer(t *testing.T, userID string) (*OrgGrpcServer, *org.MemStore) {
	t.Helper()
	store := org.NewMemStore()
	_ = store.UpsertScope(org.ScopeNode{
		ID:         testScopeID,
		Type:       org.ScopeProject,
		Visibility: org.VisibilityPrivate,
		Name:       "Test Project",
	})
	svc := org.NewOrgService(store)
	return NewOrgGrpcServerWithAuthenticator(svc, StaticAuthenticator{User: userID}), store
}

func TestHandleListMembers_ProfileFieldsPresent_ReturnsIdentityFields(t *testing.T) {
	srv, store := newTestServer(t)
	_ = store.UpsertMembership(org.OrgMembership{UserID: "system", Scope: testScopeID, Role: "Owner"})
	_ = store.UpsertMembership(org.OrgMembership{
		UserID:    "user-alice",
		Scope:     testScopeID,
		Role:      "Owner",
		Username:  "alice",
		AvatarURL: "https://example.test/avatar.png",
		AddedAt:   "2026-01-02T03:04:05Z",
	})

	resp, err := srv.ListMembers(context.Background(), &authv1.ListMembersRequest{Scope: testScopeID})
	if err != nil {
		t.Fatalf("ListMembers returned error: %v", err)
	}
	if len(resp.GetMembers()) != 2 {
		t.Fatalf("expected 2 members, got %d", len(resp.GetMembers()))
	}
	member := resp.GetMembers()[0]
	for _, m := range resp.GetMembers() {
		if m.GetUserId() == "user-alice" {
			member = m
		}
	}
	if member.GetUserId() != "user-alice" {
		t.Errorf("expected user id user-alice, got %q", member.GetUserId())
	}
	if member.GetUsername() != "alice" {
		t.Errorf("expected username alice, got %q", member.GetUsername())
	}
	if member.GetAvatarUrl() != "https://example.test/avatar.png" {
		t.Errorf("expected avatar url, got %q", member.GetAvatarUrl())
	}
	if member.GetAddedAt() != "2026-01-02T03:04:05Z" {
		t.Errorf("expected added_at, got %q", member.GetAddedAt())
	}
}

func TestHandleListMembers_ProfileFieldsAbsent_ReturnsUserIDOnly(t *testing.T) {
	srv, store := newTestServer(t)
	_ = store.UpsertMembership(org.OrgMembership{UserID: "system", Scope: testScopeID, Role: "Owner"})
	_ = store.UpsertMembership(org.OrgMembership{
		UserID: "user-bob",
		Scope:  testScopeID,
		Role:   "Viewer",
	})

	resp, err := srv.ListMembers(context.Background(), &authv1.ListMembersRequest{Scope: testScopeID})
	if err != nil {
		t.Fatalf("ListMembers returned error: %v", err)
	}
	if len(resp.GetMembers()) != 2 {
		t.Fatalf("expected 2 members, got %d", len(resp.GetMembers()))
	}
	member := resp.GetMembers()[0]
	for _, m := range resp.GetMembers() {
		if m.GetUserId() == "user-bob" {
			member = m
		}
	}
	if member.GetUserId() != "user-bob" {
		t.Errorf("expected user id user-bob, got %q", member.GetUserId())
	}
	if member.GetUsername() != "" || member.GetAvatarUrl() != "" || member.GetAddedAt() != "" {
		t.Errorf("expected empty profile fields, got username=%q avatar=%q added_at=%q",
			member.GetUsername(), member.GetAvatarUrl(), member.GetAddedAt())
	}
}

func TestHandleListMembers_UnauthenticatedRejected(t *testing.T) {
	srv := NewOrgGrpcServer(org.NewOrgService(org.NewMemStore()))
	_, err := srv.ListMembers(context.Background(), &authv1.ListMembersRequest{Scope: testScopeID})
	if err == nil {
		t.Fatal("expected unauthenticated ListMembers to be rejected")
	}
}

func TestHandleListMembers_ForeignUserDenied(t *testing.T) {
	srv, _ := setupAuthorizedServer(t, "intruder")
	_, err := srv.ListMembers(context.Background(), &authv1.ListMembersRequest{Scope: testScopeID})
	if err == nil {
		t.Fatal("expected foreign ListMembers to be denied")
	}
}

// Validates: US-api.sparql.execute
func TestListProjects_SearchByOntologyID_FindsProject(t *testing.T) {
	// given: a visible project paired with an ontology identifier
	store := org.NewMemStore()
	_ = store.UpsertScope(org.ScopeNode{ID: "p-visible", Type: org.ScopeProject, Visibility: org.VisibilityPublic, Name: "Organization"})
	if err := store.CreateOntology(org.Ontology{ProjectScope: "p-visible", OntologyID: "ont-search-123"}); err != nil {
		t.Fatalf("create ontology: %v", err)
	}
	svc := org.NewOrgService(store)
	srv := NewOrgGrpcServerWithAuthenticator(svc, StaticAuthenticator{User: "viewer"})

	// when: projects are searched by paired ontology id
	resp, err := srv.ListProjects(context.Background(), &authv1.ListProjectsRequest{Search: "ont-search-123"})

	// then: the owning project is returned with its ontology id
	if err != nil {
		t.Fatalf("ListProjects returned error: %v", err)
	}
	if len(resp.GetProjects()) != 1 || resp.GetProjects()[0].GetId() != "p-visible" {
		t.Fatalf("expected project by ontology id, got %+v", resp.GetProjects())
	}
	if resp.GetProjects()[0].GetOntologyId() != "ont-search-123" {
		t.Fatalf("ontology id = %q, want ont-search-123", resp.GetProjects()[0].GetOntologyId())
	}
}

func TestHandleListProjects_FiltersInaccessibleScopes(t *testing.T) {
	store := org.NewMemStore()
	_ = store.UpsertScope(org.ScopeNode{ID: "p-visible", Type: org.ScopeProject, Visibility: org.VisibilityPublic, Name: "Visible"})
	_ = store.UpsertScope(org.ScopeNode{ID: "p-private", Type: org.ScopeProject, Visibility: org.VisibilityPrivate, Name: "Private"})
	svc := org.NewOrgService(store)
	srv := NewOrgGrpcServerWithAuthenticator(svc, StaticAuthenticator{User: "viewer"})
	resp, err := srv.ListProjects(context.Background(), &authv1.ListProjectsRequest{})
	if err != nil {
		t.Fatalf("ListProjects returned error: %v", err)
	}
	if len(resp.GetProjects()) != 1 || resp.GetProjects()[0].GetId() != "p-visible" {
		t.Fatalf("expected only public project, got %+v", resp.GetProjects())
	}
}

func TestHandleUpdateMemberRole_OwnerRequest_ReturnsUpdatedRole(t *testing.T) {
	srv, store := newTestServer(t)
	_ = store.UpsertMembership(org.OrgMembership{UserID: "system", Scope: testScopeID, Role: "Owner"})
	_ = store.UpsertMembership(org.OrgMembership{UserID: "user-bob", Scope: testScopeID, Role: "Viewer"})

	resp, err := srv.UpdateMemberRole(context.Background(), &authv1.UpdateMemberRoleRequest{
		Scope:  testScopeID,
		UserId: "user-bob",
		Role:   "Editor",
	})
	if err != nil {
		t.Fatalf("UpdateMemberRole returned error: %v", err)
	}
	if resp.GetMember().GetRole() != "Editor" {
		t.Errorf("expected updated role Editor, got %q", resp.GetMember().GetRole())
	}
	if resp.GetMember().GetUserId() != "user-bob" {
		t.Errorf("expected user-bob, got %q", resp.GetMember().GetUserId())
	}
}

func TestListGroups_FiltersInaccessibleScopes(t *testing.T) {
	store := org.NewMemStore()
	_ = store.UpsertScope(org.ScopeNode{ID: "g-public", Type: org.ScopeGroup, Visibility: org.VisibilityPublic, Name: "Public Group"})
	_ = store.UpsertScope(org.ScopeNode{ID: "g-private", Type: org.ScopeGroup, Visibility: org.VisibilityPrivate, Name: "Private Group"})
	svc := org.NewOrgService(store)
	srv := NewOrgGrpcServerWithAuthenticator(svc, StaticAuthenticator{User: "viewer"})
	resp, err := srv.ListGroups(context.Background(), &authv1.ListGroupsRequest{})
	if err != nil {
		t.Fatalf("ListGroups returned error: %v", err)
	}
	if len(resp.GetGroups()) != 1 || resp.GetGroups()[0].GetId() != "g-public" {
		t.Fatalf("expected only public group, got %+v", resp.GetGroups())
	}
}

func TestCreateProjectAndGroup_RequireTenant(t *testing.T) {
	store := org.NewMemStore()
	srv := NewOrgGrpcServerWithAuthenticator(org.NewOrgService(store), StaticAuthenticator{User: "operator"})

	_, err := srv.CreateGroup(context.Background(), &authv1.CreateGroupRequest{Name: "No Tenant Group"})
	if status.Code(err) != codes.InvalidArgument {
		t.Fatalf("CreateGroup without tenant: got %v, want InvalidArgument", err)
	}
	_, err = srv.CreateProject(context.Background(), &authv1.CreateProjectRequest{Name: "No Tenant Project"})
	if status.Code(err) != codes.InvalidArgument {
		t.Fatalf("CreateProject without tenant: got %v, want InvalidArgument", err)
	}
}

func newForkCopyTestStack(t *testing.T, versioningStatus int) (*OrgGrpcServer, *org.MemStore, string, *string, *map[string]string) {
	t.Helper()
	const sourceID = "22222222-2222-4222-8222-222222222222"
	store := org.NewMemStore()
	_ = store.UpsertScope(org.ScopeNode{
		ID:         sourceID,
		Type:       org.ScopeProject,
		Visibility: org.VisibilityPrivate,
		Name:       "Source Project",
		TenantID:   "org-1",
	})
	_ = store.UpsertMembership(org.OrgMembership{UserID: "operator", Scope: sourceID, Role: "Owner"})
	_ = store.CreateOntology(org.Ontology{ProjectScope: sourceID, OntologyID: "src-ontology"})

	var gotPath string
	var gotBody map[string]string
	versioning := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		if err := json.NewDecoder(r.Body).Decode(&gotBody); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.WriteHeader(versioningStatus)
	}))
	t.Cleanup(versioning.Close)
	t.Setenv("VERSIONING_SERVICE_URL", versioning.URL)

	srv := NewOrgGrpcServerWithAuthenticator(org.NewOrgService(store), StaticAuthenticator{User: "operator"})
	return srv, store, sourceID, &gotPath, &gotBody
}

func TestForkProject_CopiesOntologyState(t *testing.T) {
	srv, store, sourceID, gotPath, gotBody := newForkCopyTestStack(t, http.StatusCreated)
	resp, err := srv.ForkProject(context.Background(), &authv1.ForkProjectRequest{
		SourceProjectId: sourceID,
		OrganizationId:  "org-1",
	})
	if err != nil {
		t.Fatalf("ForkProject returned error: %v", err)
	}
	if *gotPath != "/api/v1/versioning/ontologies/src-ontology/fork" {
		t.Fatalf("copy path = %q", *gotPath)
	}
	targetOntologyID := resp.GetProject().GetOntologyId()
	if targetOntologyID == "" || (*gotBody)["target_ontology_id"] != targetOntologyID {
		t.Fatalf("copy body = %v, target ontology = %q", *gotBody, targetOntologyID)
	}
	ont, err := store.GetOntologyByProjectScope(resp.GetProject().GetId())
	if err != nil || ont == nil || ont.OntologyID != targetOntologyID {
		t.Fatalf("forked ontology mapping = %+v, err = %v", ont, err)
	}
}

func TestForkProject_CleansUpWhenCopyFails(t *testing.T) {
	srv, store, sourceID, _, _ := newForkCopyTestStack(t, http.StatusInternalServerError)
	_, err := srv.ForkProject(context.Background(), &authv1.ForkProjectRequest{
		SourceProjectId: sourceID,
		OrganizationId:  "org-1",
	})
	if status.Code(err) != codes.Unavailable {
		t.Fatalf("ForkProject copy failure: got %v, want Unavailable", err)
	}
	scopes, listErr := store.ListAllScopes()
	if listErr != nil {
		t.Fatalf("ListAllScopes: %v", listErr)
	}
	if len(scopes) != 1 || scopes[0].ID != sourceID {
		t.Fatalf("failed fork left scopes behind: %+v", scopes)
	}
}

func TestHandleRemoveMember_OwnerRequest_RemovesMember(t *testing.T) {
	srv, store := newTestServer(t)
	_ = store.UpsertMembership(org.OrgMembership{UserID: "system", Scope: testScopeID, Role: "Owner"})
	_ = store.UpsertMembership(org.OrgMembership{UserID: "user-bob", Scope: testScopeID, Role: "Viewer"})

	_, err := srv.RemoveMember(context.Background(), &authv1.RemoveMemberRequest{
		Scope:  testScopeID,
		UserId: "user-bob",
	})
	if err != nil {
		t.Fatalf("RemoveMember returned error: %v", err)
	}
	members, err := store.GetMemberships(testScopeID)
	if err != nil {
		t.Fatalf("GetMemberships returned error: %v", err)
	}
	for _, member := range members {
		if member.UserID == "user-bob" {
			t.Fatalf("expected user-bob to be removed, but membership still exists")
		}
	}
}
