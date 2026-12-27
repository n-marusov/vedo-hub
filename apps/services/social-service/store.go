// @hlv:artifact social-store implements ADR-DES.INFRA.publishing-extension
// @ctx: PostgreSQL-backed social metadata store (stars, issues, profiles,
// author ontology links, sponsorships, commissions/payouts). DOI and release
// metadata are NOT stored here — publisher-service owns them.
package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"time"

	_ "github.com/lib/pq"
)

const (
	codeNotFound           = "NOT_FOUND"
	codeInvalidTier        = "INVALID_TIER"
	codeForbiddenNotOwner  = "FORBIDDEN_NOT_OWNER"
	codePayoutNotAvailable = "PAYOUT_NOT_AVAILABLE"

	storeQueryTimeout = 5 * time.Second
)

// Store is the PostgreSQL-backed SocialStore.
type Store struct {
	db *sql.DB
}

// NewStore connects to PostgreSQL, applies embedded migrations, and inserts
// static seed data idempotently.
func NewStore(databaseURL string) (*Store, error) {
	host, port, database := databaseTarget(databaseURL)
	slog.Info("social.store.connecting", "host", host, "port", port, "database", database)

	db, err := sql.Open("postgres", databaseURL)
	if err != nil {
		slog.Error("social.store.connect_failed", "operation", "connect", "entity_id", database, "error", err)
		return nil, fmt.Errorf("open database: %w", err)
	}
	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(5)
	db.SetConnMaxLifetime(5 * time.Minute)

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	if err := db.PingContext(ctx); err != nil {
		_ = db.Close()
		slog.Error("social.store.connect_failed", "operation", "ping", "entity_id", database, "error", err)
		return nil, fmt.Errorf("ping database: %w", err)
	}

	applied, err := runMigrations(ctx, db)
	if err != nil {
		_ = db.Close()
		return nil, err
	}

	if err := seedStaticData(ctx, db); err != nil {
		_ = db.Close()
		slog.Error("social.store.seed_failed", "operation", "seed", "entity_id", database, "error", err)
		return nil, fmt.Errorf("seed static data: %w", err)
	}

	slog.Info("social.store.ready",
		"host", host,
		"port", port,
		"database", database,
		"migrations_applied", applied,
	)
	return &Store{db: db}, nil
}

// Close releases the database pool.
func (s *Store) Close() error {
	return s.db.Close()
}

func databaseTarget(dsn string) (host, port, database string) {
	parsed, err := url.Parse(dsn)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return "unknown", "", "unknown"
	}
	return parsed.Hostname(), parsed.Port(), strings.TrimPrefix(parsed.Path, "/")
}

func storeError(operation, entityID string, err error) error {
	slog.Error("social.store.error", "operation", operation, "entity_id", entityID, "error", err)
	return err
}

func randomID(prefix string) string {
	buf := make([]byte, 10)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Sprintf("%s-%d", prefix, time.Now().UnixNano())
	}
	return prefix + "-" + hex.EncodeToString(buf)
}

func formatTimestamp(value time.Time) string {
	return value.UTC().Format(time.RFC3339)
}

