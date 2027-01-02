// @hlv:artifact auth-middleware implements SEC-AUTHZ-GATES-001
// @hlv:artifact auth-middleware implements API-REST-001
// @hlv:artifact tests-auth-middleware verifies SEC-AUTHZ-GATES-001
package auth

import (
	"context"
	"crypto/rsa"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

// @ctx: error codes from SEC-AUTHZ-GATES-001 contract
const (
	ErrCrossTenantAccess      = "FORBIDDEN_CROSS_TENANT_ACCESS"
	ErrInsufficientRole       = "FORBIDDEN_INSUFFICIENT_ROLE"
	ErrAdminOnly              = "FORBIDDEN_ADMIN_ONLY"
	ErrObjectNotFoundOrDenied = "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED"
	ErrUnauthenticated        = "UNAUTHENTICATED"
	ErrTokenExpired           = "TOKEN_EXPIRED"
	ErrCapabilityScope        = "FORBIDDEN_CAPABILITY_SCOPE"
)

// @ctx: role types from glossary AuthRole
type AuthRole string

const (
	RoleViewer       AuthRole = "Viewer"
	RoleEditor       AuthRole = "Editor"
	RoleMaintainer   AuthRole = "Maintainer"
	RoleOwner        AuthRole = "Owner"
	RoleSupportEng   AuthRole = "SupportEngineer"
	RoleSRE          AuthRole = "SRE"
	RoleSecurityLead AuthRole = "SecurityLead"
	RoleProductOwner AuthRole = "ProductOwner"
)

// @ctx: role weight for hierarchy comparison (BFLA enforcement)
// Keys are lowercase (matching Keycloak realm roles) — see vedo-core-realm.json.
// resolveEffectiveRole normalizes input roles via strings.ToLower before lookup.
var roleWeight = map[AuthRole]int{
	// Explicit GitLab-aligned ladder (BR-auth.role-ladder):
	// guest/viewer/reporter = 0, editor/developer = 1, maintainer = 2, owner = 3.
	"guest":           0,
	"viewer":          0,
	"reporter":        0,
	"editor":          1,
	"developer":       1,
	"reviewer":        1, // writes trigger review_required instead of direct allow
	"maintainer":      2,
	"owner":           3,
	"admin":           3, // full admin privileges
	"service":         3, // system-to-system; same permissions as admin
	"supportengineer": 2,
	"sre":             2,
	"securitylead":    3,
	"productowner":    2,
}

// RoleWeightPublish is the minimum role weight required to perform the
// publish action (release creation) per ADR-DES.INFRA.publishing-extension:
//   - weight >= 2 (Maintainer+); no separate publisher role;
//   - Owner (weight = 3) can also publish.
//
// Enforcement of the gate is deferred to M11 (publishing pipeline); this
// constant documents the gate for consumers and future enforcement code.
const RoleWeightPublish = 2

// Machine capability scopes (ADR-DES.SECURITY.agent-autonomy-boundary).
// Capability scopes apply only to machine principals; human role semantics
// remain governed by roleWeight.
const (
	CapabilityRead        = "read"
	CapabilityProposeABox = "propose:abox"
	CapabilityProposeTBox = "propose:tbox"
	CapabilityMRCreate    = "mr:create"

	CapabilityWriteDirect   = "write:direct"
	CapabilityMergeSelf     = "merge:self"
	CapabilityPublishPublic = "publish:public"
)

// AllowedCapabilityScopes returns the grantable machine capability scopes.
func AllowedCapabilityScopes() []string {
	return []string{
		CapabilityRead,
		CapabilityProposeABox,
		CapabilityProposeTBox,
		CapabilityMRCreate,
	}
}

// DeniedCapabilityScopes returns scopes that must never be effective for a
// machine principal, even if present in a token.
func DeniedCapabilityScopes() []string {
	return []string{
		CapabilityWriteDirect,
		CapabilityMergeSelf,
		CapabilityPublishPublic,
	}
}

// IsCapabilityAllowed reports whether a scope is grantable to a machine
// principal.
func IsCapabilityAllowed(scope string) bool {
	for _, allowed := range AllowedCapabilityScopes() {
		if allowed == scope {
			return true
		}
	}
	return false
}

// IsCapabilityDenied reports whether a scope is explicitly denied.
func IsCapabilityDenied(scope string) bool {
	for _, denied := range DeniedCapabilityScopes() {
		if denied == scope {
			return true
		}
	}
	return false
}

// @hlv:sec [AUTH_BOUNDARY] — JWT claims parsed from auth header
// Keycloak OIDC places roles inside realm_access.roles (standard OIDC shape)
// rather than a top-level `roles` claim. The UserID field falls back to the
// standard `sub` claim when `user_id` is absent.
type AuthClaims struct {
	jwt.RegisteredClaims
	UserID            string   `json:"user_id"`
	TenantID          string   `json:"tenant_id"`
	OrganizationID    string   `json:"organization_id"`
	Name              string   `json:"name"`
	PreferredUsername string   `json:"preferred_username"`
	Roles             []string `json:"roles"`
	RealmAccess       struct {
		Roles []string `json:"roles"`
	} `json:"realm_access"`
	// Capabilities is the machine-principal capability scope claim emitted by
	// Keycloak client scopes / protocol mappers (vedo_capabilities).
	Capabilities []string `json:"vedo_capabilities"`
	// Scope is the standard OAuth2 space-delimited scope claim. Capability
	// scopes may also arrive here depending on the token profile.
	Scope string `json:"scope"`
	// Client identity claims for machine principals. Priority order:
	// vedo_client_id → client_id → azp → user_id → sub.
	VedoClientID string `json:"vedo_client_id"`
	ClientID     string `json:"client_id"`
	AZP          string `json:"azp"`
}

// ResolveClientID resolves the client identity from verified JWT claims.
// Priority: vedo_client_id → client_id → azp → user_id → sub.
// Returns the raw (trimmed) value and the claim name it came from.
func ResolveClientID(claims *AuthClaims) (string, string) {
	if claims == nil {
		return "", ""
	}
	candidates := []struct {
		claim string
		value string
	}{
		{"vedo_client_id", claims.VedoClientID},
		{"client_id", claims.ClientID},
		{"azp", claims.AZP},
		{"user_id", claims.UserID},
		{"sub", claims.Subject},
	}
	for _, candidate := range candidates {
		if value := strings.TrimSpace(candidate.value); value != "" {
			return value, candidate.claim
		}
	}
	return "", ""
}

// SanitizeClientID normalizes a client identity into a safe branch segment
// (lowercase a-z, 0-9, '-', '_'). Returns an empty string when nothing usable
// remains, so callers can fall back to the authenticated user id.
func SanitizeClientID(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	var b strings.Builder
	for _, r := range value {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '-', r == '_':
			b.WriteRune(r)
		case r == ' ' || r == '/' || r == '.':
			b.WriteRune('-')
		}
	}
	return strings.Trim(b.String(), "-")
}

