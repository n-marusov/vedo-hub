//go:build integration
// +build integration

package handlers

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"testing"
	"time"

	"vedo-core/src/services/api-gateway/models"
)

// Integration persistence tests (KI-044). They require the per-service
// PostgreSQL databases and skip gracefully when unreachable, matching the
// commenting-service integration pattern. Run with:
//
//	go test -tags=integration ./handlers -run TestGatewayPersistence
func openIntegrationDB(t *testing.T, envKey, defaultDSN string, migrations ...string) *sql.DB {
	t.Helper()
	dsn := os.Getenv(envKey)
	if dsn == "" {
		dsn = defaultDSN
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Skipf("PostgreSQL not available (%s): %v", envKey, err)
	}
	if err := db.Ping(); err != nil {
		_ = db.Close()
		t.Skipf("PostgreSQL not available (%s): %v", envKey, err)
	}
	for _, migration := range migrations {
		statement, err := os.ReadFile(filepath.Join("..", "migrations", migration))
		if err != nil {
			_ = db.Close()
			t.Fatalf("read migration %s: %v", migration, err)
		}
		if _, err := db.Exec(string(statement)); err != nil {
			_ = db.Close()
			t.Fatalf("apply migration %s: %v", migration, err)
		}
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

// Validates: US-browse.search.save-sparql-query
// Validates: REQ-FR-api.contract.query-export-api
func TestGatewayPersistence_QueryLibrary_SurvivesReattach(t *testing.T) {
	// given: a vedo_queries database and a saved query + export job
	db := openIntegrationDB(t, "QUERY_TEST_DATABASE_URL",
		"postgres://postgres:password@localhost:5432/vedo_queries?sslmode=disable",
		"001_query_library.sql", "002_query_export_archive.sql")
	projectID := uuidV4()
	store := NewQueryLibraryStoreWithDB(db)
	now := time.Now().UTC().Truncate(time.Second)
	q := &SavedQuery{
		ID:         store.newSavedQueryID(),
		UserID:     "it-user-query",
		ProjectID:  projectID,
		Name:       "IT Query",
		Dialect:    "sparql",
		QueryText:  "SELECT ?s WHERE { ?s ?p ?o } LIMIT 5",
		Visibility: "project",
		Tags:       []string{"it", "persist"},
		IsPublic:   true,
		CreatedAt:  formatPGTime(now),
		UpdatedAt:  formatPGTime(now),
	}
	store.queries[q.ID] = q
	store.persistSavedQuery(q, "create")
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM saved_queries WHERE id = $1`, q.ID)
	})

	jobID := "it-exp-" + uuidV4()
	job := &QueryExportJob{
		JobID:       jobID,
		UserID:      "it-user-query",
		ProjectID:   projectID,
		Status:      "ready",
		DownloadURL: "/api/v1/user/queries/export/" + jobID + "/download",
		Filename:    "it-export.zip",
		CreatedAt:   now,
		ExpiresAt:   now.Add(exportDownloadTTL),
		Archive:     []byte("zip-archive-bytes"),
		QueryCount:  1,
		CreatedAtS:  formatPGTime(now),
		ExpiresAtS:  formatPGTime(now.Add(exportDownloadTTL)),
	}
	store.exports[jobID] = job
	store.persistExport(job, "create")
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM query_exports WHERE job_id = $1`, jobID)
	})

	// when: the store is recreated (simulating an api-gateway restart)
	reloaded := NewQueryLibraryStoreWithDB(db)

	// then: saved query and export archive are restored
	loadedQuery, ok := reloaded.queries[q.ID]
	if !ok {
		t.Fatalf("saved query %s was not reloaded", q.ID)
	}
	if loadedQuery.Name != q.Name || loadedQuery.Visibility != "project" || !loadedQuery.IsPublic {
		t.Errorf("loaded query = %+v", loadedQuery)
	}
	if len(loadedQuery.Tags) != 2 || loadedQuery.Tags[0] != "it" {
		t.Errorf("loaded tags = %v, want [it persist]", loadedQuery.Tags)
	}
	loadedJob, ok := reloaded.exports[jobID]
	if !ok {
		t.Fatalf("export job %s was not reloaded", jobID)
	}
	if loadedJob.Status != "ready" || string(loadedJob.Archive) != "zip-archive-bytes" {
		t.Errorf("loaded export = %+v", loadedJob)
	}
	if loadedJob.DownloadURL == "" {
		t.Error("loaded ready export is missing download_url")
	}

	// when: the saved query is updated and the export expires, then reloaded
	updated := *loadedQuery
	updated.Name = "IT Query v2"
	updated.UpdatedAt = formatPGTime(now.Add(time.Minute))
	reloaded.persistSavedQuery(&updated, "update")
	reloaded.Cleanup(now.Add(exportDownloadTTL + time.Hour))
	afterExpiry := NewQueryLibraryStoreWithDB(db)

	// then: the update persisted and the expired archive was cleared
	if got := afterExpiry.queries[q.ID]; got == nil || got.Name != "IT Query v2" {
		t.Fatalf("updated query after reload = %+v", got)
	}
	if got := afterExpiry.exports[jobID]; got == nil || got.Status != "expired" || got.Archive != nil {
		t.Fatalf("expired export after reload = %+v", got)
	}
}

