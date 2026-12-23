package grpcserver

import (
	"context"
	"log/slog"
	"strings"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"vedo-core/src/services/auth-service/capability"
	authv1 "vedo-core/src/services/shared/proto/auth/v1"
	commonv1 "vedo-core/src/services/shared/proto/common/v1"
)

func commonError(code, message string) *commonv1.ErrorDetail {
	return &commonv1.ErrorDetail{Code: code, Message: message}
}

var defaultCapabilityStore = capability.NewStore()

// CapabilityStore returns the default machine capability store.
func CapabilityStore() *capability.Store {
	return defaultCapabilityStore
}

func (s *AuthGrpcServer) capabilityStore() *capability.Store {
	if s.caps != nil {
		return s.caps
	}
	return defaultCapabilityStore
}

func toProtoPrincipal(p capability.MachinePrincipal) *authv1.MachinePrincipal {
	scopes := make([]string, 0, len(p.Scopes))
	for scope, granted := range p.Scopes {
		if granted {
			scopes = append(scopes, scope)
		}
	}
	return &authv1.MachinePrincipal{
		ClientId:         p.ClientID,
		ServiceAccountId: p.ServiceAccountID,
		TenantId:         p.TenantID,
		ProjectId:        p.ProjectID,
		Scopes:           scopes,
		Active:           p.Active,
	}
}

// GetMachinePrincipal returns a machine principal and its granted scopes.
func (s *AuthGrpcServer) GetMachinePrincipal(_ context.Context, req *authv1.GetMachinePrincipalRequest) (*authv1.GetMachinePrincipalResponse, error) {
	if strings.TrimSpace(req.GetClientId()) == "" {
		return nil, status.Error(codes.InvalidArgument, "client_id is required")
	}
	principal, ok := s.capabilityStore().Get(req.GetClientId())
	if !ok {
		return &authv1.GetMachinePrincipalResponse{
			Error: commonError("MACHINE_PRINCIPAL_NOT_FOUND", "Machine principal not found"),
		}, nil
	}
	return &authv1.GetMachinePrincipalResponse{Principal: toProtoPrincipal(principal)}, nil
}

// GrantCapabilityScope grants grantable capability scopes to a machine principal.
func (s *AuthGrpcServer) GrantCapabilityScope(_ context.Context, req *authv1.GrantCapabilityScopeRequest) (*authv1.GrantCapabilityScopeResponse, error) {
	if strings.TrimSpace(req.GetClientId()) == "" {
		return nil, status.Error(codes.InvalidArgument, "client_id is required")
	}
	if len(req.GetScopes()) == 0 {
		return nil, status.Error(codes.InvalidArgument, "at least one capability scope is required")
	}
	principal, err := s.capabilityStore().Grant(
		req.GetClientId(), req.GetProjectId(), req.GetOrganizationId(), req.GetScopes(),
	)
	if err != nil {
		return nil, status.Error(codes.PermissionDenied, err.Error())
	}
	slog.Info("auth.capability.granted",
		"client_id", principal.ClientID,
		"project_id", principal.ProjectID,
		"scopes", req.GetScopes(),
	)
	return &authv1.GrantCapabilityScopeResponse{Principal: toProtoPrincipal(principal)}, nil
}

// CheckCapability reports whether a machine principal holds a capability scope.
func (s *AuthGrpcServer) CheckCapability(_ context.Context, req *authv1.CheckCapabilityRequest) (*authv1.CheckCapabilityResponse, error) {
	if strings.TrimSpace(req.GetSubject()) == "" || strings.TrimSpace(req.GetScope()) == "" {
		return nil, status.Error(codes.InvalidArgument, "subject and scope are required")
	}
	allowed, reason := s.capabilityStore().Check(req.GetSubject(), req.GetScope(), req.GetProjectId())
	slog.Debug("auth.capability.check",
		"subject", req.GetSubject(),
		"scope", req.GetScope(),
		"project_id", req.GetProjectId(),
		"allowed", allowed,
	)
	return &authv1.CheckCapabilityResponse{Allowed: allowed, Reason: reason}, nil
}
