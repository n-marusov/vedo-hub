// Package grpcserver provides the gRPC server implementation for auth-service.
//
// AuthGrpcServer implements authv1.AuthServiceServer (legacy auth RPCs).
// OrgGrpcServer implements authv1.OrgServiceServer (org management RPCs).
package grpcserver

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"vedo-core/src/services/auth-service/capability"
	"vedo-core/src/services/auth-service/org"
	authv1 "vedo-core/src/services/shared/proto/auth/v1"
)

// ============================================================================
// Auth Service Server (legacy)
// ============================================================================

// AuthGrpcServer implements the authv1.AuthServiceServer gRPC interface.
type AuthGrpcServer struct {
	authv1.UnimplementedAuthServiceServer
	caps *capability.Store
}

// NewAuthGrpcServer creates an AuthGrpcServer with a capability store.
func NewAuthGrpcServer(store *capability.Store) *AuthGrpcServer {
	return &AuthGrpcServer{caps: store}
}

func (s *AuthGrpcServer) TokenIntrospect(ctx context.Context, req *authv1.TokenIntrospectRequest) (*authv1.TokenIntrospectResponse, error) {
	return nil, status.Errorf(codes.Unimplemented, "method TokenIntrospect not implemented")
}

func (s *AuthGrpcServer) CheckPermission(ctx context.Context, req *authv1.CheckPermissionRequest) (*authv1.CheckPermissionResponse, error) {
	return nil, status.Errorf(codes.Unimplemented, "method CheckPermission not implemented")
}

func (s *AuthGrpcServer) GetUserRoles(ctx context.Context, req *authv1.GetUserRolesRequest) (*authv1.GetUserRolesResponse, error) {
	return nil, status.Errorf(codes.Unimplemented, "method GetUserRoles not implemented")
}

func (s *AuthGrpcServer) ListPermissions(ctx context.Context, req *authv1.ListPermissionsRequest) (*authv1.ListPermissionsResponse, error) {
	return nil, status.Errorf(codes.Unimplemented, "method ListPermissions not implemented")
}

// ============================================================================
// Org Service Server
// ============================================================================

// OrgGrpcServer implements the authv1.OrgServiceServer gRPC interface.
type OrgGrpcServer struct {
	authv1.UnimplementedOrgServiceServer
	svc           *org.OrgService
	auth          Authenticator
	versioningURL string
	httpClient    *http.Client
}

// NewOrgGrpcServer creates a fail-closed OrgGrpcServer for callers that have
// not configured an authenticator (unit/compile-time checks).
func NewOrgGrpcServer(svc *org.OrgService) *OrgGrpcServer {
	return NewOrgGrpcServerWithAuthenticator(svc, DenyAllAuthenticator{})
}

// NewOrgGrpcServerWithAuthenticator creates an OrgGrpcServer using the given
// verified-token authenticator.
func NewOrgGrpcServerWithAuthenticator(svc *org.OrgService, auth Authenticator) *OrgGrpcServer {
	if auth == nil {
		auth = DenyAllAuthenticator{}
	}
	versioningURL := strings.TrimRight(strings.TrimSpace(os.Getenv("VERSIONING_SERVICE_URL")), "/")
	if versioningURL == "" {
		versioningURL = "http://versioning-service:8083"
	}
	return &OrgGrpcServer{
		svc:           svc,
		auth:          auth,
		versioningURL: versioningURL,
		httpClient:    &http.Client{Timeout: 15 * time.Second},
	}
}

func (s *OrgGrpcServer) copyOntologyState(ctx context.Context, sourceOntologyID, targetOntologyID string) error {
	payload, err := json.Marshal(map[string]string{"target_ontology_id": targetOntologyID})
	if err != nil {
		return err
	}
	endpoint := s.versioningURL + "/api/v1/versioning/ontologies/" + url.PathEscape(sourceOntologyID) + "/fork"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.httpClient.Do(req)
	if err != nil {
		slog.Error("[FIX] fork ontology copy request failed", "source_ontology_id", sourceOntologyID, "target_ontology_id", targetOntologyID, "error", err)
		return err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		slog.Error("[FIX] fork ontology copy rejected", "status", resp.StatusCode, "body", string(body))
		return status.Errorf(codes.Unavailable, "versioning fork returned %s", resp.Status)
	}
	slog.Info("[FIX] fork ontology copy completed", "source_ontology_id", sourceOntologyID, "target_ontology_id", targetOntologyID, "status", resp.StatusCode)
	return nil
}

