// @ctx: JWT claim extraction and capability gating for the MCP server.
// The token signature is verified by the API Gateway on every upstream call;
// the MCP server only decodes the payload to reject obvious capability
// violations early and to attribute audit records to a user/client.
package main

import (
	"encoding/base64"
	"encoding/json"
	"strings"
)

// Machine capability scopes (ADR-DES.SECURITY.agent-autonomy-boundary).
const (
	capabilityRead        = "read"
	capabilityProposeABox = "propose:abox"
	capabilityProposeTBox = "propose:tbox"
	capabilityMRCreate    = "mr:create"

	capabilityWriteDirect   = "write:direct"
	capabilityMergeSelf     = "merge:self"
	capabilityPublishPublic = "publish:public"
)

var allowedCapabilities = []string{
	capabilityRead,
	capabilityProposeABox,
	capabilityProposeTBox,
	capabilityMRCreate,
}

var deniedCapabilities = []string{
	capabilityWriteDirect,
	capabilityMergeSelf,
	capabilityPublishPublic,
}

func isKnownCapability(scope string) bool {
	for _, candidate := range allowedCapabilities {
		if candidate == scope {
			return true
		}
	}
	for _, candidate := range deniedCapabilities {
		if candidate == scope {
			return true
		}
	}
	return false
}

type tokenClaims struct {
	UserID       string `json:"user_id"`
	Sub          string `json:"sub"`
	TenantID     string `json:"tenant_id"`
	VedoClientID string `json:"vedo_client_id"`
	ClientIDRaw  string `json:"client_id"`
	AZP          string `json:"azp"`
	// ClientID is the resolved, sanitized client identity (never decoded
	// directly): vedo_client_id → client_id → azp → user_id → sub.
	ClientID     string   `json:"-"`
	Capabilities []string `json:"vedo_capabilities"`
	Scope        string   `json:"scope"`
	RealmAccess  struct {
		Roles []string `json:"roles"`
	} `json:"realm_access"`
	Roles []string `json:"roles"`
}

// sanitizeClientID mirrors the API Gateway normalization so branch namespace
// checks compare identical identifiers.
func sanitizeClientID(value string) string {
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

func resolveClientID(claims *tokenClaims) string {
	for _, candidate := range []string{claims.VedoClientID, claims.ClientIDRaw, claims.AZP, claims.UserID, claims.Sub} {
		if sanitized := sanitizeClientID(candidate); sanitized != "" {
			return sanitized
		}
	}
	return ""
}

func parseTokenClaims(token string) tokenClaims {
	var claims tokenClaims
	parts := strings.Split(token, ".")
	if len(parts) < 2 {
		return claims
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return claims
	}
	_ = json.Unmarshal(payload, &claims)
	if claims.UserID == "" {
		claims.UserID = claims.Sub
	}
	claims.ClientID = resolveClientID(&claims)
	return claims
}

func (c tokenClaims) capabilities() []string {
	seen := make(map[string]bool)
	out := make([]string, 0, len(c.Capabilities))
	add := func(value string) {
		value = strings.TrimSpace(value)
		if value == "" || seen[value] {
			return
		}
		seen[value] = true
		out = append(out, value)
	}
	for _, cap := range c.Capabilities {
		add(cap)
	}
	for _, scope := range strings.Fields(c.Scope) {
		// Only capability-registry scopes from the OAuth2 scope claim count;
		// human OIDC scopes (openid profile email) must not classify a human
		// token as a machine principal.
		if isKnownCapability(scope) {
			add(scope)
		}
	}
	return out
}

// effectiveCapabilities returns only grantable machine scopes.
func (c tokenClaims) effectiveCapabilities() []string {
	out := make([]string, 0)
	for _, scope := range c.capabilities() {
		for _, allowed := range allowedCapabilities {
			if scope == allowed {
				out = append(out, scope)
				break
			}
		}
	}
	return out
}

// findDeniedCapability returns the first explicitly denied scope present.
func (c tokenClaims) findDeniedCapability() (string, bool) {
	for _, scope := range c.capabilities() {
		for _, denied := range deniedCapabilities {
			if scope == denied {
				return scope, true
			}
		}
	}
	return "", false
}

// isHuman reports whether the token carries no capability claims at all.
// Human principals are governed by the gateway's role-based authorization.
func (c tokenClaims) isHuman() bool {
	return len(c.capabilities()) == 0
}

func (c tokenClaims) hasCapability(scope string) bool {
	for _, candidate := range c.effectiveCapabilities() {
		if candidate == scope {
			return true
		}
	}
	return false
}

func (c tokenClaims) hasAnyCapability(scopes ...string) bool {
	for _, scope := range scopes {
		if c.hasCapability(scope) {
			return true
		}
	}
	return false
}

// requiredScopesForTool resolves the capability requirement for one tool call.
// allOf must all be present; when anyOf is non-empty at least one must be.
// known=false means the tool is unknown (executor returns TOOL_NOT_FOUND).
func requiredScopesForTool(toolName string, args map[string]any) (allOf []string, anyOf []string, known bool) {
	switch toolName {
	case "create_sandbox":
		return nil, []string{capabilityProposeABox, capabilityProposeTBox}, true
	case "create_proposal":
		entityType := argString(args, "entity_type")
		if entityType == "class" || entityType == "property" {
			return []string{capabilityProposeTBox}, nil, true
		}
		return []string{capabilityProposeABox}, nil, true
	case "create_merge_request":
		return []string{capabilityMRCreate}, nil, true
	case "list_groups", "list_projects", "get_project", "list_classes", "get_class",
		"list_properties", "get_property", "search_ontology", "find_class", "find_property",
		"get_neighborhood", "get_fragment", "list_individuals", "get_individual",
		"get_commit_history", "get_semantic_diff", "introspect_ontology", "check_proposal",
		"validate_rule", "run_sparql_readonly":
		return []string{capabilityRead}, nil, true
	default:
		return nil, nil, false
	}
}

func (c tokenClaims) satisfies(allOf, anyOf []string) bool {
	for _, scope := range allOf {
		if !c.hasCapability(scope) {
			return false
		}
	}
	if len(anyOf) > 0 && !c.hasAnyCapability(anyOf...) {
		return false
	}
	return true
}
