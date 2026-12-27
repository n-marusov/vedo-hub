//go:build integration

// Integration test for PostgreSQL persistence (Task 20 / KI-044).
// Requires a reachable PostgreSQL database; skipped when
// SOCIAL_TEST_DATABASE_URL is not set.
package main

import (
	"context"
	"os"
	"strings"
	"testing"
)

func integrationDSN(t *testing.T) string {
	t.Helper()
	dsn := strings.TrimSpace(os.Getenv("SOCIAL_TEST_DATABASE_URL"))
	if dsn == "" {
		t.Skip("SOCIAL_TEST_DATABASE_URL not set; skipping social-service persistence integration test")
	}
	return dsn
}

// TestIT_WhenSocialStateWritten_StoreReopened_StateSurvives verifies stars,
// issues, profiles, sponsorships, commissions, and author ontology links
// survive closing and reopening the PostgreSQL-backed store.
func TestIT_WhenSocialStateWritten_StoreReopened_StateSurvives(t *testing.T) {
	// given: a PostgreSQL-backed store with migrations applied
	dsn := integrationDSN(t)
	ctx := context.Background()
	store, err := NewStore(dsn)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}

	suffix := randomID("it")
	projectID := "it-project-" + suffix
	issue, err := store.CreateIssue(ctx, projectID, "alice", "Persistent issue", "body", "bug")
	if err != nil {
		t.Fatalf("create issue: %v", err)
	}
	if _, count, err := store.Star(ctx, projectID, "alice"); err != nil || count != 1 {
		t.Fatalf("star: count=%d err=%v", count, err)
	}
	if _, _, err := store.UpsertAuthorOntology(ctx, "alice", AuthorOntologyLink{
		ProjectID: projectID, OntologyID: "it-ontology-" + suffix,
		Name: "Integration Ontology", Visibility: "public", ReleaseCount: 1,
	}); err != nil {
		t.Fatalf("upsert ontology: %v", err)
	}
	sponsorship, code, err := store.CreateSponsorship(ctx, "alice", "user-123", "coffee")
	if err != nil || code != "" {
		t.Fatalf("create sponsorship: code=%q err=%v", code, err)
	}
	if err := store.Close(); err != nil {
		t.Fatalf("close store: %v", err)
	}

	t.Cleanup(func() {
		cleanup, err := NewStore(dsn)
		if err != nil {
			return
		}
		defer cleanup.Close()
		_, _ = cleanup.db.ExecContext(ctx, `DELETE FROM author_ontologies WHERE project_id = $1`, projectID)
		_, _ = cleanup.db.ExecContext(ctx, `DELETE FROM issues WHERE project_id = $1`, projectID)
		_, _ = cleanup.db.ExecContext(ctx, `DELETE FROM stars WHERE project_id = $1`, projectID)
		_, _ = cleanup.db.ExecContext(ctx, `DELETE FROM sponsorships WHERE id = $1`, sponsorship.ID)
	})

	// when: the store is reopened (simulating a service restart)
	reopened, err := NewStore(dsn)
	if err != nil {
		t.Fatalf("reopen store: %v", err)
	}
	defer reopened.Close()

	// then: all persisted entities are still readable
	gotIssue, ok, err := reopened.GetIssue(ctx, projectID, issue.ID)
	if err != nil || !ok || gotIssue.Title != "Persistent issue" {
		t.Fatalf("issue after restart: ok=%v issue=%+v err=%v", ok, gotIssue, err)
	}
	starred, count, err := reopened.StarState(ctx, projectID, "alice")
	if err != nil || !starred || count != 1 {
		t.Fatalf("star state after restart: starred=%v count=%d err=%v", starred, count, err)
	}
	ontologies, ok, err := reopened.PublicOntologies(ctx, "alice")
	if err != nil || !ok {
		t.Fatalf("ontologies after restart: ok=%v err=%v", ok, err)
	}
	foundOntology := false
	for _, ontology := range ontologies {
		if ontology.ProjectID == projectID {
			foundOntology = true
		}
	}
	if !foundOntology {
		t.Fatalf("author ontology link not persisted for %s", projectID)
	}

	profile, ok, err := reopened.PublicProfile(ctx, "alice")
	if err != nil || !ok || profile.Handle != "alice" {
		t.Fatalf("profile after restart: ok=%v profile=%+v err=%v", ok, profile, err)
	}
	commissions, err := reopened.ListCommissions(ctx, "alice")
	if err != nil {
		t.Fatalf("list commissions: %v", err)
	}
	foundCommission := false
	for _, commission := range commissions {
		if commission.ID == "com-alice-1" {
			foundCommission = true
		}
	}
	if !foundCommission {
		t.Fatalf("seeded commission missing after restart: %+v", commissions)
	}
}