// ResolveMachineClientID returns the sanitized client identity for a machine
// principal together with the source claim it came from.
func ResolveMachineClientID(claims *AuthClaims) (string, string) {
	raw, source := ResolveClientID(claims)
	return SanitizeClientID(raw), source
}

// ExtractCapabilities merges vedo_capabilities and the space-delimited scope
// claim into a deduplicated list. Only entries in the capability registry are
// taken from the standard OAuth2 `scope` claim: Keycloak access tokens always
// carry OIDC scopes (`openid profile email`) there, and counting those would
// misclassify every human login as a machine principal. Denied scopes are
// kept in the returned raw list so callers can reject tokens that attempt to
// carry them; use EffectiveCapabilities for the grantable subset.
func ExtractCapabilities(claims *AuthClaims) []string {
	if claims == nil {
		return nil
	}
	seen := make(map[string]bool)
	out := make([]string, 0, len(claims.Capabilities))
	add := func(raw string) {
		scope := strings.TrimSpace(raw)
		if scope == "" || seen[scope] {
			return
		}
		seen[scope] = true
		out = append(out, scope)
	}
	for _, cap := range claims.Capabilities {
		add(cap)
	}
	for _, scope := range strings.Fields(claims.Scope) {
		if IsCapabilityAllowed(scope) || IsCapabilityDenied(scope) {
			add(scope)
		}
	}
	return out
}

