package main

import (
	"context"
	"sort"
	"strings"
	"sync"
	"time"
)

// memoryStore is a test-only SocialStore implementation. Production code uses
// the PostgreSQL-backed Store; unit tests run without a database.
type memoryStore struct {
	mu           sync.RWMutex
	stars        map[string]map[string]bool
	issues       map[string]*Issue
	profiles     map[string]*PublicProfile
	ontologies   map[string][]PublishedOntology
	tiers        map[string][]SponsorshipTier
	sponsorships map[string]*Sponsorship
	commissions  map[string]*Commission
	payouts      map[string]*Payout
	failWith     error
}

const (
	testProjectID   = "11111111-1111-4111-8111-111111111111"
	testOntologyID  = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	testProjectID2  = "22222222-2222-4222-8222-222222222222"
	testOntologyID2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
)

func newMemoryStore() *memoryStore {
	store := &memoryStore{
		stars:        make(map[string]map[string]bool),
		issues:       make(map[string]*Issue),
		profiles:     make(map[string]*PublicProfile),
		ontologies:   make(map[string][]PublishedOntology),
		tiers:        make(map[string][]SponsorshipTier),
		sponsorships: make(map[string]*Sponsorship),
		commissions:  make(map[string]*Commission),
		payouts:      make(map[string]*Payout),
	}
	store.profiles["alice"] = &PublicProfile{
		Handle: "alice", DisplayName: "Alice Researcher", Bio: "Knowledge engineer",
		Rating: "4.80", ForkCount: 12, Contribution: 48,
	}
	store.profiles["bob"] = &PublicProfile{
		Handle: "bob", DisplayName: "Bob Analyst", Bio: "Business analyst",
		Rating: "4.40", ForkCount: 3, Contribution: 11,
	}
	store.profiles["user-123"] = &PublicProfile{
		Handle: "user-123", DisplayName: "VEDO Owner", Bio: "Platform maintainer",
		Rating: "5.00", ForkCount: 0, Contribution: 64,
	}
	store.ontologies["alice"] = []PublishedOntology{
		{
			ID: testProjectID, ProjectID: testProjectID, OntologyID: testOntologyID,
			Name: "Product", Description: "Products and categories",
			Visibility: "public", ReleaseCount: 2,
		},
	}
	for _, handle := range []string{"alice", "bob"} {
		store.tiers[handle] = []SponsorshipTier{
			{ID: "coffee", Label: "Coffee", Amount: "$5", Minor: 500},
			{ID: "supporter", Label: "Supporter", Amount: "$25", Minor: 2500},
		}
	}
	store.commissions["com-alice-1"] = &Commission{
		ID: "com-alice-1", OwnerID: "alice", Title: "Ontology consulting",
		Amount: "$120", AmountMinor: 12000, Status: "available", Date: "2026-12-01",
	}
	store.commissions["com-user-123-1"] = &Commission{
		ID: "com-user-123-1", OwnerID: "user-123", Title: "Domain model review",
		Amount: "$240", AmountMinor: 24000, Status: "available", Date: "2026-12-10",
	}
	store.sponsorships["sponsor-seeded-1"] = &Sponsorship{
		ID: "sponsor-seeded-1", Handle: "alice", SponsorID: "user-123",
		TierID: "supporter", Amount: "$25", Status: "pending", CreatedAt: "2026-12-01T10:00:00Z",
	}
	return store
}

func (m *memoryStore) fail(op, entityID string) error {
	if m.failWith == nil {
		return nil
	}
	storeError(op, entityID, m.failWith)
	return m.failWith
}

func (m *memoryStore) Star(_ context.Context, projectID, userID string) (bool, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.fail("star", projectID); err != nil {
		return false, 0, err
	}
	if m.stars[projectID] == nil {
		m.stars[projectID] = make(map[string]bool)
	}
	m.stars[projectID][userID] = true
	return true, len(m.stars[projectID]), nil
}

func (m *memoryStore) Unstar(_ context.Context, projectID, userID string) (bool, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.fail("unstar", projectID); err != nil {
		return false, 0, err
	}
	if m.stars[projectID] != nil {
		delete(m.stars[projectID], userID)
	}
	return false, len(m.stars[projectID]), nil
}

func (m *memoryStore) StarState(_ context.Context, projectID, userID string) (bool, int, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if err := m.fail("star_state", projectID); err != nil {
		return false, 0, err
	}
	set := m.stars[projectID]
	return set != nil && set[userID], len(set), nil
}

func (m *memoryStore) CreateIssue(_ context.Context, projectID, authorID, title, body, templateID string) (*Issue, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now().UTC().Format(time.RFC3339)
	issue := &Issue{
		ID: randomID("issue"), ProjectID: projectID, AuthorID: authorID,
		Title: strings.TrimSpace(title), Body: body, TemplateID: templateID,
		Status: "open", CreatedAt: now, UpdatedAt: now,
	}
	if err := m.fail("create_issue", issue.ID); err != nil {
		return nil, err
	}
	m.issues[issue.ID] = issue
	copied := *issue
	return &copied, nil
}