// seedStaticData inserts the built-in dev content idempotently. Existing rows
// are preserved so persisted mutations (payout status, sponsorship status,
// profile edits) survive service restarts.
func seedStaticData(ctx context.Context, db *sql.DB) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin seed transaction: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	var inserted int64
	exec := func(query string, args ...any) error {
		res, err := tx.ExecContext(ctx, query, args...)
		if err != nil {
			return err
		}
		count, err := res.RowsAffected()
		if err != nil {
			return err
		}
		inserted += count
		return nil
	}

	profiles := []struct {
		handle, displayName, bio, rating string
		forkCount, contribution          int
	}{
		{"alice", "Alice Researcher", "Knowledge engineer", "4.80", 12, 48},
		{"bob", "Bob Analyst", "Business analyst", "4.40", 3, 11},
		{"user-123", "VEDO Owner", "Platform maintainer", "5.00", 0, 64},
	}
	for _, p := range profiles {
		if err := exec(`
			INSERT INTO author_profiles (handle, display_name, bio, rating, fork_count, contribution_count)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (handle) DO NOTHING`,
			p.handle, p.displayName, p.bio, p.rating, p.forkCount, p.contribution,
		); err != nil {
			return fmt.Errorf("seed profile %s: %w", p.handle, err)
		}
	}

	tiers := []struct {
		handle, id, label, amount string
		minor                     int64
	}{
		{"alice", "coffee", "Coffee", "$5", 500},
		{"alice", "supporter", "Supporter", "$25", 2500},
		{"bob", "coffee", "Coffee", "$5", 500},
		{"bob", "supporter", "Supporter", "$25", 2500},
	}
	for _, t := range tiers {
		if err := exec(`
			INSERT INTO sponsorship_tiers (handle, id, label, amount, amount_minor)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (handle, id) DO NOTHING`,
			t.handle, t.id, t.label, t.amount, t.minor,
		); err != nil {
			return fmt.Errorf("seed tier %s/%s: %w", t.handle, t.id, err)
		}
	}

	commissions := []struct {
		id, ownerID, title, amount string
		minor                      int64
		createdAt                  time.Time
	}{
		{"com-alice-1", "alice", "Ontology consulting", "$120", 12000, time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)},
		{"com-user-123-1", "user-123", "Domain model review", "$240", 24000, time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)},
	}
	for _, c := range commissions {
		if err := exec(`
			INSERT INTO commissions (id, owner_id, project_id, title, amount, amount_minor, status, created_at)
			VALUES ($1, $2, '', $3, $4, $5, 'available', $6)
			ON CONFLICT (id) DO NOTHING`,
			c.id, c.ownerID, c.title, c.amount, c.minor, c.createdAt,
		); err != nil {
			return fmt.Errorf("seed commission %s: %w", c.id, err)
		}
	}

	if err := exec(`
		INSERT INTO sponsorships (id, handle, sponsor_id, tier_id, amount, status, created_at)
		VALUES ($1, $2, $3, $4, $5, 'pending', $6)
		ON CONFLICT (id) DO NOTHING`,
		"sponsor-seeded-1", "alice", "user-123", "supporter", "$25",
		time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC),
	); err != nil {
		return fmt.Errorf("seed sponsorship: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit seed transaction: %w", err)
	}
	slog.Info("social.store.seed", "inserted_rows", inserted)
	return nil
}

func (s *Store) Star(ctx context.Context, projectID, userID string) (bool, int, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO stars (project_id, user_id) VALUES ($1, $2) ON CONFLICT (project_id, user_id) DO NOTHING`,
		projectID, userID,
	); err != nil {
		return false, 0, storeError("star", projectID, err)
	}
	count, err := s.starCount(ctx, projectID)
	if err != nil {
		return false, 0, err
	}
	slog.Debug("social.store.star", "project_id", projectID, "user_id", userID, "count", count)
	return true, count, nil
}

func (s *Store) Unstar(ctx context.Context, projectID, userID string) (bool, int, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	if _, err := s.db.ExecContext(ctx,
		`DELETE FROM stars WHERE project_id = $1 AND user_id = $2`, projectID, userID,
	); err != nil {
		return false, 0, storeError("unstar", projectID, err)
	}
	count, err := s.starCount(ctx, projectID)
	if err != nil {
		return false, 0, err
	}
	slog.Debug("social.store.unstar", "project_id", projectID, "user_id", userID, "count", count)
	return false, count, nil
}

func (s *Store) StarState(ctx context.Context, projectID, userID string) (bool, int, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	count, err := s.starCount(ctx, projectID)
	if err != nil {
		return false, 0, err
	}
	starred := false
	if userID != "" {
		if err := s.db.QueryRowContext(ctx,
			`SELECT EXISTS(SELECT 1 FROM stars WHERE project_id = $1 AND user_id = $2)`,
			projectID, userID,
		).Scan(&starred); err != nil {
			return false, 0, storeError("star_state", projectID, err)
		}
	}
	slog.Debug("social.store.star_state", "project_id", projectID, "user_id", userID, "starred", starred, "count", count)
	return starred, count, nil
}

func (s *Store) starCount(ctx context.Context, projectID string) (int, error) {
	var count int
	if err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM stars WHERE project_id = $1`, projectID,
	).Scan(&count); err != nil {
		return 0, storeError("star_count", projectID, err)
	}
	return count, nil
}