// EffectiveCapabilities returns only grantable capability scopes. Denied
// scopes are never effective for machine principals.
func EffectiveCapabilities(raw []string) []string {
	out := make([]string, 0, len(raw))
	for _, scope := range raw {
		if IsCapabilityAllowed(scope) {
			out = append(out, scope)
		}
	}
	return out
}

// FindDeniedCapability returns the first denied scope present in raw, if any.
func FindDeniedCapability(raw []string) (string, bool) {
	for _, scope := range raw {
		if IsCapabilityDenied(scope) {
			return scope, true
		}
	}
	return "", false
}

// HasCapability reports whether the effective capability list contains scope.
func HasCapability(effective []string, scope string) bool {
	for _, candidate := range effective {
		if candidate == scope {
			return true
		}
	}
	return false
}

// @ctx: middleware configuration
type Config struct {
	KeyFunc           jwt.Keyfunc
	ExemptPrefixes    []string
	ExactExemptPaths  []string
	AuditWriter       AuditLogger
	AdminRoles        []AuthRole
	RequiredRoleLevel map[string]int
}

// @hlv:sec [AUTH_BOUNDARY] — audit event structure for authorization decisions
type AuditEvent struct {
	Event             string `json:"event"`
	Reason            string `json:"reason"`
	UserID            string `json:"user_id"`
	TenantIDRequested string `json:"tenant_id_requested"`
	ObjectType        string `json:"object_type"`
	ObjectID          string `json:"object_id"`
	SourceIP          string `json:"source_ip"`
	Timestamp         string `json:"timestamp"`
	TraceID           string `json:"trace_id,omitempty"`
}

// @hlv:sec [AUTH_BOUNDARY] — audit logger interface for WORM storage
type AuditLogger interface {
	WriteAuditEvent(ctx context.Context, event *AuditEvent) error
}

// @hlv:log_all_errors — slog-based audit writer
type SlogAuditWriter struct{}

func (s *SlogAuditWriter) WriteAuditEvent(ctx context.Context, event *AuditEvent) error {
	slog.WarnContext(ctx, "auth.audit",
		"event", event.Event,
		"reason", event.Reason,
		"user_id", event.UserID,
		"tenant_id_requested", event.TenantIDRequested,
		"object_type", event.ObjectType,
		"object_id", event.ObjectID,
		"source_ip", event.SourceIP,
		"timestamp", event.Timestamp,
		"trace_id", event.TraceID,
	)
	return nil
}

// @ctx: context keys for downstream handlers
type contextKey string

const (
	CtxKeyUserID       contextKey = "auth_user_id"
	CtxKeyTenantID     contextKey = "auth_tenant_id"
	CtxKeyRoles        contextKey = "auth_roles"
	CtxKeyCapabilities contextKey = "auth_capabilities"
	CtxKeyAuthorized   contextKey = "auth_authorized"
	CtxKeyTraceID      contextKey = "auth_trace_id"
	CtxKeyJWTToken     contextKey = "auth_jwt_token"
	CtxKeyClientID     contextKey = "auth_client_id"
)

