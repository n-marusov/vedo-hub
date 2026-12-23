package capability

import "testing"

// Validates: US-agent.autonomy.define-boundaries
// Validates: ADR-DES.SECURITY.agent-autonomy-boundary

func TestGrant_AllowedScopes_PersistsAndChecks(t *testing.T) {
	// given: an empty capability store
	store := NewStore()

	// when: read and propose:abox are granted to an agent for a project
	principal, err := store.Grant("agent-1", "proj-1", "tenant-1", []string{ScopeRead, ScopeProposeABox})

	// then: the grant is persisted and checked per project
	if err != nil {
		t.Fatalf("grant failed: %v", err)
	}
	if len(principal.Scopes) != 2 {
		t.Errorf("scopes = %v, want 2", principal.Scopes)
	}
	if allowed, reason := store.Check("agent-1", ScopeRead, "proj-1"); !allowed {
		t.Errorf("read check denied: %s", reason)
	}
	if allowed, _ := store.Check("agent-1", ScopeRead, "proj-2"); allowed {
		t.Errorf("read check allowed for foreign project")
	}
	if allowed, _ := store.Check("agent-1", ScopeMRCreate, "proj-1"); allowed {
		t.Errorf("ungranted mr:create allowed")
	}
}

func TestGrant_DeniedOrUnknownScope_IsRejected(t *testing.T) {
	// given: an empty capability store
	store := NewStore()

	// when: denied and unknown scopes are granted
	for _, scope := range []string{DeniedWriteDirect, DeniedMergeSelf, DeniedPublishPublic, "unknown:scope"} {
		// then: the grant is rejected and never persisted
		if _, err := store.Grant("agent-2", "proj-1", "tenant-1", []string{scope}); err == nil {
			t.Errorf("grant of %q should be rejected", scope)
		}
	}
	if allowed, _ := store.Check("agent-2", DeniedWriteDirect, "proj-1"); allowed {
		t.Errorf("denied scope must never be allowed")
	}
}