func (s *OrgGrpcServer) requester(ctx context.Context) (string, error) {
	if s.auth == nil {
		return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-MISSING: JWT verifier is not configured")
	}
	return s.auth.UserID(ctx)
}

// resolveTenant enforces a non-empty tenant on created scopes. Request values
// win; otherwise derive from the caller's memberships or the source scope.
func (s *OrgGrpcServer) resolveTenant(requesterID, requested, fallback string) (string, error) {
	if tenant := strings.TrimSpace(requested); tenant != "" {
		return tenant, nil
	}
	if tenant := strings.TrimSpace(fallback); tenant != "" {
		return tenant, nil
	}
	if memberships, err := s.svc.Store().GetUserMemberships(requesterID); err == nil {
		for _, m := range memberships {
			if scope, _ := s.svc.Store().GetScope(m.Scope); scope != nil && strings.TrimSpace(scope.TenantID) != "" {
				return scope.TenantID, nil
			}
		}
	}
	return "", status.Error(codes.InvalidArgument, "ORGANIZATION_ID_REQUIRED: organization_id is required")
}

// ============================================================================
// Group RPCs
// ============================================================================

func (s *OrgGrpcServer) CreateGroup(ctx context.Context, req *authv1.CreateGroupRequest) (*authv1.CreateGroupResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	tenantID, err := s.resolveTenant(requesterID, req.OrganizationId, "")
	if err != nil {
		return nil, err
	}

	groupID := newUUID()
	visibility := normalizeVisibility(req.GetVisibility())
	scopeNode := org.ScopeNode{
		ID:          groupID,
		Type:        org.ScopeGroup,
		TenantID:    tenantID,
		Name:        req.Name,
		Slug:        req.Slug,
		Description: req.Description,
		Visibility:  org.Visibility(visibility),
	}
	if req.ParentId != "" {
		scopeNode.ParentID = req.ParentId
	}

	slog.Debug("grpc.org.create_group", "name", req.GetName(), "visibility", scopeNode.Visibility)

	if err := s.svc.CreateScope(requesterID, scopeNode); err != nil {
		return nil, mapOrgError(err)
	}

	// GitLab-aligned behavior: the creator becomes Owner of the new group.
	if err := s.svc.Store().UpsertMembership(org.OrgMembership{
		UserID: requesterID,
		Scope:  scopeNode.ID,
		Role:   "Owner",
	}); err != nil {
		slog.Error("group.create.owner_membership_failed", "group_id", scopeNode.ID, "user_id", requesterID, "err", err)
	}

	scope, _ := s.svc.Store().GetScope(scopeNode.ID)
	log.Printf(`{"event":"grpc.request","method":"CreateGroup","scope":"%s","user":"%s"}`, scopeNode.ID, requesterID)
	return &authv1.CreateGroupResponse{
		Group: s.scopeToProto(scope, nil),
	}, nil
}

// normalizeVisibility converts a visibility string to canonical PascalCase.
// Accepts "private", "internal", "public" (lowercase or any case) and
// returns "Private", "Internal", "Public". Unknown values are returned unchanged.
func normalizeVisibility(v string) string {
	if v == "" {
		return string(org.VisibilityPrivate)
	}
	switch strings.ToLower(v) {
	case "private":
		return string(org.VisibilityPrivate)
	case "internal":
		return string(org.VisibilityInternal)
	case "public":
		return string(org.VisibilityPublic)
	default:
		return v
	}
}

func (s *OrgGrpcServer) GetGroup(ctx context.Context, req *authv1.GetGroupRequest) (*authv1.GetGroupResponse, error) {
	if _, err := s.requester(ctx); err != nil {
		return nil, err
	}
	scope, err := s.svc.Store().GetScope(req.Id)
	if err != nil {
		return nil, mapOrgError(err)
	}
	if scope == nil {
		return nil, status.Errorf(codes.NotFound, "SCOPE_NOT_FOUND: group %s does not exist", req.Id)
	}
	return &authv1.GetGroupResponse{Group: s.scopeToProto(scope, nil)}, nil
}

