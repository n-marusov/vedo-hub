// @ctx: JWT claim extraction for MCP capability gating.
// The token signature is verified by the API Gateway on every upstream call;
// the MCP server only decodes the payload to reject obvious capability
// violations early and to attribute audit records to a user.
package main

import (
	"encoding/base64"
	"encoding/json"
	"strings"
)

type tokenClaims struct {
	UserID       string   `json:"user_id"`
	Sub          string   `json:"sub"`
	TenantID     string   `json:"tenant_id"`
	ClientID     string   `json:"azp"`
	Capabilities []string `json:"vedo_capabilities"`
	Scope        string   `json:"scope"`
	RealmAccess  struct {
		Roles []string `json:"roles"`
	} `json:"realm_access"`
	Roles []string `json:"roles"`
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
		add(scope)
	}
	return out
}

// hasReadCapability reports whether the token may call read tools. Tokens
// without any capability scopes belong to human principals and are allowed
// through to the gateway's role-based authorization.
func (c tokenClaims) hasReadCapability() bool {
	caps := c.capabilities()
	if len(caps) == 0 {
		return true
	}
	for _, cap := range caps {
		if cap == "read" {
			return true
		}
	}
	return false
}