func TestGatewayPersistence_InboxAndValidation_SurviveReattach(t *testing.T) {
	// given: gateway database, a seeded inbox, and validation history
	db := openIntegrationDB(t, "GATEWAY_TEST_DATABASE_URL",
		"postgres://postgres:password@localhost:5432/vedo_gateway?sslmode=disable",
		"003_gateway_stores.sql")
	userID := "it-inbox-" + uuidV4()
	t.Cleanup(func() { _, _ = db.Exec(`DELETE FROM inbox_items WHERE user_id = $1`, userID) })
	now := time.Now().UTC().Truncate(time.Second)

	store := NewInboxStoreWithDB(db)
	items := []InboxItem{
		{ID: "it-1", Kind: "mention", Title: "Persisted mention", CreatedAt: formatPGTime(now)},
		{ID: "it-2", Kind: "review_requested", Title: "Persisted review", CreatedAt: formatPGTime(now.Add(time.Minute))},
	}
	if inserted, skipped := store.Seed(userID, items); inserted != 2 || skipped != 0 {
		t.Fatalf("seed inserted=%d skipped=%d, want 2/0", inserted, skipped)
	}
	if _, ok := store.MarkRead(userID, "it-1"); !ok {
		t.Fatal("expected mark read to find seeded item")
	}
	if inserted, skipped := store.Seed(userID, items); inserted != 0 || skipped != 2 {
		t.Fatalf("re-seed inserted=%d skipped=%d, want 0/2", inserted, skipped)
	}

	validation := NewValidationHandlerWithResolver(&fakeOntologyResolver{}, "")
	validation.AttachDB(db)
	projectID := "it-project-" + uuidV4()
	entry := ValidationHistoryEntry{
		ID:            "it-val-" + uuidV4(),
		Status:        "failed",
		BlockingCount: 2,
		WarningCount:  1,
		CommitID:      "commit-it",
		CreatedAt:     formatPGTime(now),
	}
	validation.persistHistoryEntry(projectID, entry)
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM validation_history WHERE project_id = $1`, projectID)
	})

	// when: stores are recreated (simulating a restart)
	reloadedInbox := NewInboxStoreWithDB(db)
	reloadedValidation := NewValidationHandlerWithResolver(&fakeOntologyResolver{}, "")
	reloadedValidation.AttachDB(db)

	// then: inbox items keep read state and validation history is restored
	reloadedItems := reloadedInbox.List(userID, "all")
	if len(reloadedItems) != 2 {
		t.Fatalf("reloaded inbox count = %d, want 2", len(reloadedItems))
	}
	for _, item := range reloadedItems {
		if item.ID == "it-1" && !item.Read {
			t.Error("it-1 read state was not persisted")
		}
	}
	history := reloadedValidation.history[projectID]
	if len(history) != 1 {
		t.Fatalf("reloaded validation history count = %d, want 1", len(history))
	}
	if history[0].ID != entry.ID || history[0].BlockingCount != 2 || history[0].Status != "failed" {
		t.Errorf("reloaded validation entry = %+v", history[0])
	}
}

// Validates: US-agent.sandbox.create-draft
func TestGatewayPersistence_AgentStore_SurvivesReattach(t *testing.T) {
	// given: gateway database and a persisted sandbox, proposal, policy, audit
	db := openIntegrationDB(t, "GATEWAY_TEST_DATABASE_URL",
		"postgres://postgres:password@localhost:5432/vedo_gateway?sslmode=disable",
		"003_gateway_stores.sql")
	projectID := "it-agent-" + uuidV4()
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM agent_sandboxes WHERE project_id = $1`, projectID)
		_, _ = db.Exec(`DELETE FROM agent_policies WHERE project_id = $1`, projectID)
		_, _ = db.Exec(`DELETE FROM agent_audits WHERE project_id = $1`, projectID)
	})
	now := time.Now().UTC().Truncate(time.Second)
	handler := NewAgentHandler(&fakeAgentPipeline{})
	handler.AttachDB(db)

	sandbox := &AgentSandbox{
		ID:            randomID("sb"),
		ProjectID:     projectID,
		ClientID:      "it-client",
		Name:          "IT sandbox",
		BranchName:    "branches/it-client/it-sandbox",
		BaseCommitID:  "base-it",
		Status:        "active",
		PolicyVersion: "v1",
		CreatedAt:     formatPGTime(now),
		UpdatedAt:     formatPGTime(now),
	}
	handler.store.persistSandbox(sandbox, "test")
	proposal := &AgentProposal{
		ID:            randomID("prop"),
		SandboxID:     sandbox.ID,
		EntityType:    "class",
		Payload:       map[string]any{"id": "C1", "label": "Class One"},
		Status:        "gate_passed",
		BranchName:    sandbox.BranchName,
		CommitID:      "commit-it",
		GateDecision:  &AgentGateDecision{Decision: "passed", Reasons: []string{}, GateActor: deterministicGateActor, PolicyVersion: "v1", BaseCommitID: "base-it", At: formatPGTime(now)},
		GateActor:     deterministicGateActor,
		PolicyVersion: "v1",
		BaseCommitID:  "base-it",
		CreatedAt:     formatPGTime(now),
		UpdatedAt:     formatPGTime(now),
	}
	handler.store.persistProposal(proposal, "test")
	policy := &AgentPolicy{ProjectID: projectID, AllowedScopes: []string{"read", "propose:tbox"}, DeniedScopes: []string{"merge:self"}, Version: "v1"}
	handler.store.persistPolicy(policy, "test")
	auditEntry := AgentAuditEntry{
		ID: randomID("agentaudit"), ProjectID: projectID, Action: "sandbox.created", Decision: "allowed",
		Actor: "it-actor", PolicyVersion: "v1", BaseCommitID: "base-it",
		Details: map[string]any{"sandbox_id": sandbox.ID}, At: formatPGTime(now),
	}
	handler.store.persistAudit(auditEntry, "test")

	// when: the handler is recreated (simulating a restart)
	reloaded := NewAgentHandler(&fakeAgentPipeline{})
	reloaded.AttachDB(db)

	// then: sandbox, proposal, policy, and audit are restored
	loadedSandbox, ok := reloaded.store.sandboxes[sandbox.ID]
	if !ok {
		t.Fatalf("sandbox %s was not reloaded", sandbox.ID)
	}
	if len(loadedSandbox.Proposals) != 1 || loadedSandbox.Proposals[0].ID != proposal.ID {
		t.Fatalf("reloaded proposals = %+v", loadedSandbox.Proposals)
	}
	loadedProposal := loadedSandbox.Proposals[0]
	if loadedProposal.GateDecision == nil || loadedProposal.GateDecision.Decision != "passed" {
		t.Errorf("reloaded gate decision = %+v", loadedProposal.GateDecision)
	}
	if loadedProposal.Payload["id"] != "C1" {
		t.Errorf("reloaded payload = %v", loadedProposal.Payload)
	}
	loadedPolicy, ok := reloaded.store.policies[projectID]
	if !ok || len(loadedPolicy.AllowedScopes) != 2 || loadedPolicy.DeniedScopes[0] != "merge:self" {
		t.Fatalf("reloaded policy = %+v", loadedPolicy)
	}
	loadedAudits := reloaded.store.audits[projectID]
	if len(loadedAudits) != 1 || loadedAudits[0].ID != auditEntry.ID {
		t.Fatalf("reloaded audits = %+v", loadedAudits)
	}
	if loadedAudits[0].Details["sandbox_id"] != sandbox.ID {
		t.Errorf("reloaded audit details = %v", loadedAudits[0].Details)
	}
}