func (s *OrgGrpcServer) ListGroups(ctx context.Context, req *authv1.ListGroupsRequest) (*authv1.ListGroupsResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	scopes, err := s.svc.Store().ListAllScopes()
	if err != nil {
		return nil, mapOrgError(err)
	}

	groups := make([]*authv1.Scope, 0)
	for i := range scopes {
		if scopes[i].Type != org.ScopeGroup {
			continue
		}
		if !scopeMatchesSearch(scopes[i], req.GetSearch()) {
			continue
		}
		if err := s.svc.CheckAccess(requesterID, scopes[i].ID, "read_scope"); err != nil {
			continue
		}
		group := s.scopeToProto(&scopes[i], scopes)
		if role, roleErr := s.svc.GetEffectiveRole(requesterID, scopes[i].ID); roleErr == nil {
			group.Role = role
		}
		groups = append(groups, group)
	}

	return &authv1.ListGroupsResponse{Groups: groups}, nil
}

func scopeMatchesSearch(scope org.ScopeNode, search string) bool {
	needle := strings.ToLower(strings.TrimSpace(search))
	if needle == "" {
		return true
	}
	return strings.Contains(strings.ToLower(scope.Name), needle) ||
		strings.Contains(strings.ToLower(scope.Slug), needle) ||
		strings.Contains(strings.ToLower(scope.Description), needle)
}

func (s *OrgGrpcServer) projectMatchesSearch(scope org.ScopeNode, search string) bool {
	if scopeMatchesSearch(scope, search) {
		return true
	}
	needle := strings.ToLower(strings.TrimSpace(search))
	if needle == "" {
		return true
	}
	ont, err := s.svc.Store().GetOntologyByProjectScope(scope.ID)
	return err == nil && ont != nil && strings.Contains(strings.ToLower(ont.OntologyID), needle)
}

func (s *OrgGrpcServer) UpdateGroup(ctx context.Context, req *authv1.UpdateGroupRequest) (*authv1.UpdateGroupResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}

	if err := s.svc.CheckAccess(requesterID, req.Id, "update_membership"); err != nil {
		return nil, mapOrgError(err)
	}

	scope, err := s.svc.Store().GetScope(req.Id)
	if err != nil || scope == nil {
		return nil, status.Errorf(codes.NotFound, "SCOPE_NOT_FOUND: group %s does not exist", req.Id)
	}

	if req.GetName() != "" {
		scope.Name = req.GetName()
	}
	if req.GetDescription() != "" {
		scope.Description = req.GetDescription()
	}
	if req.GetVisibility() != "" {
		scope.Visibility = org.Visibility(normalizeVisibility(req.GetVisibility()))
	}

	slog.Debug("grpc.org.update_group", "id", req.GetId(), "name", scope.Name, "visibility", scope.Visibility)

	if err := s.svc.Store().UpsertScope(*scope); err != nil {
		return nil, mapOrgError(err)
	}
	s.svc.Cache().InvalidateScope(scope.ID)

	updated, _ := s.svc.Store().GetScope(scope.ID)
	log.Printf(`{"event":"grpc.request","method":"UpdateGroup","scope":"%s","user":"%s"}`, scope.ID, requesterID)
	return &authv1.UpdateGroupResponse{Group: s.scopeToProto(updated, nil)}, nil
}

func (s *OrgGrpcServer) DeleteGroup(ctx context.Context, req *authv1.DeleteGroupRequest) (*authv1.DeleteGroupResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}

	if err := s.svc.CheckAccess(requesterID, req.Id, "delete_scope"); err != nil {
		return nil, mapOrgError(err)
	}

	if err := s.svc.Store().DeleteScope(req.Id); err != nil {
		return nil, mapOrgError(err)
	}

	s.svc.Cache().InvalidateScope(req.Id)
	log.Printf(`{"event":"grpc.request","method":"DeleteGroup","scope":"%s"}`, req.Id)
	return &authv1.DeleteGroupResponse{}, nil
}

func (s *OrgGrpcServer) ListChildGroups(ctx context.Context, req *authv1.ListChildGroupsRequest) (*authv1.ListChildGroupsResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	children, err := s.svc.Store().ListChildScopes(req.ParentId)
	if err != nil {
		return nil, mapOrgError(err)
	}

	groups := make([]*authv1.Scope, 0)
	for i := range children {
		if children[i].Type != org.ScopeGroup {
			continue
		}
		if err := s.svc.CheckAccess(requesterID, children[i].ID, "read_scope"); err != nil {
			continue
		}
		groups = append(groups, s.scopeToProto(&children[i], nil))
	}

	return &authv1.ListChildGroupsResponse{Groups: groups}, nil
}

// ============================================================================
// Project RPCs
// ============================================================================

