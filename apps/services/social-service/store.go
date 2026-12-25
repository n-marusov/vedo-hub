// @hlv:artifact social-store implements ADR-DES.INFRA.publishing-extension
// @ctx: In-memory social metadata store matching the social-service migration
// (stars, issues, profiles, sponsorships, commissions). DOI and release
// metadata are NOT stored here — publisher-service owns them.
package main

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"
)

type Issue struct {
	ID         string `json:"id"`
	ProjectID  string `json:"project_id"`
	AuthorID   string `json:"author_id"`
	Title      string `json:"title"`
	Body       string `json:"body"`
	TemplateID string `json:"template_id,omitempty"`
	Status     string `json:"status"`
	CreatedAt  string `json:"created_at"`
	UpdatedAt  string `json:"updated_at"`
}

type IssueTemplate struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Body        string `json:"body"`
}

type PublicProfile struct {
	Handle       string `json:"handle"`
	DisplayName  string `json:"display_name"`
	Bio          string `json:"bio"`
	AvatarURL    string `json:"avatar_url"`
	Rating       string `json:"rating"`
	ForkCount    int    `json:"fork_count"`
	Contribution int    `json:"contribution_count"`
}

type PublishedOntology struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Description  string `json:"description"`
	Visibility   string `json:"visibility"`
	ReleaseCount int    `json:"release_count"`
}

type SponsorshipTier struct {
	ID     string `json:"id"`
	Label  string `json:"label"`
	Amount string `json:"amount"`
	Minor  int64  `json:"amount_minor"`
}

type Sponsorship struct {
	ID        string `json:"id"`
	Handle    string `json:"handle"`
	SponsorID string `json:"sponsor_id"`
	TierID    string `json:"tier_id"`
	Amount    string `json:"amount"`
	Status    string `json:"status"`
	CreatedAt string `json:"created_at"`
}

type Commission struct {
	ID          string `json:"id"`
	OwnerID     string `json:"owner_id"`
	ProjectID   string `json:"project_id"`
	Title       string `json:"title"`
	Amount      string `json:"amount"`
	AmountMinor int64  `json:"amount_minor"`
	Status      string `json:"status"`
	Date        string `json:"date"`
}

type Payout struct {
	ID           string `json:"id"`
	CommissionID string `json:"commission_id"`
	OwnerID      string `json:"owner_id"`
	Amount       string `json:"amount"`
	Status       string `json:"status"`
	RequestedAt  string `json:"requested_at"`
}

type Store struct {
	mu           sync.RWMutex
	stars        map[string]map[string]bool
	issues       map[string]*Issue
	profiles     map[string]*PublicProfile
	ontologies   map[string][]PublishedOntology
	tiers        map[string][]SponsorshipTier
	sponsorships map[string]*Sponsorship
	commissions  map[string]*Commission
	payouts      map[string]*Payout
}

func NewStore() *Store {
	s := &Store{
		stars:        make(map[string]map[string]bool),
		issues:       make(map[string]*Issue),
		profiles:     make(map[string]*PublicProfile),
		ontologies:   make(map[string][]PublishedOntology),
		tiers:        make(map[string][]SponsorshipTier),
		sponsorships: make(map[string]*Sponsorship),
		commissions:  make(map[string]*Commission),
		payouts:      make(map[string]*Payout),
	}
	s.seed()
	return s
}

func (s *Store) seed() {
	s.profiles["alice"] = &PublicProfile{
		Handle: "alice", DisplayName: "Alice Researcher", Bio: "Knowledge engineer",
		Rating: "4.80", ForkCount: 12, Contribution: 48,
	}
	s.profiles["bob"] = &PublicProfile{
		Handle: "bob", DisplayName: "Bob Analyst", Bio: "Business analyst",
		Rating: "4.40", ForkCount: 3, Contribution: 11,
	}
	s.profiles["user-123"] = &PublicProfile{
		Handle: "user-123", DisplayName: "VEDO Owner", Bio: "Platform maintainer",
		Rating: "5.00", ForkCount: 0, Contribution: 64,
	}
	s.ontologies["alice"] = []PublishedOntology{
		{ID: "demo-product", Name: "Product Ontology", Description: "Products and categories", Visibility: "public", ReleaseCount: 2},
	}
	s.ontologies["bob"] = []PublishedOntology{
		{ID: "demo-process", Name: "Process Ontology", Description: "Processes and activities", Visibility: "public", ReleaseCount: 1},
	}
	for _, handle := range []string{"alice", "bob"} {
		s.tiers[handle] = []SponsorshipTier{
			{ID: "coffee", Label: "Coffee", Amount: "$5", Minor: 500},
			{ID: "supporter", Label: "Supporter", Amount: "$25", Minor: 2500},
		}
	}
	s.commissions["com-alice-1"] = &Commission{
		ID: "com-alice-1", OwnerID: "alice", ProjectID: "demo-product",
		Title: "Ontology consulting", Amount: "$120", AmountMinor: 12000,
		Status: "available", Date: "2026-12-01",
	}
	s.commissions["com-user-123-1"] = &Commission{
		ID: "com-user-123-1", OwnerID: "user-123", ProjectID: "vedo-hub-domain",
		Title: "Domain model review", Amount: "$240", AmountMinor: 24000,
		Status: "available", Date: "2026-12-10",
	}
	s.sponsorships["sponsor-seeded-1"] = &Sponsorship{
		ID: "sponsor-seeded-1", Handle: "alice", SponsorID: "user-123",
		TierID: "supporter", Amount: "$25", Status: "pending",
		CreatedAt: "2026-12-01T10:00:00Z",
	}
}

