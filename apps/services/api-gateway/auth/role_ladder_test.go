package auth

import "testing"

// Validates: BR-auth.role-ladder
// Validates: REQ-NFR-SECURITY.organization-access-model
func TestRoleWeight_ExplicitLadder_MapsExpectedWeights(t *testing.T) {
	// given: the GitLab-aligned role ladder from BR-auth.role-ladder
	ladder := map[string]int{
		"guest":      0,
		"viewer":     0,
		"reporter":   0,
		"editor":     1,
		"developer":  1,
		"reviewer":   1,
		"maintainer": 2,
		"owner":      3,
	}

	// when: each role is resolved through the effective-role helper
	for role, want := range ladder {
		got := resolveEffectiveRole([]string{role})

		// then: the explicit ladder weight is returned
		if got != want {
			t.Errorf("role %q: weight = %d, want %d", role, got, want)
		}
	}
}

// Validates: BR-auth.role-ladder
func TestResolveEffectiveRole_MixedCaseAndRealmRoles_ReturnsHighestWeight(t *testing.T) {
	// given: a Keycloak-style mixed-case role set
	roles := []string{"Guest", "Developer", "Maintainer"}

	// when: the effective role is resolved
	got := resolveEffectiveRole(roles)

	// then: the highest weight (Maintainer = 2) wins
	if got != 2 {
		t.Errorf("effective role weight = %d, want 2", got)
	}
}