func (m *memoryStore) ListIssues(_ context.Context, projectID, status string) ([]Issue, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if err := m.fail("list_issues", projectID); err != nil {
		return nil, err
	}
	out := make([]Issue, 0)
	for _, issue := range m.issues {
		if issue.ProjectID != projectID {
			continue
		}
		if status != "" && issue.Status != status {
			continue
		}
		out = append(out, *issue)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out, nil
}

func (m *memoryStore) GetIssue(_ context.Context, projectID, issueID string) (*Issue, bool, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if err := m.fail("get_issue", issueID); err != nil {
		return nil, false, err
	}
	issue, ok := m.issues[issueID]
	if !ok || issue.ProjectID != projectID {
		return nil, false, nil
	}
	copied := *issue
	return &copied, true, nil
}

func (m *memoryStore) IssueTemplates() []IssueTemplate {
	return []IssueTemplate{
		{ID: "bug", Name: "Bug report", Description: "Report incorrect ontology content", Body: "Describe the incorrect behavior"},
		{ID: "feature", Name: "Feature request", Description: "Suggest a new ontology capability", Body: "Describe the desired capability"},
		{ID: "question", Name: "Question", Description: "Ask about the ontology", Body: "Ask your question"},
	}
}

func (m *memoryStore) PublicProfile(_ context.Context, handle string) (*PublicProfile, bool, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if err := m.fail("public_profile", handle); err != nil {
		return nil, false, err
	}
	profile, ok := m.profiles[handle]
	if !ok {
		return nil, false, nil
	}
	copied := *profile
	return &copied, true, nil
}

func (m *memoryStore) PublicOntologies(_ context.Context, handle string) ([]PublishedOntology, bool, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if err := m.fail("public_ontologies", handle); err != nil {
		return nil, false, err
	}
	if _, ok := m.profiles[handle]; !ok {
		return nil, false, nil
	}
	out := make([]PublishedOntology, 0)
	for _, ontology := range m.ontologies[handle] {
		if ontology.Visibility == "public" {
			out = append(out, ontology)
		}
	}
	return out, true, nil
}

func (m *memoryStore) UpsertAuthorOntology(_ context.Context, handle string, link AuthorOntologyLink) (*PublishedOntology, string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.fail("upsert_author_ontology", handle); err != nil {
		return nil, "", err
	}
	if _, ok := m.profiles[handle]; !ok {
		return nil, codeNotFound, nil
	}
	if link.Visibility == "" {
		link.Visibility = "public"
	}
	ontology := PublishedOntology{
		ID: link.ProjectID, ProjectID: link.ProjectID, OntologyID: link.OntologyID,
		Name: link.Name, Description: link.Description,
		Visibility: link.Visibility, ReleaseCount: link.ReleaseCount,
	}
	list := m.ontologies[handle]
	replaced := false
	for i := range list {
		if list[i].ProjectID == link.ProjectID {
			list[i] = ontology
			replaced = true
			break
		}
	}
	if !replaced {
		list = append(list, ontology)
	}
	m.ontologies[handle] = list
	copied := ontology
	return &copied, "", nil
}

func (m *memoryStore) Tiers(_ context.Context, handle string) ([]SponsorshipTier, bool, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if err := m.fail("list_tiers", handle); err != nil {
		return nil, false, err
	}
	if _, ok := m.profiles[handle]; !ok {
		return nil, false, nil
	}
	list := m.tiers[handle]
	out := make([]SponsorshipTier, len(list))
	copy(out, list)
	return out, true, nil
}

func (m *memoryStore) CreateSponsorship(_ context.Context, handle, sponsorID, tierID string) (*Sponsorship, string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.fail("create_sponsorship", handle); err != nil {
		return nil, "", err
	}
	if _, ok := m.profiles[handle]; !ok {
		return nil, codeNotFound, nil
	}
	var tier *SponsorshipTier
	for i := range m.tiers[handle] {
		if m.tiers[handle][i].ID == tierID {
			tier = &m.tiers[handle][i]
			break
		}
	}
	if tier == nil {
		return nil, codeInvalidTier, nil
	}
	sponsorship := &Sponsorship{
		ID: randomID("sponsor"), Handle: handle, SponsorID: sponsorID,
		TierID: tier.ID, Amount: tier.Amount, Status: "pending",
		CreatedAt: time.Now().UTC().Format(time.RFC3339),
	}
	m.sponsorships[sponsorship.ID] = sponsorship
	copied := *sponsorship
	return &copied, "", nil
}

func (m *memoryStore) ListCommissions(_ context.Context, ownerID string) ([]Commission, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if err := m.fail("list_commissions", ownerID); err != nil {
		return nil, err
	}
	out := make([]Commission, 0)
	for _, commission := range m.commissions {
		if commission.OwnerID == ownerID {
			out = append(out, *commission)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *memoryStore) RequestPayout(_ context.Context, commissionID, ownerID string) (*Payout, int, string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.fail("request_payout", commissionID); err != nil {
		return nil, 0, "", err
	}
	commission, ok := m.commissions[commissionID]
	if !ok {
		return nil, 404, codeNotFound, nil
	}
	if commission.OwnerID != ownerID {
		return nil, 403, codeForbiddenNotOwner, nil
	}
	if commission.Status != "available" {
		return nil, 409, codePayoutNotAvailable, nil
	}
	commission.Status = "pending"
	payout := &Payout{
		ID: randomID("payout"), CommissionID: commission.ID, OwnerID: ownerID,
		Amount: commission.Amount, Status: "requested",
		RequestedAt: time.Now().UTC().Format(time.RFC3339),
	}
	m.payouts[payout.ID] = payout
	copied := *payout
	return &copied, 0, "", nil
}