func (s *Store) CreateIssue(ctx context.Context, projectID, authorID, title, body, templateID string) (*Issue, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	now := time.Now().UTC()
	issue := &Issue{
		ID:         randomID("issue"),
		ProjectID:  projectID,
		AuthorID:   authorID,
		Title:      strings.TrimSpace(title),
		Body:       body,
		TemplateID: templateID,
		Status:     "open",
		CreatedAt:  formatTimestamp(now),
		UpdatedAt:  formatTimestamp(now),
	}
	if _, err := s.db.ExecContext(ctx, `
		INSERT INTO issues (id, project_id, author_id, title, body, template_id, status, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		issue.ID, issue.ProjectID, issue.AuthorID, issue.Title, issue.Body,
		issue.TemplateID, issue.Status, now, now,
	); err != nil {
		return nil, storeError("create_issue", issue.ID, err)
	}
	slog.Debug("social.store.issue_created", "issue_id", issue.ID, "project_id", projectID, "author_id", authorID)
	return issue, nil
}

func (s *Store) ListIssues(ctx context.Context, projectID, status string) ([]Issue, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	query := `SELECT id, project_id, author_id, title, body, template_id, status, created_at, updated_at
		FROM issues WHERE project_id = $1`
	args := []any{projectID}
	if status != "" {
		query += ` AND status = $2`
		args = append(args, status)
	}
	query += ` ORDER BY created_at DESC`

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, storeError("list_issues", projectID, err)
	}
	defer rows.Close()

	issues := make([]Issue, 0)
	for rows.Next() {
		var issue Issue
		var createdAt, updatedAt time.Time
		if err := rows.Scan(
			&issue.ID, &issue.ProjectID, &issue.AuthorID, &issue.Title, &issue.Body,
			&issue.TemplateID, &issue.Status, &createdAt, &updatedAt,
		); err != nil {
			return nil, storeError("list_issues_scan", projectID, err)
		}
		issue.CreatedAt = formatTimestamp(createdAt)
		issue.UpdatedAt = formatTimestamp(updatedAt)
		issues = append(issues, issue)
	}
	if err := rows.Err(); err != nil {
		return nil, storeError("list_issues_rows", projectID, err)
	}
	slog.Debug("social.store.issues_listed", "project_id", projectID, "status", status, "count", len(issues))
	return issues, nil
}

func (s *Store) GetIssue(ctx context.Context, projectID, issueID string) (*Issue, bool, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	var issue Issue
	var createdAt, updatedAt time.Time
	err := s.db.QueryRowContext(ctx, `
		SELECT id, project_id, author_id, title, body, template_id, status, created_at, updated_at
		FROM issues WHERE id = $1 AND project_id = $2`,
		issueID, projectID,
	).Scan(
		&issue.ID, &issue.ProjectID, &issue.AuthorID, &issue.Title, &issue.Body,
		&issue.TemplateID, &issue.Status, &createdAt, &updatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		slog.Debug("social.store.issue_missing", "project_id", projectID, "issue_id", issueID)
		return nil, false, nil
	}
	if err != nil {
		return nil, false, storeError("get_issue", issueID, err)
	}
	issue.CreatedAt = formatTimestamp(createdAt)
	issue.UpdatedAt = formatTimestamp(updatedAt)
	slog.Debug("social.store.issue_loaded", "project_id", projectID, "issue_id", issueID)
	return &issue, true, nil
}

func (s *Store) IssueTemplates() []IssueTemplate {
	return []IssueTemplate{
		{ID: "bug", Name: "Bug report", Description: "Report incorrect ontology content", Body: "Describe the incorrect behavior"},
		{ID: "feature", Name: "Feature request", Description: "Suggest a new ontology capability", Body: "Describe the desired capability"},
		{ID: "question", Name: "Question", Description: "Ask about the ontology", Body: "Ask your question"},
	}
}

func (s *Store) profileExists(ctx context.Context, handle string) (bool, error) {
	var exists bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM author_profiles WHERE handle = $1)`, handle,
	).Scan(&exists); err != nil {
		return false, storeError("profile_lookup", handle, err)
	}
	return exists, nil
}

