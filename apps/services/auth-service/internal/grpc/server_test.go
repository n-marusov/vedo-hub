package grpcserver

// Validates: ADR-DES.API.organization-rest-endpoints
// Validates: REQ-NFR-security.functional-suitability.organization-access-model
import (
	"context"
	"testing"

	authv1 "vedo-core/src/services/shared/proto/auth/v1"
	"vedo-core/src/services/auth-service/org"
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
	return NewOrgGrpcServer(svc), store
}

func TestHandleListMembers_ProfileFieldsPresent_ReturnsIdentityFields(t *testing.T) {
	srv, store := newTestServer(t)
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
	if len(resp.GetMembers()) != 1 {
		t.Fatalf("expected 1 member, got %d", len(resp.GetMembers()))
	}
	member := resp.GetMembers()[0]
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
	_ = store.UpsertMembership(org.OrgMembership{
		UserID: "user-bob",
		Scope:  testScopeID,
		Role:   "Viewer",
	})

	resp, err := srv.ListMembers(context.Background(), &authv1.ListMembersRequest{Scope: testScopeID})
	if err != nil {
		t.Fatalf("ListMembers returned error: %v", err)
	}
	if len(resp.GetMembers()) != 1 {
		t.Fatalf("expected 1 member, got %d", len(resp.GetMembers()))
	}
	member := resp.GetMembers()[0]
	if member.GetUserId() != "user-bob" {
		t.Errorf("expected user id user-bob, got %q", member.GetUserId())
	}
	if member.GetUsername() != "" || member.GetAvatarUrl() != "" || member.GetAddedAt() != "" {
		t.Errorf("expected empty profile fields, got username=%q avatar=%q added_at=%q",
			member.GetUsername(), member.GetAvatarUrl(), member.GetAddedAt())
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