func (s *OrgGrpcServer) CreateProject(ctx context.Context, req *authv1.CreateProjectRequest) (*authv1.CreateProjectResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	tenantID, err := s.resolveTenant(requesterID, req.OrganizationId, "")
	if err != nil {
		return nil, err
	}

	// Normalize visibility to canonical PascalCase — same contract as
	// CreateGroup/UpdateGroup. Without this, lowercase "private"/"public"
	// from the REST surface violates the scopes_visibility_check constraint.
	projectVisibility := normalizeVisibility(req.GetVisibility())

	projectID := newUUID()
	node := org.ScopeNode{
		ID:          projectID,
		Type:        org.ScopeProject,
		TenantID:    tenantID,
		Name:        req.Name,
		Slug:        req.Slug,
		Description: req.Description,
		ParentID:    req.GroupId,
		Visibility:  org.Visibility(projectVisibility),
	}

	if err := s.svc.CreateScope(requesterID, node); err != nil {
		slog.Error("project.create.scope_failed",
			"project_id", projectID,
			"name", req.Name,
			"group_id", req.GroupId,
			"error", err.Error(),
		)
		return nil, mapOrgError(err)
	}

	// Generate a UUID v4 for the paired Ontology (REQ-FUN.DATA.ontology-identifier-standard).
	ontologyID := newUUID()
	if err := s.svc.Store().CreateOntology(org.Ontology{
		ProjectScope: projectID,
		OntologyID:   ontologyID,
	}); err != nil {
		slog.Error("project.create.ontology_pairing_failed", "project_id", projectID, "err", err)
		// Best-effort cleanup: remove the scope if the ontology pairing failed.
		if delErr := s.svc.Store().DeleteScope(projectID); delErr != nil {
			slog.Error("project.create.cleanup_failed", "project_id", projectID, "err", delErr)
		}
		return nil, status.Errorf(codes.Internal, "PROJECT_CREATE_ONTOLOGY_PAIRING_FAILED: %v", err)
	}

	// Assign the caller as Owner of the created project.
	if err := s.svc.Store().UpsertMembership(org.OrgMembership{
		UserID: requesterID,
		Scope:  projectID,
		Role:   "Owner",
	}); err != nil {
		slog.Error("project.create.owner_membership_failed", "project_id", projectID, "user_id", requesterID, "err", err)
		// Non-fatal: project and ontology already created.
	}

	scope, _ := s.svc.Store().GetScope(projectID)
	proto := s.scopeToProto(scope, nil)
	if proto != nil {
		proto.OntologyId = ontologyID
	}

	slog.Info("project.create.success",
		"project_id", projectID,
		"ontology_id", ontologyID,
		"name", req.Name,
		"group_id", req.GroupId,
		"visibility", projectVisibility,
		"requester", requesterID,
	)
	log.Printf(`{"event":"audit.project.created","project_id":"%s","ontology_id":"%s","requester":"%s","group_id":"%s","visibility":"%s"}`, projectID, ontologyID, requesterID, req.GroupId, projectVisibility)
	return &authv1.CreateProjectResponse{Project: proto}, nil
}

func (s *OrgGrpcServer) GetProject(ctx context.Context, req *authv1.GetProjectRequest) (*authv1.GetProjectResponse, error) {
	if _, err := s.requester(ctx); err != nil {
		return nil, err
	}
	scope, err := s.svc.Store().GetScope(req.Id)
	if err != nil {
		return nil, mapOrgError(err)
	}
	// Accept both 'project' (canonical) and 'ontology' (legacy alias) types.
	if scope == nil || (scope.Type != org.ScopeProject && scope.Type != org.ScopeOntology) {
		return nil, status.Errorf(codes.NotFound, "SCOPE_NOT_FOUND: project %s does not exist", req.Id)
	}
	proto := s.scopeToProto(scope, nil)
	if proto != nil {
		if ont, _ := s.svc.Store().GetOntologyByProjectScope(scope.ID); ont != nil {
			proto.OntologyId = ont.OntologyID
		}
	}
	return &authv1.GetProjectResponse{Project: proto}, nil
}

func (s *OrgGrpcServer) ListProjects(ctx context.Context, req *authv1.ListProjectsRequest) (*authv1.ListProjectsResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	scopes, err := s.svc.Store().ListAllScopes()
	if err != nil {
		return nil, mapOrgError(err)
	}

	projects := make([]*authv1.Scope, 0)
	for i := range scopes {
		// Accept both 'project' (canonical) and 'ontology' (legacy alias) types.
		if scopes[i].Type != org.ScopeProject && scopes[i].Type != org.ScopeOntology {
			continue
		}
		if !s.projectMatchesSearch(scopes[i], req.GetSearch()) {
			continue
		}
		if err := s.svc.CheckAccess(requesterID, scopes[i].ID, "read_scope"); err != nil {
			continue
		}
		proto := s.scopeToProto(&scopes[i], scopes)
		if proto != nil {
			if ont, _ := s.svc.Store().GetOntologyByProjectScope(scopes[i].ID); ont != nil {
				proto.OntologyId = ont.OntologyID
			}
		}
		projects = append(projects, proto)
	}

	return &authv1.ListProjectsResponse{Projects: projects, Total: int32(len(projects))}, nil
}