func randomID(prefix string) string {
	buf := make([]byte, 10)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Sprintf("%s-%d", prefix, time.Now().UnixNano())
	}
	return prefix + "-" + hex.EncodeToString(buf)
}

func (s *Store) Star(projectID, userID string) (bool, int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stars[projectID] == nil {
		s.stars[projectID] = make(map[string]bool)
	}
	s.stars[projectID][userID] = true
	return true, len(s.stars[projectID])
}

func (s *Store) Unstar(projectID, userID string) (bool, int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stars[projectID] != nil {
		delete(s.stars[projectID], userID)
	}
	return false, len(s.stars[projectID])
}

func (s *Store) StarState(projectID, userID string) (bool, int) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	set := s.stars[projectID]
	return set != nil && set[userID], len(set)
}

func (s *Store) CreateIssue(projectID, authorID, title, body, templateID string) *Issue {
	now := time.Now().UTC().Format(time.RFC3339)
	issue := &Issue{
		ID: randomID("issue"), ProjectID: projectID, AuthorID: authorID,
		Title: strings.TrimSpace(title), Body: body, TemplateID: templateID,
		Status: "open", CreatedAt: now, UpdatedAt: now,
	}
	s.mu.Lock()
	s.issues[issue.ID] = issue
	s.mu.Unlock()
	return issue
}

func (s *Store) ListIssues(projectID, status string) []Issue {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Issue, 0)
	for _, issue := range s.issues {
		if issue.ProjectID != projectID {
			continue
		}
		if status != "" && issue.Status != status {
			continue
		}
		out = append(out, *issue)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

func (s *Store) GetIssue(projectID, issueID string) (*Issue, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	issue, ok := s.issues[issueID]
	if !ok || issue.ProjectID != projectID {
		return nil, false
	}
	copied := *issue
	return &copied, true
}

func (s *Store) IssueTemplates() []IssueTemplate {
	return []IssueTemplate{
		{ID: "bug", Name: "Bug report", Description: "Report incorrect ontology content", Body: "Describe the incorrect behavior"},
		{ID: "feature", Name: "Feature request", Description: "Suggest a new ontology capability", Body: "Describe the desired capability"},
		{ID: "question", Name: "Question", Description: "Ask about the ontology", Body: "Ask your question"},
	}
}

func (s *Store) PublicProfile(handle string) (*PublicProfile, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	profile, ok := s.profiles[handle]
	if !ok {
		return nil, false
	}
	copied := *profile
	return &copied, true
}

func (s *Store) PublicOntologies(handle string) ([]PublishedOntology, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if _, ok := s.profiles[handle]; !ok {
		return nil, false
	}
	list := s.ontologies[handle]
	out := make([]PublishedOntology, 0, len(list))
	for _, o := range list {
		if o.Visibility == "public" {
			out = append(out, o)
		}
	}
	return out, true
}

func (s *Store) Tiers(handle string) ([]SponsorshipTier, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if _, ok := s.profiles[handle]; !ok {
		return nil, false
	}
	list := s.tiers[handle]
	out := make([]SponsorshipTier, len(list))
	copy(out, list)
	return out, true
}

func (s *Store) CreateSponsorship(handle, sponsorID, tierID string) (*Sponsorship, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.profiles[handle]; !ok {
		return nil, "NOT_FOUND"
	}
	var tier *SponsorshipTier
	for i := range s.tiers[handle] {
		if s.tiers[handle][i].ID == tierID {
			tier = &s.tiers[handle][i]
			break
		}
	}
	if tier == nil {
		return nil, "INVALID_TIER"
	}
	sponsorship := &Sponsorship{
		ID: randomID("sponsor"), Handle: handle, SponsorID: sponsorID,
		TierID: tier.ID, Amount: tier.Amount, Status: "pending",
		CreatedAt: time.Now().UTC().Format(time.RFC3339),
	}
	s.sponsorships[sponsorship.ID] = sponsorship
	copied := *sponsorship
	return &copied, ""
}

func (s *Store) ListCommissions(ownerID string) []Commission {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Commission, 0)
	for _, commission := range s.commissions {
		if commission.OwnerID == ownerID {
			out = append(out, *commission)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// RequestPayout enforces owner-scoped access (IDOR protection) and available status.
func (s *Store) RequestPayout(commissionID, ownerID string) (*Payout, int, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	commission, ok := s.commissions[commissionID]
	if !ok {
		return nil, 404, "NOT_FOUND"
	}
	if commission.OwnerID != ownerID {
		return nil, 403, "FORBIDDEN_NOT_OWNER"
	}
	if commission.Status != "available" {
		return nil, 409, "PAYOUT_NOT_AVAILABLE"
	}
	commission.Status = "pending"
	payout := &Payout{
		ID: randomID("payout"), CommissionID: commission.ID, OwnerID: ownerID,
		Amount: commission.Amount, Status: "requested",
		RequestedAt: time.Now().UTC().Format(time.RFC3339),
	}
	s.payouts[payout.ID] = payout
	copied := *payout
	return &copied, 0, ""
}