// @hlv:structured_logging_only
// @hlv:request_correlation
// @hlv:log_entry_exit
// @hlv:log_all_errors
// @hlv:sec [INPUT_VALIDATION] — JWT extraction and validation from HTTP header
// @hlv:sec [AUTH_BOUNDARY] — authorization boundary for every gateway request
func NewMiddleware(cfg *Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		path := c.Request.URL.Path
		method := c.Request.Method
		traceID := c.GetHeader("X-Trace-Id")
		if traceID == "" {
			traceID = c.GetHeader("X-Correlation-Id")
		}
		sourceIP := c.ClientIP()

		slog.InfoContext(c.Request.Context(), "auth.middleware.enter",
			"path", path,
			"method", method,
			"trace_id", traceID,
			"source_ip", sourceIP,
		)

		// @ctx: exemption check — auth endpoints, public browse, health/ready
		if isExempt(path, cfg.ExemptPrefixes, cfg.ExactExemptPaths) {
			slog.DebugContext(c.Request.Context(), "auth.exempt_path",
				"path", path,
				"trace_id", traceID,
			)
			c.Set(string(CtxKeyAuthorized), true)
			c.Next()
			slog.InfoContext(c.Request.Context(), "auth.middleware.exit",
				"path", path,
				"status", c.Writer.Status(),
				"duration_ms", time.Since(start).Milliseconds(),
				"trace_id", traceID,
			)
			return
		}

		// @hlv:sec [INPUT_VALIDATION] — extract Bearer token from Authorization header
		authHeader := c.GetHeader("Authorization")
		if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
			writeAuthError(c, http.StatusUnauthorized, ErrUnauthenticated, "Missing or invalid Authorization header")
			logDenied(c, path, traceID, ErrUnauthenticated, start)
			return
		}
		tokenString := strings.TrimPrefix(authHeader, "Bearer ")

		// @hlv:sec [SECRET_HANDLING] — token value must not leak to logs
		tokenHash := redactToken(tokenString)

		// @hlv:sec [INPUT_VALIDATION] — JWT parsing and validation
		claims := &AuthClaims{}
		token, err := jwt.ParseWithClaims(tokenString, claims, cfg.KeyFunc)
		if err != nil {
			if strings.Contains(err.Error(), "expired") {
				writeAuthError(c, http.StatusUnauthorized, ErrTokenExpired, "Token has expired")
				logDenied(c, path, traceID, ErrTokenExpired, start)
			} else {
				slog.WarnContext(c.Request.Context(), "auth.jwt_error", "jwt_error", err.Error(), "trace_id", traceID)
				writeAuthError(c, http.StatusUnauthorized, ErrUnauthenticated, "Invalid or expired token")
				logDenied(c, path, traceID, ErrUnauthenticated, start)
			}
			return
		}
		if !token.Valid {
			writeAuthError(c, http.StatusUnauthorized, ErrUnauthenticated, "Token validation failed")
			logDenied(c, path, traceID, ErrUnauthenticated, start)
			return
		}

		userID := claims.UserID
		if userID == "" {
			// Keycloak uses the standard `sub` claim; fall back when
			// `user_id` is missing (e.g., no custom protocol mapper).
			if sub, err := token.Claims.GetSubject(); err == nil {
				userID = sub
			}
		}
		tenantID := claims.TenantID
		if tenantID == "" {
			tenantID = claims.OrganizationID
		}
		roles := claims.Roles
		if roles == nil {
			roles = []string{}
		}
		// Keycloak places realm roles in realm_access.roles per OIDC.
		// Merge with any top-level roles already present.
		if len(claims.RealmAccess.Roles) > 0 {
			seen := make(map[string]bool, len(roles)+len(claims.RealmAccess.Roles))
			for _, r := range roles {
				seen[r] = true
			}
			for _, r := range claims.RealmAccess.Roles {
				if !seen[r] {
					roles = append(roles, r)
					seen[r] = true
				}
			}
		}
		effectiveRole := resolveEffectiveRole(roles)
		_ = tokenHash

		// Machine capability scopes (ADR-DES.SECURITY.agent-autonomy-boundary).
		// Parsed for every token; human tokens simply carry none. Denied
		// scopes are excluded from the effective list and flagged in logs.
		rawCapabilities := ExtractCapabilities(claims)
		capabilities := EffectiveCapabilities(rawCapabilities)
		// Client identity is derived from verified token claims for machine
		// principals only. Human tokens keep role-based authorization and do
		// not expose a machine client identity to handlers.
		clientID := ""
		if len(rawCapabilities) > 0 {
			resolvedClient, sourceClaim := ResolveMachineClientID(claims)
			clientID = resolvedClient
			slog.DebugContext(c.Request.Context(), "auth.client.resolved",
				"user_id", userID,
				"client_id", clientID,
				"source_claim", sourceClaim,
				"trace_id", traceID,
			)
		}
		if denied, ok := FindDeniedCapability(rawCapabilities); ok {
			slog.WarnContext(c.Request.Context(), "auth.capability.denied_scope_present",
				"user_id", userID,
				"denied_scope", denied,
				"path", path,
				"trace_id", traceID,
			)
		}
		slog.DebugContext(c.Request.Context(), "auth.capability.parsed",
			"user_id", userID,
			"raw_count", len(rawCapabilities),
			"effective_count", len(capabilities),
			"trace_id", traceID,
		)

		// @hlv:sec [AUTH_BOUNDARY] — machine principal capability boundary.
		// Human tokens (no capability claims) keep role-based authorization.
		if len(rawCapabilities) > 0 {
			if allowed, reason := machineCapabilityAllowed(method, path, rawCapabilities); !allowed {
				slog.WarnContext(c.Request.Context(), "auth.capability.denied",
					"user_id", userID,
					"path", path,
					"method", method,
					"reason", reason,
					"trace_id", traceID,
				)
				writeAudit(cfg, &AuditEvent{
					Event:             "authorization.denied",
					Reason:            ErrCapabilityScope,
					UserID:            userID,
					TenantIDRequested: extractTenantFromPath(path),
					ObjectType:        extractObjectType(path),
					ObjectID:          extractObjectID(path),
					SourceIP:          sourceIP,
					Timestamp:         time.Now().UTC().Format(time.RFC3339),
					TraceID:           traceID,
				})
				writeAuthError(c, http.StatusForbidden, ErrCapabilityScope, reason)
				logDenied(c, path, traceID, ErrCapabilityScope, start)
				return
			}
		}

		// @hlv:sec [AUTH_BOUNDARY] — tenant context validation (BOLA enforcement)
		requestedTenantID := extractTenantFromPath(path)
		if reason := validateTenant(requestedTenantID, tenantID); reason != "" {
			writeAuthError(c, http.StatusForbidden, reason, "Access to resource denied")
			writeAudit(cfg, &AuditEvent{
				Event:             "authorization.denied",
				Reason:            reason,
				UserID:            userID,
				TenantIDRequested: requestedTenantID,
				ObjectType:        extractObjectType(path),
				ObjectID:          extractObjectID(path),
				SourceIP:          sourceIP,
				Timestamp:         time.Now().UTC().Format(time.RFC3339),
				TraceID:           traceID,
			})
			logDenied(c, path, traceID, reason, start)
			return
		}

		// @hlv:sec [AUTH_BOUNDARY] — BFLA: function-level role sufficiency check
		// Machine principals are governed by capability scopes instead of human
		// role weights, except for admin-only surfaces (e.g. audit logs).
		requiredLevel := methodRequiredLevel(method, path, cfg.RequiredRoleLevel)
		roleCheckApplies := len(rawCapabilities) == 0 || isAdminEndpoint(path)
		if roleCheckApplies && effectiveRole < requiredLevel {
			if isAdminEndpoint(path) {
				writeAuthError(c, http.StatusForbidden, ErrAdminOnly, "Admin access required")
				writeAudit(cfg, &AuditEvent{
					Event:             "authorization.denied",
					Reason:            ErrAdminOnly,
					UserID:            userID,
					TenantIDRequested: requestedTenantID,
					ObjectType:        extractObjectType(path),
					ObjectID:          extractObjectID(path),
					SourceIP:          sourceIP,
					Timestamp:         time.Now().UTC().Format(time.RFC3339),
					TraceID:           traceID,
				})
				logDenied(c, path, traceID, ErrAdminOnly, start)
			} else {
				writeAudit(cfg, &AuditEvent{
					Event:             "authorization.denied",
					Reason:            ErrInsufficientRole,
					UserID:            userID,
					TenantIDRequested: requestedTenantID,
					ObjectType:        extractObjectType(path),
					ObjectID:          extractObjectID(path),
					SourceIP:          sourceIP,
					Timestamp:         time.Now().UTC().Format(time.RFC3339),
					TraceID:           traceID,
				})
				writeAuthError(c, http.StatusForbidden, ErrInsufficientRole, "Insufficient role for this operation")
				logDenied(c, path, traceID, ErrInsufficientRole, start)
			}
			return
		}

		// @hlv:log_state_changes — auth granted
		c.Set(string(CtxKeyUserID), userID)
		c.Set(string(CtxKeyTenantID), tenantID)
		c.Set(string(CtxKeyRoles), roles)
		c.Set(string(CtxKeyCapabilities), capabilities)
		c.Set(string(CtxKeyAuthorized), true)
		c.Set(string(CtxKeyTraceID), traceID)
		if clientID != "" {
			c.Set(string(CtxKeyClientID), clientID)
		}

		// @hlv:sec [AUTH_BOUNDARY] — inject identity headers for downstream
		// proxy forwarding. The proxy's propagateHeaders reads from r.Header,
		// so we must set them here (not just in Gin context).
		c.Request.Header.Set("X-User-Id", userID)
		displayName := strings.TrimSpace(claims.Name)
		if displayName == "" {
			displayName = strings.TrimSpace(claims.PreferredUsername)
		}
		if displayName != "" {
			c.Request.Header.Set("X-User-Name", displayName)
		}
		c.Request.Header.Set("X-User-Roles", strings.Join(roles, ","))
		if len(capabilities) > 0 {
			c.Request.Header.Set("X-User-Capabilities", strings.Join(capabilities, ","))
		}

		// Store the raw JWT token and roles in the request context for gRPC
		// auth propagation. The gRPC client interceptor reads these to add
		// authorization and x-user-roles metadata to downstream gRPC calls.
		ctx := context.WithValue(c.Request.Context(), CtxKeyJWTToken, tokenString)
		ctx = context.WithValue(ctx, CtxKeyRoles, roles)
		c.Request = c.Request.WithContext(ctx)

		slog.InfoContext(c.Request.Context(), "auth.granted",
			"user_id", userID,
			"tenant_id", tenantID,
			"roles", roles,
			"path", path,
			"method", method,
			"trace_id", traceID,
		)

		c.Next()

		slog.InfoContext(c.Request.Context(), "auth.middleware.exit",
			"path", path,
			"status", c.Writer.Status(),
			"duration_ms", time.Since(start).Milliseconds(),
			"trace_id", traceID,
		)
	}
}