// Validates: REQ-FUN.API.iterative-refinement-context
// Validates: REQ-FR-integration.boundary.audit-api
func TestGatewayPersistence_RefinementAndMcpAudit_SurviveReattach(t *testing.T) {
	// given: gateway database, refinement history, and MCP audit access log
	db := openIntegrationDB(t, "GATEWAY_TEST_DATABASE_URL",
		"postgres://postgres:password@localhost:5432/vedo_gateway?sslmode=disable",
		"003_gateway_stores.sql")
	AttachRefinementDB(db)
	t.Cleanup(func() { AttachRefinementDB(nil) })
	seqID := "it-seq-" + uuidV4()
	t.Cleanup(func() { _, _ = db.Exec(`DELETE FROM refinement_history WHERE sequence_id = $1`, seqID) })

	history := &models.SequenceStepHistory{
		SequenceID: seqID,
		OntologyID: "it-ontology",
		Iteration:  1,
		FeedbackLog: []models.FeedbackEntry{{
			Feedback:  "rename C1",
			Changes:   []models.RefinementChangeResult{{Operation: "MODIFY_CLASS", TargetID: "C1", Modification: "rename", Rationale: "clarity"}},
			Summary:   "renamed",
			Iteration: 1,
		}},
	}
	sequenceHistoryMu.Lock()
	sequenceHistory[seqID] = history
	sequenceHistoryMu.Unlock()
	saveHistory(seqID, history)

	handler := NewMcpAuditHandler("http://127.0.0.1:1")
	handler.AttachDB(db)
	now := time.Now().UTC().Truncate(time.Second)
	entry := McpAuditAccess{
		ID:         randomID("auditacc"),
		TenantID:   "tenant-it",
		ActorID:    "it-admin",
		Action:     "list",
		Filter:     map[string]any{"limit": "10", "status": "ok"},
		AuditLogID: "audit-it-1",
		TraceID:    "trace-it",
		CreatedAt:  formatPGTime(now),
	}
	handler.persistAccessLog(entry)
	t.Cleanup(func() { _, _ = db.Exec(`DELETE FROM mcp_audit_access_logs WHERE id = $1`, entry.ID) })

	// when: in-memory caches are cleared (simulating a restart)
	sequenceHistoryMu.Lock()
	delete(sequenceHistory, seqID)
	sequenceHistoryMu.Unlock()
	loadedHistory := getOrCreateHistory(seqID, "ignored-ontology")
	t.Cleanup(func() {
		sequenceHistoryMu.Lock()
		delete(sequenceHistory, seqID)
		sequenceHistoryMu.Unlock()
	})
	reloadedHandler := NewMcpAuditHandler("http://127.0.0.1:1")
	reloadedHandler.AttachDB(db)

	// then: refinement history and access logs are restored
	if loadedHistory.Iteration != 1 || len(loadedHistory.FeedbackLog) != 1 {
		t.Fatalf("loaded refinement history = %+v", loadedHistory)
	}
	if loadedHistory.OntologyID != "it-ontology" || loadedHistory.FeedbackLog[0].Feedback != "rename C1" {
		t.Errorf("loaded refinement history = %+v", loadedHistory)
	}
	var found *McpAuditAccess
	for _, candidate := range reloadedHandler.AccessLogs() {
		if candidate.ID == entry.ID {
			copied := candidate
			found = &copied
			break
		}
	}
	if found == nil {
		t.Fatalf("MCP audit access log %s was not reloaded", entry.ID)
	}
	if found.TenantID != "tenant-it" || found.TraceID != "trace-it" || found.Filter["status"] != "ok" {
		t.Errorf("reloaded access log = %+v", found)
	}
}