func (s *OrgGrpcServer) UpdateProject(ctx context.Context, req *authv1.UpdateProjectRequest) (*authv1.UpdateProjectResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}

	if err := s.svc.CheckAccess(requesterID, req.Id, "update_membership"); err != nil {
		return nil, mapOrgError(err)
	}

	scope, err := s.svc.Store().GetScope(req.Id)
	if err != nil || scope == nil {
		return nil, status.Errorf(codes.NotFound, "SCOPE_NOT_FOUND: project %s does not exist", req.Id)
	}

	log.Printf(`{"event":"grpc.request","method":"UpdateProject","scope":"%s"}`, req.Id)
	return &authv1.UpdateProjectResponse{Project: s.scopeToProto(scope, nil)}, nil
}

func (s *OrgGrpcServer) DeleteProject(ctx context.Context, req *authv1.DeleteProjectRequest) (*authv1.DeleteProjectResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}

	if err := s.svc.CheckAccess(requesterID, req.Id, "delete_scope"); err != nil {
		return nil, mapOrgError(err)
	}

	if err := s.svc.Store().DeleteScope(req.Id); err != nil {
		return nil, mapOrgError(err)
	}

	s.svc.Cache().InvalidateScope(req.Id)
	return &authv1.DeleteProjectResponse{}, nil
}

// ============================================================================
// Membership RPCs
// ============================================================================

func (s *OrgGrpcServer) AddMember(ctx context.Context, req *authv1.AddMemberRequest) (*authv1.AddMemberResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}

	m, _, err := s.svc.UpdateMembership(requesterID, req.Scope, req.UserId, req.Role)
	if err != nil {
		return nil, mapOrgError(err)
	}

	log.Printf(`{"event":"grpc.request","method":"AddMember","scope":"%s","target":"%s"}`, req.Scope, req.UserId)
	return &authv1.AddMemberResponse{Member: membershipToProto(m)}, nil
}

func (s *OrgGrpcServer) UpdateMemberRole(ctx context.Context, req *authv1.UpdateMemberRoleRequest) (*authv1.UpdateMemberRoleResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}

	m, _, err := s.svc.UpdateMembership(requesterID, req.Scope, req.UserId, req.Role)
	if err != nil {
		return nil, mapOrgError(err)
	}

	log.Printf(`{"event":"grpc.request","method":"UpdateMemberRole","scope":"%s","target":"%s"}`, req.Scope, req.UserId)
	return &authv1.UpdateMemberRoleResponse{Member: membershipToProto(m)}, nil
}

func (s *OrgGrpcServer) RemoveMember(ctx context.Context, req *authv1.RemoveMemberRequest) (*authv1.RemoveMemberResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}

	if err := s.svc.CheckAccess(requesterID, req.Scope, "update_membership"); err != nil {
		return nil, mapOrgError(err)
	}

	if err := s.svc.Store().DeleteMembership(req.Scope, req.UserId); err != nil {
		return nil, mapOrgError(err)
	}

	s.svc.Cache().InvalidateScope(req.Scope)
	log.Printf(`{"event":"grpc.request","method":"RemoveMember","scope":"%s","target":"%s"}`, req.Scope, req.UserId)
	return &authv1.RemoveMemberResponse{}, nil
}

func (s *OrgGrpcServer) ListMembers(ctx context.Context, req *authv1.ListMembersRequest) (*authv1.ListMembersResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	if err := s.svc.CheckAccess(requesterID, req.Scope, "read_members"); err != nil {
		return nil, mapOrgError(err)
	}
	members, err := s.svc.Store().GetMemberships(req.Scope)
	if err != nil {
		return nil, mapOrgError(err)
	}

	var protoMembers []*authv1.Member
	for i := range members {
		protoMembers = append(protoMembers, membershipToProto(&members[i]))
	}

	return &authv1.ListMembersResponse{Members: protoMembers}, nil
}