func (s *Store) PublicProfile(ctx context.Context, handle string) (*PublicProfile, bool, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	var profile PublicProfile
	err := s.db.QueryRowContext(ctx, `
		SELECT handle, display_name, bio, avatar_url, rating::text, fork_count, contribution_count
		FROM author_profiles WHERE handle = $1`, handle,
	).Scan(
		&profile.Handle, &profile.DisplayName, &profile.Bio, &profile.AvatarURL,
		&profile.Rating, &profile.ForkCount, &profile.Contribution,
	)
	if errors.Is(err, sql.ErrNoRows) {
		slog.Debug("social.store.profile_missing", "handle", handle)
		return nil, false, nil
	}
	if err != nil {
		return nil, false, storeError("public_profile", handle, err)
	}
	slog.Debug("social.store.profile_loaded", "handle", handle)
	return &profile, true, nil
}

func (s *Store) PublicOntologies(ctx context.Context, handle string) ([]PublishedOntology, bool, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	exists, err := s.profileExists(ctx, handle)
	if err != nil {
		return nil, false, err
	}
	if !exists {
		slog.Debug("social.store.profile_missing", "handle", handle)
		return nil, false, nil
	}

	rows, err := s.db.QueryContext(ctx, `
		SELECT project_id, ontology_id, name, description, visibility, release_count
		FROM author_ontologies
		WHERE handle = $1 AND visibility = 'public'
		ORDER BY name, project_id`, handle,
	)
	if err != nil {
		return nil, false, storeError("public_ontologies", handle, err)
	}
	defer rows.Close()

	ontologies := make([]PublishedOntology, 0)
	for rows.Next() {
		var ontology PublishedOntology
		if err := rows.Scan(
			&ontology.ProjectID, &ontology.OntologyID, &ontology.Name,
			&ontology.Description, &ontology.Visibility, &ontology.ReleaseCount,
		); err != nil {
			return nil, false, storeError("public_ontologies_scan", handle, err)
		}
		ontology.ID = ontology.ProjectID
		ontologies = append(ontologies, ontology)
		slog.Debug("social.author_ontology.resolved",
			"handle", handle,
			"project_id", ontology.ProjectID,
			"ontology_id", ontology.OntologyID,
		)
	}
	if err := rows.Err(); err != nil {
		return nil, false, storeError("public_ontologies_rows", handle, err)
	}
	slog.Debug("social.store.ontologies_listed", "handle", handle, "count", len(ontologies))
	return ontologies, true, nil
}

func (s *Store) UpsertAuthorOntology(ctx context.Context, handle string, link AuthorOntologyLink) (*PublishedOntology, string, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	exists, err := s.profileExists(ctx, handle)
	if err != nil {
		return nil, "", err
	}
	if !exists {
		slog.Debug("social.store.profile_missing", "handle", handle, "project_id", link.ProjectID)
		return nil, codeNotFound, nil
	}
	if link.Visibility == "" {
		link.Visibility = "public"
	}

	if _, err := s.db.ExecContext(ctx, `
		INSERT INTO author_ontologies (handle, project_id, ontology_id, name, description, visibility, release_count)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (handle, project_id) DO UPDATE SET
			ontology_id = EXCLUDED.ontology_id,
			name = EXCLUDED.name,
			description = EXCLUDED.description,
			visibility = EXCLUDED.visibility,
			release_count = EXCLUDED.release_count,
			updated_at = NOW()`,
		handle, link.ProjectID, link.OntologyID, link.Name, link.Description, link.Visibility, link.ReleaseCount,
	); err != nil {
		return nil, "", storeError("upsert_author_ontology", handle, err)
	}

	ontology := &PublishedOntology{
		ID:           link.ProjectID,
		ProjectID:    link.ProjectID,
		OntologyID:   link.OntologyID,
		Name:         link.Name,
		Description:  link.Description,
		Visibility:   link.Visibility,
		ReleaseCount: link.ReleaseCount,
	}
	slog.Debug("social.store.author_ontology_upserted",
		"handle", handle,
		"project_id", link.ProjectID,
		"ontology_id", link.OntologyID,
	)
	return ontology, "", nil
}