// Validates: specs/known-issues.md KI-071
func TestGatewayPersistence_Draft_SurvivesReattach(t *testing.T) {
	// given: a vedo_gateway database and a saved draft
	db := openIntegrationDB(t, "GATEWAY_TEST_DATABASE_URL",
		"postgres://postgres:password@localhost:5432/vedo_gateway?sslmode=disable",
		"003_gateway_stores.sql", "004_ontology_drafts.sql")
	ontologyID := "it-draft-" + uuidV4()
	store := NewDraftStoreWithDB(db)
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM ontology_drafts WHERE ontology_id = $1`, ontologyID)
	})
	err := store.Save(context.Background(), DraftRecord{
		OntologyID:  ontologyID,
		ProjectID:   "proj-it",
		UpdatedBy:   "it-user",
		Changes:     []byte(`{"fields":[{"field":"label"}]}`),
		ChangeCount: 1,
	})
	if err != nil {
		t.Fatalf("save draft: %v", err)
	}

	// when: the store is recreated (simulating an api-gateway restart)
	reloaded := NewDraftStoreWithDB(db)

	// then: the draft is restored from PostgreSQL
	got, ok := reloaded.Get(ontologyID)
	if !ok {
		t.Fatalf("draft %s was not reloaded", ontologyID)
	}
	if got.ProjectID != "proj-it" || got.ChangeCount != 1 || got.UpdatedBy != "it-user" {
		t.Fatalf("reloaded draft = %+v", got)
	}
}
