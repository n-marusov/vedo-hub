// @hlv:artifact social-store implements ADR-DES.INFRA.publishing-extension
// @ctx: Social metadata models and store contract for social-service
// (stars, issues, public author profiles, author ontology links,
// sponsorships, commissions/payouts). DOI and release metadata are NOT stored
// here — publisher-service owns them.
package main

import "context"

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

// PublishedOntology describes an ontology linked to an author profile.
// ID mirrors ProjectID for backwards compatibility with existing clients;
// ProjectID/OntologyID are the real identifiers registered by the dev seed.
type PublishedOntology struct {
	ID           string `json:"id"`
	ProjectID    string `json:"project_id"`
	OntologyID   string `json:"ontology_id"`
	Name         string `json:"name"`
	Description  string `json:"description"`
	Visibility   string `json:"visibility"`
	ReleaseCount int    `json:"release_count"`
}

type AuthorOntologyLink struct {
	ProjectID    string
	OntologyID   string
	Name         string
	Description  string
	Visibility   string
	ReleaseCount int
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

// SocialStore is the persistence contract used by the HTTP handlers.
// Production uses the PostgreSQL-backed Store; tests use an in-memory fake.
type SocialStore interface {
	Star(ctx context.Context, projectID, userID string) (bool, int, error)
	Unstar(ctx context.Context, projectID, userID string) (bool, int, error)
	StarState(ctx context.Context, projectID, userID string) (bool, int, error)
	CreateIssue(ctx context.Context, projectID, authorID, title, body, templateID string) (*Issue, error)
	ListIssues(ctx context.Context, projectID, status string) ([]Issue, error)
	GetIssue(ctx context.Context, projectID, issueID string) (*Issue, bool, error)
	IssueTemplates() []IssueTemplate
	PublicProfile(ctx context.Context, handle string) (*PublicProfile, bool, error)
	PublicOntologies(ctx context.Context, handle string) ([]PublishedOntology, bool, error)
	UpsertAuthorOntology(ctx context.Context, handle string, link AuthorOntologyLink) (*PublishedOntology, string, error)
	Tiers(ctx context.Context, handle string) ([]SponsorshipTier, bool, error)
	CreateSponsorship(ctx context.Context, handle, sponsorID, tierID string) (*Sponsorship, string, error)
	ListCommissions(ctx context.Context, ownerID string) ([]Commission, error)
	RequestPayout(ctx context.Context, commissionID, ownerID string) (*Payout, int, string, error)
}