func (s *Store) Tiers(ctx context.Context, handle string) ([]SponsorshipTier, bool, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	exists, err := s.profileExists(ctx, handle)
	if err != nil {
		return nil, false, err
	}
	if !exists {
		slog.Debug("social.store.profile_missing", "handle", handle)
		return nil, false, nil
	}

	rows, err := s.db.QueryContext(ctx, `
		SELECT id, label, amount, amount_minor
		FROM sponsorship_tiers WHERE handle = $1
		ORDER BY amount_minor, id`, handle,
	)
	if err != nil {
		return nil, false, storeError("list_tiers", handle, err)
	}
	defer rows.Close()

	tiers := make([]SponsorshipTier, 0)
	for rows.Next() {
		var tier SponsorshipTier
		if err := rows.Scan(&tier.ID, &tier.Label, &tier.Amount, &tier.Minor); err != nil {
			return nil, false, storeError("list_tiers_scan", handle, err)
		}
		tiers = append(tiers, tier)
	}
	if err := rows.Err(); err != nil {
		return nil, false, storeError("list_tiers_rows", handle, err)
	}
	slog.Debug("social.store.tiers_listed", "handle", handle, "count", len(tiers))
	return tiers, true, nil
}

func (s *Store) CreateSponsorship(ctx context.Context, handle, sponsorID, tierID string) (*Sponsorship, string, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, "", storeError("create_sponsorship_begin", handle, err)
	}
	defer func() { _ = tx.Rollback() }()

	var exists bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM author_profiles WHERE handle = $1)`, handle,
	).Scan(&exists); err != nil {
		return nil, "", storeError("create_sponsorship_profile", handle, err)
	}
	if !exists {
		slog.Debug("social.store.profile_missing", "handle", handle)
		return nil, codeNotFound, nil
	}

	var tier SponsorshipTier
	err = tx.QueryRowContext(ctx,
		`SELECT id, label, amount, amount_minor FROM sponsorship_tiers WHERE handle = $1 AND id = $2`,
		handle, tierID,
	).Scan(&tier.ID, &tier.Label, &tier.Amount, &tier.Minor)
	if errors.Is(err, sql.ErrNoRows) {
		slog.Debug("social.store.tier_missing", "handle", handle, "tier_id", tierID)
		return nil, codeInvalidTier, nil
	}
	if err != nil {
		return nil, "", storeError("create_sponsorship_tier", handle, err)
	}

	now := time.Now().UTC()
	sponsorship := &Sponsorship{
		ID:        randomID("sponsor"),
		Handle:    handle,
		SponsorID: sponsorID,
		TierID:    tier.ID,
		Amount:    tier.Amount,
		Status:    "pending",
		CreatedAt: formatTimestamp(now),
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO sponsorships (id, handle, sponsor_id, tier_id, amount, status, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		sponsorship.ID, sponsorship.Handle, sponsorship.SponsorID, sponsorship.TierID,
		sponsorship.Amount, sponsorship.Status, now,
	); err != nil {
		return nil, "", storeError("create_sponsorship_insert", sponsorship.ID, err)
	}
	if err := tx.Commit(); err != nil {
		return nil, "", storeError("create_sponsorship_commit", sponsorship.ID, err)
	}
	slog.Debug("social.store.sponsorship_created",
		"sponsorship_id", sponsorship.ID,
		"handle", handle,
		"sponsor_id", sponsorID,
		"tier_id", tier.ID,
	)
	return sponsorship, "", nil
}

func (s *Store) ListCommissions(ctx context.Context, ownerID string) ([]Commission, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	rows, err := s.db.QueryContext(ctx, `
		SELECT id, owner_id, project_id, title, amount, amount_minor, status, created_at
		FROM commissions WHERE owner_id = $1
		ORDER BY id`, ownerID,
	)
	if err != nil {
		return nil, storeError("list_commissions", ownerID, err)
	}
	defer rows.Close()

	commissions := make([]Commission, 0)
	for rows.Next() {
		var commission Commission
		var createdAt time.Time
		if err := rows.Scan(
			&commission.ID, &commission.OwnerID, &commission.ProjectID,
			&commission.Title, &commission.Amount, &commission.AmountMinor,
			&commission.Status, &createdAt,
		); err != nil {
			return nil, storeError("list_commissions_scan", ownerID, err)
		}
		commission.Date = createdAt.UTC().Format("2006-01-02")
		commissions = append(commissions, commission)
	}
	if err := rows.Err(); err != nil {
		return nil, storeError("list_commissions_rows", ownerID, err)
	}
	slog.Debug("social.store.commissions_listed", "owner_id", ownerID, "count", len(commissions))
	return commissions, nil
}

// RequestPayout enforces owner-scoped access (IDOR protection) and available status.
func (s *Store) RequestPayout(ctx context.Context, commissionID, ownerID string) (*Payout, int, string, error) {
	ctx, cancel := context.WithTimeout(ctx, storeQueryTimeout)
	defer cancel()

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, 0, "", storeError("request_payout_begin", commissionID, err)
	}
	defer func() { _ = tx.Rollback() }()

	var commission Commission
	var createdAt time.Time
	err = tx.QueryRowContext(ctx, `
		SELECT id, owner_id, project_id, title, amount, amount_minor, status, created_at
		FROM commissions WHERE id = $1 FOR UPDATE`, commissionID,
	).Scan(
		&commission.ID, &commission.OwnerID, &commission.ProjectID,
		&commission.Title, &commission.Amount, &commission.AmountMinor,
		&commission.Status, &createdAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		slog.Debug("social.store.commission_missing", "commission_id", commissionID, "owner_id", ownerID)
		return nil, 404, codeNotFound, nil
	}
	if err != nil {
		return nil, 0, "", storeError("request_payout_lookup", commissionID, err)
	}
	if commission.OwnerID != ownerID {
		slog.Debug("social.store.payout_forbidden", "commission_id", commissionID, "owner_id", ownerID)
		return nil, 403, codeForbiddenNotOwner, nil
	}
	if commission.Status != "available" {
		slog.Debug("social.store.payout_unavailable", "commission_id", commissionID, "status", commission.Status)
		return nil, 409, codePayoutNotAvailable, nil
	}

	now := time.Now().UTC()
	payout := &Payout{
		ID:           randomID("payout"),
		CommissionID: commission.ID,
		OwnerID:      ownerID,
		Amount:       commission.Amount,
		Status:       "requested",
		RequestedAt:  formatTimestamp(now),
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE commissions SET status = 'pending' WHERE id = $1`, commission.ID,
	); err != nil {
		return nil, 0, "", storeError("request_payout_update_commission", commissionID, err)
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO commission_payouts (id, commission_id, owner_id, amount, amount_minor, status, requested_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		payout.ID, payout.CommissionID, payout.OwnerID, payout.Amount,
		commission.AmountMinor, payout.Status, now,
	); err != nil {
		return nil, 0, "", storeError("request_payout_insert", payout.ID, err)
	}
	if err := tx.Commit(); err != nil {
		return nil, 0, "", storeError("request_payout_commit", payout.ID, err)
	}
	slog.Debug("social.store.payout_requested",
		"payout_id", payout.ID,
		"commission_id", commission.ID,
		"owner_id", ownerID,
	)
	return payout, 0, "", nil
}