// @ctx: check if path is exempt from authentication
func isExempt(path string, prefixes []string, exactPaths []string) bool {
	for _, e := range exactPaths {
		if path == e {
			return true
		}
	}
	for _, p := range prefixes {
		if strings.HasPrefix(path, p) {
			return true
		}
	}
	return false
}

// @ctx: validate tenant context — returns denial reason or empty string
func validateTenant(requested, actual string) string {
	if requested == "" {
		return ""
	}
	if actual == "" {
		return ErrObjectNotFoundOrDenied
	}
	if requested != actual {
		return ErrCrossTenantAccess
	}
	return ""
}

// @ctx: determine if path is an admin endpoint
func isAdminEndpoint(path string) bool {
	if strings.HasPrefix(path, "/api/v1/admin/") {
		return true
	}
	// MCP audit logs are tenant-admin only (REQ-FR-integration.boundary.audit-api).
	if strings.HasPrefix(path, "/api/v1/audit/") {
		return true
	}
	if path == "/api/v1/users" && strings.Contains(path, "users") {
		// @ctx: user management endpoints are admin-only per CT-SEC-004
		return true
	}
	if strings.Contains(path, "/membership") {
		return true
	}
	// NOTE: org management read endpoints (GET /groups, GET /projects,
	// GET /policies, etc.) are NOT admin-only — they are accessible to any
	// authenticated user (Viewer+). The auth-service enforces fine-grained
	// authorization at the gRPC level. Mutation operations on groups/projects
	// use the default method-level gate:
	// POST→Editor, PUT→Maintainer, DELETE→Maintainer.
	return false
}

