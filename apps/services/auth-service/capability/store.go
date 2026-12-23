// Package capability implements machine principal capability scopes for the
// auth-service (ADR-DES.SECURITY.agent-autonomy-boundary).
package capability

import (
	"errors"
	"strings"
	"sync"
	"time"
)

const (
	ScopeRead        = "read"
	ScopeProposeABox = "propose:abox"
	ScopeProposeTBox = "propose:tbox"
	ScopeMRCreate    = "mr:create"

	DeniedWriteDirect   = "write:direct"
	DeniedMergeSelf     = "merge:self"
	DeniedPublishPublic = "publish:public"
)

// AllowedScopes returns the grantable machine capability scopes.
func AllowedScopes() []string {
	return []string{ScopeRead, ScopeProposeABox, ScopeProposeTBox, ScopeMRCreate}
}

// DeniedScopes returns scopes that can never be granted to a machine principal.
func DeniedScopes() []string {
	return []string{DeniedWriteDirect, DeniedMergeSelf, DeniedPublishPublic}
}

func isAllowed(scope string) bool {
	for _, allowed := range AllowedScopes() {
		if allowed == scope {
			return true
		}
	}
	return false
}

func isDenied(scope string) bool {
	for _, denied := range DeniedScopes() {
		if denied == scope {
			return true
		}
	}
	return false
}

// MachinePrincipal is a service account/client with capability scopes.
type MachinePrincipal struct {
	ClientID         string
	ServiceAccountID string
	TenantID         string
	ProjectID        string
	Scopes           map[string]bool
	Active           bool
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

// Store persists machine principals and their scope grants in memory.
type Store struct {
	mu         sync.RWMutex
	principals map[string]*MachinePrincipal
}

func NewStore() *Store {
	return &Store{principals: make(map[string]*MachinePrincipal)}
}

// EnsurePrincipal returns an existing principal or creates an active one.
func (s *Store) EnsurePrincipal(clientID, tenantID string) *MachinePrincipal {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.principals[clientID]
	if !ok {
		now := time.Now().UTC()
		p = &MachinePrincipal{
			ClientID:  clientID,
			TenantID:  tenantID,
			Scopes:    make(map[string]bool),
			Active:    true,
			CreatedAt: now,
			UpdatedAt: now,
		}
		s.principals[clientID] = p
	}
	return p
}

// Get returns a copy of the principal.
func (s *Store) Get(clientID string) (MachinePrincipal, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	p, ok := s.principals[clientID]
	if !ok {
		return MachinePrincipal{}, false
	}
	copied := *p
	copied.Scopes = make(map[string]bool, len(p.Scopes))
	for scope, granted := range p.Scopes {
		copied.Scopes[scope] = granted
	}
	return copied, true
}

// Grant grants scopes to a principal. Denied or unknown scopes are rejected.
func (s *Store) Grant(clientID, projectID, tenantID string, scopes []string) (MachinePrincipal, error) {
	for _, scope := range scopes {
		scope = strings.TrimSpace(scope)
		if isDenied(scope) {
			return MachinePrincipal{}, errors.New("capability scope '" + scope + "' is explicitly denied")
		}
		if !isAllowed(scope) {
			return MachinePrincipal{}, errors.New("unknown capability scope '" + scope + "'")
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.principals[clientID]
	if !ok {
		p = &MachinePrincipal{
			ClientID:  clientID,
			TenantID:  tenantID,
			Scopes:    make(map[string]bool),
			Active:    true,
			CreatedAt: time.Now().UTC(),
		}
		s.principals[clientID] = p
	}
	if projectID != "" {
		p.ProjectID = projectID
	}
	for _, scope := range scopes {
		p.Scopes[strings.TrimSpace(scope)] = true
	}
	p.UpdatedAt = time.Now().UTC()
	copied := *p
	copied.Scopes = make(map[string]bool, len(p.Scopes))
	for scope, granted := range p.Scopes {
		copied.Scopes[scope] = granted
	}
	return copied, nil
}

// Check reports whether a principal is allowed to use a scope.
func (s *Store) Check(clientID, scope, projectID string) (bool, string) {
	if isDenied(scope) {
		return false, "capability scope is explicitly denied for machine principals"
	}
	if !isAllowed(scope) {
		return false, "unknown capability scope"
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	p, ok := s.principals[clientID]
	if !ok || !p.Active {
		return false, "machine principal is not active"
	}
	if projectID != "" && p.ProjectID != "" && p.ProjectID != projectID {
		return false, "capability scope is not granted for this project"
	}
	if !p.Scopes[scope] {
		return false, "capability scope is not granted"
	}
	return true, ""
}