// ============================================================================
// Visibility RPCs
// ============================================================================

func (s *OrgGrpcServer) SetVisibility(ctx context.Context, req *authv1.SetVisibilityRequest) (*authv1.SetVisibilityResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}

	vis := org.Visibility(normalizeVisibility(req.Visibility))
	if err := s.svc.SetVisibility(requesterID, req.Scope, vis); err != nil {
		return nil, mapOrgError(err)
	}

	s.svc.Cache().InvalidateScope(req.Scope)
	log.Printf(`{"event":"grpc.request","method":"SetVisibility","scope":"%s","visibility":"%s"}`, req.Scope, req.Visibility)
	return &authv1.SetVisibilityResponse{}, nil
}

func (s *OrgGrpcServer) GetVisibility(ctx context.Context, req *authv1.GetVisibilityRequest) (*authv1.GetVisibilityResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	if err := s.svc.CheckAccess(requesterID, req.Scope, "read_scope"); err != nil {
		return nil, mapOrgError(err)
	}
	vis, err := s.svc.Store().GetVisibility(req.Scope)
	if err != nil {
		return nil, mapOrgError(err)
	}

	return &authv1.GetVisibilityResponse{Visibility: string(vis)}, nil
}

// ============================================================================
// Policy RPCs
// ============================================================================

func (s *OrgGrpcServer) CreatePolicy(ctx context.Context, req *authv1.CreatePolicyRequest) (*authv1.CreatePolicyResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}

	policy := org.AttributePolicy{
		Scope:   req.Scope,
		Pattern: req.Pattern,
		Right:   req.Right,
	}

	_, err = s.svc.SavePolicy(requesterID, policy)
	if err != nil {
		return nil, mapOrgError(err)
	}

	log.Printf(`{"event":"grpc.request","method":"CreatePolicy","scope":"%s","right":"%s"}`, req.Scope, req.Right)
	return &authv1.CreatePolicyResponse{}, nil
}

func (s *OrgGrpcServer) ListPolicies(ctx context.Context, req *authv1.ListPoliciesRequest) (*authv1.ListPoliciesResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	if err := s.svc.CheckAccess(requesterID, req.Scope, "read_policies"); err != nil {
		return nil, mapOrgError(err)
	}
	policies, err := s.svc.Store().GetPolicies(req.Scope)
	if err != nil {
		return nil, mapOrgError(err)
	}

	var protoPolicies []*authv1.AttributePolicy
	for i := range policies {
		protoPolicies = append(protoPolicies, policyToProto(&policies[i]))
	}

	return &authv1.ListPoliciesResponse{Policies: protoPolicies}, nil
}

func (s *OrgGrpcServer) DeletePolicy(ctx context.Context, req *authv1.DeletePolicyRequest) (*authv1.DeletePolicyResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	if err := s.svc.CheckAccess(requesterID, req.Scope, "save_policy"); err != nil {
		return nil, mapOrgError(err)
	}
	if err := s.svc.Store().DeletePolicy(req.Scope, req.PolicyId); err != nil {
		return nil, mapOrgError(err)
	}

	return &authv1.DeletePolicyResponse{}, nil
}

// ============================================================================
// Access Check RPC
// ============================================================================

func (s *OrgGrpcServer) CheckAccess(ctx context.Context, req *authv1.CheckAccessRequest) (*authv1.CheckAccessResponse, error) {
	if err := s.svc.CheckAccess(req.UserId, req.Scope, req.Action); err != nil {
		return &authv1.CheckAccessResponse{
			Allowed: false,
			Reason:  err.Error(),
		}, nil
	}

	return &authv1.CheckAccessResponse{
		Allowed: true,
	}, nil
}

// ============================================================================
// Fork Project RPC
// ============================================================================