// @ctx: resolve max role weight from user's role list (max-wins)
// Normalizes roles to lowercase because Keycloak realm roles are lowercase
// (e.g. "owner", "admin") while the roleWeight map uses all-lowercase keys.
func resolveEffectiveRole(roles []string) int {
	maxWeight := -1
	for _, r := range roles {
		if w, ok := roleWeight[AuthRole(strings.ToLower(r))]; ok && w > maxWeight {
			maxWeight = w
		}
	}
	if maxWeight < 0 {
		return 0
	}
	return maxWeight
}

// @hlv:sec [AUTH_BOUNDARY] — determine required role level for method on path
func methodRequiredLevel(method string, path string, overrides map[string]int) int {
	if isAdminEndpoint(path) {
		return 3
	}
	if override, ok := overrides[method+":"+path]; ok {
		return override
	}
	for key, level := range overrides {
		prefix := method + ":"
		if !strings.HasPrefix(key, prefix) {
			continue
		}
		if matchPathPattern(strings.TrimPrefix(key, prefix), path) {
			return level
		}
	}
	switch method {
	case http.MethodGet, http.MethodOptions, http.MethodHead:
		return 0
	case http.MethodPost, http.MethodPut, http.MethodPatch:
		return 1
	case http.MethodDelete:
		return 2
	default:
		return 0
	}
}

