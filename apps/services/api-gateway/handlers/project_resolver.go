// @ctx: Project identifier resolution helpers (UUID, slug, paired ontology id).
package handlers

import (
	"regexp"
	"strings"

	authv1 "vedo-core/src/services/shared/proto/auth/v1"
)

var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// classifyProjectIdentifier returns "uuid" or "slug" for log-safe diagnostics
// without exposing the raw identifier value at INFO level.
func classifyProjectIdentifier(raw string) string {
	if uuidPattern.MatchString(strings.TrimSpace(raw)) {
		return "uuid"
	}
	return "slug"
}

// matchProjectScope resolves a raw path identifier against caller-visible
// project scopes. Precedence: exact project id, paired ontology id, slug, name.
// Returns the matched scope so callers can read both project and ontology ids.
func matchProjectScope(projects []*authv1.Scope, raw string) (*authv1.Scope, bool) {
	needle := strings.TrimSpace(raw)
	if needle == "" {
		return nil, false
	}
	for _, p := range projects {
		if p != nil && p.GetId() == needle {
			return p, true
		}
	}
	for _, p := range projects {
		if p != nil && p.GetOntologyId() != "" && p.GetOntologyId() == needle {
			return p, true
		}
	}
	for _, p := range projects {
		if p != nil && p.GetSlug() != "" && strings.EqualFold(p.GetSlug(), needle) {
			return p, true
		}
	}
	for _, p := range projects {
		if p != nil && p.GetName() != "" && strings.EqualFold(p.GetName(), needle) {
			return p, true
		}
	}
	return nil, false
}

// matchProjectIdentifier resolves a raw path identifier against caller-visible
// project scopes. Precedence: exact project id, paired ontology id, slug.
// Returns the canonical project id and whether a match was found.
func matchProjectIdentifier(projects []*authv1.Scope, raw string) (string, bool) {
	scope, ok := matchProjectScope(projects, raw)
	if !ok || scope == nil {
		return "", false
	}
	return scope.GetId(), true
}