func (s *OrgGrpcServer) ForkProject(ctx context.Context, req *authv1.ForkProjectRequest) (*authv1.ForkProjectResponse, error) {
	requesterID, err := s.requester(ctx)
	if err != nil {
		return nil, err
	}
	sourceID := req.SourceProjectId

	// Resolve a source project name/slug alias to its canonical scope id.
	resolvedSourceID := sourceID
	if scope, _ := s.svc.Store().GetScope(sourceID); scope == nil {
		if all, listErr := s.svc.Store().ListAllScopes(); listErr == nil {
			for i := range all {
				if strings.EqualFold(all[i].Name, sourceID) || strings.EqualFold(all[i].Slug, sourceID) {
					resolvedSourceID = all[i].ID
					break
				}
			}
		}
	}
	sourceID = resolvedSourceID

	// Caller must be able to read the source project (public/internal or a
	// member role). Missing objects are denied as object-not-found (403).
	if err := s.svc.CheckAccess(requesterID, sourceID, "read_scope"); err != nil {
		if err == org.ErrScopeNotFound {
			return nil, mapOrgError(org.ErrForbiddenObjectNotFound)
		}
		return nil, mapOrgError(err)
	}

	sourceScope, _ := s.svc.Store().GetScope(sourceID)
	sourceTenant := ""
	if sourceScope != nil {
		sourceTenant = sourceScope.TenantID
	}
	tenantID, err := s.resolveTenant(requesterID, req.OrganizationId, sourceTenant)
	if err != nil {
		return nil, err
	}

	// Generate IDs for the new project
	newProjectID := newUUID()
	ontologyID := newUUID()

	// Create new project scope with upstream link
	node := org.ScopeNode{
		ID:                newProjectID,
		Type:              org.ScopeProject,
		TenantID:          tenantID,
		UpstreamProjectID: sourceID, // link to source
	}

	if err := s.svc.CreateScope(requesterID, node); err != nil {
		return nil, mapOrgError(err)
	}

	// Create paired Ontology
	if err := s.svc.Store().CreateOntology(org.Ontology{
		ProjectScope: newProjectID,
		OntologyID:   ontologyID,
	}); err != nil {
		// Compensating action: delete new scope
		_ = s.svc.Store().DeleteScope(newProjectID)
		return nil, status.Errorf(codes.Internal, "FORK_ONTOLOGY_PAIRING_FAILED: %v", err)
	}

	sourceOntologyID := sourceID
	if ont, ontErr := s.svc.Store().GetOntologyByProjectScope(sourceID); ontErr == nil && ont != nil && ont.OntologyID != "" {
		sourceOntologyID = ont.OntologyID
	}
	if copyErr := s.copyOntologyState(ctx, sourceOntologyID, ontologyID); copyErr != nil {
		_ = s.svc.Store().DeleteScope(newProjectID)
		return nil, status.Errorf(codes.Unavailable, "FORK_COPY_FAILED: %v", copyErr)
	}

	// Grant caller Owner role
	mem := org.OrgMembership{
		UserID: requesterID,
		Scope:  newProjectID,
		Role:   "Owner",
	}
	if err := s.svc.Store().UpsertMembership(mem); err != nil {
		_ = s.svc.Store().DeleteScope(newProjectID)
		return nil, status.Errorf(codes.Internal, "FORK_MEMBERSHIP_FAILED: %v", err)
	}

	// Build response
	scope, _ := s.svc.Store().GetScope(newProjectID)
	proto := s.scopeToProto(scope, nil)
	if proto != nil {
		proto.OntologyId = ontologyID
		proto.UpstreamProjectId = sourceID
	}

	slog.Info("fork.completed", "source", sourceID, "new_project", newProjectID, "ontology_id", ontologyID)
	return &authv1.ForkProjectResponse{Project: proto}, nil
}

// ============================================================================
// Error Mapping
// ============================================================================

// mapOrgError converts an org package error to a gRPC status error.
func mapOrgError(err error) error {
	if oe, ok := err.(*org.OrgError); ok {
		switch oe.Code {
		case "FORBIDDEN_ADMIN_ONLY", "FORBIDDEN_INSUFFICIENT_ROLE",
			"FORBIDDEN_CROSS_TENANT_ACCESS", "VISIBILITY_VIOLATION",
			"FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED":
			return status.Errorf(codes.PermissionDenied, "%s: %s", oe.Code, oe.Message)
		case "SCOPE_NOT_FOUND":
			return status.Errorf(codes.NotFound, "%s: %s", oe.Code, oe.Message)
		case "CYCLE_DETECTED", "HIERARCHY_DEPTH_EXCEEDED":
			return status.Errorf(codes.InvalidArgument, "%s: %s", oe.Code, oe.Message)
		case "POLICY_CONFLICT":
			return status.Errorf(codes.AlreadyExists, "%s: %s", oe.Code, oe.Message)
		case "LAST_OWNER_REMOVAL_BLOCKED":
			return status.Errorf(codes.FailedPrecondition, "%s: %s", oe.Code, oe.Message)
		default:
			return status.Errorf(codes.Internal, "%s: %s", oe.Code, oe.Message)
		}
	}
	if err == nil {
		return nil
	}
	return status.Errorf(codes.Internal, "INTERNAL: %v", err)
}