// machineCapabilityAllowed enforces the agent autonomy boundary for machine
// principals (ADR-DES.SECURITY.agent-autonomy-boundary): read-only scopes for
// model fragments/queries, propose-only sandbox writes, and MR creation.
// Direct writes, self-merge, public publish, and human acceptance are denied.
func machineCapabilityAllowed(method, path string, raw []string) (bool, string) {
	if denied, ok := FindDeniedCapability(raw); ok {
		return false, "capability scope '" + denied + "' is explicitly denied for machine principals"
	}
	effective := EffectiveCapabilities(raw)
	if strings.HasSuffix(path, "/accept") {
		return false, "human acceptance is required outside the agent sandbox"
	}
	switch method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		if HasCapability(effective, CapabilityRead) {
			return true, ""
		}
		return false, "capability scope 'read' is required for read operations"
	case http.MethodPost:
		switch {
		case path == "/api/v1/sparql" || path == "/api/v1/cypher" || path == "/api/v1/graphql":
			if HasCapability(effective, CapabilityRead) {
				return true, ""
			}
			return false, "capability scope 'read' is required for queries"
		case matchPathPattern("/api/v1/projects/*/merge_requests", path):
			if HasCapability(effective, CapabilityMRCreate) {
				return true, ""
			}
			return false, "capability scope 'mr:create' is required to open merge requests"
		case matchPathPattern("/api/v1/projects/*/agent/sandboxes", path) ||
			matchPathPattern("/api/v1/projects/*/agent/sandboxes/*", path):
			if HasCapability(effective, CapabilityProposeABox) || HasCapability(effective, CapabilityProposeTBox) {
				return true, ""
			}
			return false, "capability scope 'propose:abox' or 'propose:tbox' is required for agent proposals"
		default:
			return false, "machine principals cannot perform direct writes, self-merge, or public publish"
		}
	default:
		return false, "machine principals cannot perform direct writes, self-merge, or public publish"
	}
}

// matchPathPattern matches a path against a pattern containing `*` wildcards.
// Example: /api/v1/projects/*/releases matches /api/v1/projects/123/releases.
func matchPathPattern(pattern, path string) bool {
	if !strings.Contains(pattern, "*") {
		return pattern == path
	}
	parts := strings.Split(pattern, "*")
	if !strings.HasPrefix(path, parts[0]) {
		return false
	}
	rest := strings.TrimPrefix(path, parts[0])
	for _, part := range parts[1 : len(parts)-1] {
		index := strings.Index(rest, part)
		if index < 0 {
			return false
		}
		rest = rest[index+len(part):]
	}
	return strings.HasSuffix(rest, parts[len(parts)-1])
}