// ============================================================================
// Helpers
// ============================================================================

// scopeToProto converts a scope and fills the aggregate counters used by the
// GUI (child_count, project_count, member_count). allScopes may be passed by
// list handlers to avoid re-reading the hierarchy for every row.
func (s *OrgGrpcServer) scopeToProto(scope *org.ScopeNode, allScopes []org.ScopeNode) *authv1.Scope {
	proto := scopeNodeToProto(scope)
	if proto == nil {
		return nil
	}
	if allScopes == nil {
		allScopes, _ = s.svc.Store().ListAllScopes()
	}
	if members, err := s.svc.Store().GetMemberships(scope.ID); err == nil {
		proto.MemberCount = int32(len(members))
	}
	if scope.Type == org.ScopeGroup {
		childrenByParent := make(map[string][]org.ScopeNode)
		for _, child := range allScopes {
			if child.ParentID != "" {
				childrenByParent[child.ParentID] = append(childrenByParent[child.ParentID], child)
			}
		}
		proto.ChildCount, proto.ProjectCount = groupScopeCounts(scope.ID, childrenByParent)
	}
	return proto
}

// groupScopeCounts returns the direct subgroup count and the recursive project
// count for a group (projects in nested subgroups are included, matching the
// GitLab-style group overview).
func groupScopeCounts(groupID string, childrenByParent map[string][]org.ScopeNode) (int32, int32) {
	var childGroups int32
	var countProjects func(string) int32
	countProjects = func(id string) int32 {
		var total int32
		for _, child := range childrenByParent[id] {
			switch child.Type {
			case org.ScopeGroup:
				total += countProjects(child.ID)
			case org.ScopeProject, org.ScopeOntology:
				total++
			}
		}
		return total
	}
	for _, child := range childrenByParent[groupID] {
		if child.Type == org.ScopeGroup {
			childGroups++
		}
	}
	return childGroups, countProjects(groupID)
}

func scopeNodeToProto(s *org.ScopeNode) *authv1.Scope {
	if s == nil {
		return nil
	}
	// Display name: prefer the real scope Name. With UUID identifiers
	// (ADR-DES.DATA.uuid-identifiers-for-groups-projects-mandate) the ID is the
	// UUID, so falling back to the ID would hide the group/project name. For
	// backward compatibility with legacy "group/name" ID format, extract the
	// part after the slash when the scope has no explicit Name.
	name := s.Name
	if name == "" {
		name = s.ID
		if idx := strings.Index(s.ID, "/"); idx >= 0 && idx+1 < len(s.ID) {
			name = s.ID[idx+1:]
		}
	}
	return &authv1.Scope{
		Id:                s.ID,
		Type:              string(s.Type),
		Name:              name,
		Slug:              s.Slug,
		ParentId:          s.ParentID,
		Visibility:        string(s.Visibility),
		TenantId:          s.TenantID,
		UpstreamProjectId: s.UpstreamProjectID,
		Description:       s.Description,
		CreatedAt:         formatScopeCreatedAt(s.CreatedAt),
	}
}

func formatScopeCreatedAt(createdAt time.Time) string {
	if createdAt.IsZero() {
		return ""
	}
	return createdAt.UTC().Format(time.RFC3339)
}

func membershipToProto(m *org.OrgMembership) *authv1.Member {
	if m == nil {
		return nil
	}
	return &authv1.Member{
		UserId:    m.UserID,
		Scope:     m.Scope,
		Role:      m.Role,
		Inherited: m.Inherited,
		Username:  m.Username,
		AvatarUrl: m.AvatarURL,
		AddedAt:   m.AddedAt,
	}
}

func policyToProto(p *org.AttributePolicy) *authv1.AttributePolicy {
	if p == nil {
		return nil
	}
	return &authv1.AttributePolicy{
		Scope:   p.Scope,
		Pattern: p.Pattern,
		Right:   p.Right,
	}
}

// newUUID generates a UUID v4 (RFC 4122) using crypto/rand.
// Used for ontology_id per REQ-FUN.DATA.ontology-identifier-standard.
func newUUID() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		// crypto/rand.Read never fails on modern kernels; this fallback
		// returns a placeholder if something goes wrong.
		return "00000000-0000-0000-0000-000000000000"
	}
	// Set version 4 bits and RFC 4122 variant bits
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	s := hex.EncodeToString(b)
	return s[:8] + "-" + s[8:12] + "-" + s[12:16] + "-" + s[16:20] + "-" + s[20:]
}