// @ctx: extract tenant ID from URL path patterns like /api/v1/tenants/{tenant_id}/...
func extractTenantFromPath(path string) string {
	parts := strings.Split(strings.Trim(path, "/"), "/")
	for i, p := range parts {
		if p == "tenants" && i+1 < len(parts) {
			return parts[i+1]
		}
	}
	return ""
}

// @ctx: extract object type from path
func extractObjectType(path string) string {
	parts := strings.Split(strings.Trim(path, "/"), "/")
	for i, p := range parts {
		if p == "v1" && i+1 < len(parts) {
			return parts[i+1]
		}
	}
	if len(parts) > 0 {
		return parts[0]
	}
	return "unknown"
}

// @ctx: extract object ID from path (last non-empty segment)
func extractObjectID(path string) string {
	parts := strings.Split(strings.Trim(path, "/"), "/")
	for i := len(parts) - 1; i >= 0; i-- {
		if parts[i] != "" && !strings.HasPrefix(parts[i], "api") && !isPathVerb(parts[i]) {
			return parts[i]
		}
	}
	return ""
}

func isPathVerb(s string) bool {
	verbs := map[string]bool{
		"token": true, "introspect": true, "refresh": true,
		"revoke": true, "session": true, "logout": true,
		"status": true, "health": true, "ready": true,
	}
	return verbs[s]
}

// @hlv:log_all_errors
// @hlv:no_sensitive_in_logs
func writeAuthError(c *gin.Context, status int, code string, message string) {
	c.AbortWithStatusJSON(status, gin.H{
		"error": gin.H{
			"code":    code,
			"message": message,
		},
	})
}

// @hlv:log_all_errors
func logDenied(c *gin.Context, path string, traceID string, code string, start time.Time) {
	slog.ErrorContext(c.Request.Context(), "auth.denied",
		"path", path,
		"error_code", code,
		"trace_id", traceID,
		"duration_ms", time.Since(start).Milliseconds(),
		"source_ip", c.ClientIP(),
	)
}

// @hlv:log_external_calls
// @hlv:no_sensitive_in_logs
func writeAudit(cfg *Config, event *AuditEvent) {
	if cfg.AuditWriter != nil {
		ctx := context.Background()
		if err := cfg.AuditWriter.WriteAuditEvent(ctx, event); err != nil {
			slog.ErrorContext(ctx, "auth.audit_write_failed",
				"reason", event.Reason,
				"error", err,
			)
		}
	}
}

// @hlv:no_sensitive_in_logs
func redactToken(s string) string {
	if len(s) <= 12 {
		return "***"
	}
	return s[:6] + "..." + s[len(s)-6:]
}

// @hlv:sec [AUTH_BOUNDARY] — default admin roles
func DefaultAdminRoles() []AuthRole {
	return []AuthRole{RoleOwner, RoleSecurityLead}
}

// @ctx: default exempt paths
func DefaultExemptPrefixes() []string {
	return []string{
		"/api/v1/auth/",
		"/api/v1/public/browse/",
	}
}

// @ctx: default exact exempt paths
func DefaultExactExemptPaths() []string {
	return []string{
		"/health",
		"/ready",
		"/metrics",
		"/",
	}
}

// @hlv:sec [AUTH_BOUNDARY] — default keyfunc for RS256 JWT verification
func DefaultKeyFunc(publicKey *rsa.PublicKey) jwt.Keyfunc {
	return func(token *jwt.Token) (any, error) {
		if alg, _ := token.Header["alg"].(string); strings.EqualFold(alg, "none") {
			slog.Warn("auth.keyfunc.alg_none_rejected", "kid", token.Header["kid"])
			return nil, jwt.ErrSignatureInvalid
		}
		if _, ok := token.Method.(*jwt.SigningMethodRSA); !ok {
			return nil, jwt.ErrSignatureInvalid
		}
		return publicKey, nil
	}
}
