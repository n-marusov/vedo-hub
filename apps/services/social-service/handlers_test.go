package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Validates: US-social.stars.mark-ontology
// Validates: US-social.issues.create-issue
// Validates: US-social.profiles.view-author-profile
// Validates: US-social.sponsorship.sponsor-author
// Validates: US-social.commissions.earn-commission

func newSocialTestServer(t *testing.T, paymentsEnabled bool) http.Handler {
	t.Helper()
	return newSocialTestServerWithStore(t, paymentsEnabled, newMemoryStore())
}

func newSocialTestServerWithStore(t *testing.T, paymentsEnabled bool, store SocialStore) http.Handler {
	t.Helper()
	s := &server{store: store, paymentsEnabled: paymentsEnabled}
	return s.routes()
}

func doSocial(handler http.Handler, method, path, user, body string) *httptest.ResponseRecorder {
	reader := strings.NewReader(body)
	req := httptest.NewRequest(method, path, reader)
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if user != "" {
		req.Header.Set("X-User-Id", user)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	return w
}

// TestWhenSameUserStarsTwice_StarCountStaysOne_AndUnstarIsIdempotent verifies
// star/unstar are idempotent and counted.
func TestWhenSameUserStarsTwice_StarCountStaysOne_AndUnstarIsIdempotent(t *testing.T) {
	// given: a social handler
	handler := newSocialTestServer(t, true)

	// when: the same user stars twice and unstars twice
	first := doSocial(handler, http.MethodPost, "/api/v1/projects/proj-1/star", "viewer-1", "")
	second := doSocial(handler, http.MethodPost, "/api/v1/projects/proj-1/star", "viewer-1", "")
	state := doSocial(handler, http.MethodGet, "/api/v1/projects/proj-1/star", "viewer-1", "")
	unstarFirst := doSocial(handler, http.MethodDelete, "/api/v1/projects/proj-1/star", "viewer-1", "")
	unstarSecond := doSocial(handler, http.MethodDelete, "/api/v1/projects/proj-1/star", "viewer-1", "")

	// then: count stays 1 after duplicate star and 0 after duplicate unstar
	for name, w := range map[string]*httptest.ResponseRecorder{"first": first, "second": second} {
		if w.Code != http.StatusOK {
			t.Fatalf("%s star status=%d", name, w.Code)
		}
		var payload map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &payload)
		if payload["starred"] != true || payload["count"].(float64) != 1 {
			t.Errorf("%s star payload = %v", name, payload)
		}
	}
	if !strings.Contains(state.Body.String(), `"starred":true`) {
		t.Errorf("star state = %s", state.Body.String())
	}
	for name, w := range map[string]*httptest.ResponseRecorder{"first": unstarFirst, "second": unstarSecond} {
		if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"count":0`) {
			t.Errorf("%s unstar status=%d body=%s", name, w.Code, w.Body.String())
		}
	}
}

// TestWhenIssueTitleIsBlank_CreateIssue_ReturnsBadRequest_AndValidIssueIsListed
// verifies title validation, creation, listing and detail lookup.
func TestWhenIssueTitleIsBlank_CreateIssue_ReturnsBadRequest_AndValidIssueIsListed(t *testing.T) {
	// given: a social handler
	handler := newSocialTestServer(t, true)

	// when: an issue is created without title, then with title
	invalid := doSocial(handler, http.MethodPost, "/api/v1/projects/proj-1/issues", "viewer-1", `{"body":"missing title"}`)
	created := doSocial(handler, http.MethodPost, "/api/v1/projects/proj-1/issues", "viewer-1", `{"title":"Broken class","body":"details","template_id":"bug"}`)

	// then: validation rejects the first and the second appears in the list
	if invalid.Code != http.StatusBadRequest {
		t.Errorf("invalid status=%d, want 400", invalid.Code)
	}
	if created.Code != http.StatusCreated {
		t.Fatalf("create status=%d body=%s", created.Code, created.Body.String())
	}
	list := doSocial(handler, http.MethodGet, "/api/v1/projects/proj-1/issues", "viewer-1", "")
	if !strings.Contains(list.Body.String(), "Broken class") {
		t.Errorf("issue list = %s", list.Body.String())
	}
	detail := doSocial(handler, http.MethodGet, "/api/v1/projects/proj-1/issues/"+extractID(t, created), "viewer-1", "")
	if detail.Code != http.StatusOK {
		t.Errorf("detail status=%d", detail.Code)
	}
}

func extractID(t *testing.T, w *httptest.ResponseRecorder) string {
	t.Helper()
	var payload map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	id, _ := payload["id"].(string)
	return id
}

// TestWhenProfileRequestedWithoutAuth_PublicFieldsAreReturned_PrivateFieldsHidden
// verifies the public profile is available without auth and omits private fields.
func TestWhenProfileRequestedWithoutAuth_PublicFieldsAreReturned_PrivateFieldsHidden(t *testing.T) {
	// given: a social handler
	handler := newSocialTestServer(t, true)

	// when: the profile is requested without auth headers
	profile := doSocial(handler, http.MethodGet, "/api/v1/public/profiles/alice", "", "")
	ontologies := doSocial(handler, http.MethodGet, "/api/v1/public/profiles/alice/ontologies", "", "")

	// then: public fields exist and private fields (email, token) are absent
	if profile.Code != http.StatusOK {
		t.Fatalf("profile status=%d", profile.Code)
	}
	body := profile.Body.String()
	for _, want := range []string{"alice", "display_name", "rating", "fork_count"} {
		if !strings.Contains(body, want) {
			t.Errorf("profile missing %q: %s", want, body)
		}
	}
	for _, forbidden := range []string{"email", "password", "token", "private_"} {
		if strings.Contains(strings.ToLower(body), forbidden) {
			t.Errorf("profile leaks private field %q: %s", forbidden, body)
		}
	}
	if ontologies.Code != http.StatusOK {
		t.Fatalf("ontologies status=%d body=%s", ontologies.Code, ontologies.Body.String())
	}
	// then: ontology links expose the real project/ontology IDs
	ontologyBody := ontologies.Body.String()
	for _, want := range []string{testProjectID, testOntologyID, `"project_id":"` + testProjectID + `"`, `"ontology_id":"` + testOntologyID + `"`} {
		if !strings.Contains(ontologyBody, want) {
			t.Errorf("ontologies missing %q: %s", want, ontologyBody)
		}
	}
}

// TestWhenAuthorOntologyRegistered_ProfileOntologiesExposeRealLink verifies
// author ontology registration is persisted and returned on the public profile.
func TestWhenAuthorOntologyRegistered_ProfileOntologiesExposeRealLink(t *testing.T) {
	// given: a social handler
	handler := newSocialTestServer(t, true)
	body := `{"project_id":"` + testProjectID2 + `","ontology_id":"` + testOntologyID2 +
		`","name":"Process","description":"Processes and activities","visibility":"public","release_count":1}`

	// when: the link is registered twice (idempotent upsert)
	first := doSocial(handler, http.MethodPut, "/api/v1/authors/bob/ontologies", "user-123", body)
	second := doSocial(handler, http.MethodPut, "/api/v1/authors/bob/ontologies", "user-123", body)

	// then: both succeed and the public profile lists exactly one link
	if first.Code != http.StatusOK || second.Code != http.StatusOK {
		t.Fatalf("upsert statuses = %d, %d; bodies=%s | %s", first.Code, second.Code, first.Body.String(), second.Body.String())
	}
	ontologies := doSocial(handler, http.MethodGet, "/api/v1/public/profiles/bob/ontologies", "", "")
	if ontologies.Code != http.StatusOK {
		t.Fatalf("ontologies status=%d body=%s", ontologies.Code, ontologies.Body.String())
	}
	var items []PublishedOntology
	if err := json.Unmarshal(ontologies.Body.Bytes(), &items); err != nil {
		t.Fatalf("decode ontologies: %v", err)
	}
	if len(items) != 1 {
		t.Fatalf("ontologies count=%d, want 1: %s", len(items), ontologies.Body.String())
	}
	got := items[0]
	if got.ID != testProjectID2 || got.ProjectID != testProjectID2 || got.OntologyID != testOntologyID2 {
		t.Errorf("ontology identifiers = %+v, want project=%s ontology=%s", got, testProjectID2, testOntologyID2)
	}
	if got.Name != "Process" || got.Visibility != "public" || got.ReleaseCount != 1 {
		t.Errorf("ontology fields = %+v", got)
	}
}

// TestWhenAuthorOntologyInvalid_RegistrationIsRejected verifies request
// validation and unknown-handle handling.
func TestWhenAuthorOntologyInvalid_RegistrationIsRejected(t *testing.T) {
	// given: a social handler
	handler := newSocialTestServer(t, true)

	// when: required fields are missing, visibility is invalid, and handle is unknown
	missing := doSocial(handler, http.MethodPut, "/api/v1/authors/alice/ontologies", "user-123", `{"name":"Product"}`)
	badVisibility := doSocial(handler, http.MethodPut, "/api/v1/authors/alice/ontologies", "user-123",
		`{"project_id":"`+testProjectID2+`","ontology_id":"`+testOntologyID2+`","name":"Process","visibility":"secret"}`)
	unknownHandle := doSocial(handler, http.MethodPut, "/api/v1/authors/ghost/ontologies", "user-123",
		`{"project_id":"`+testProjectID2+`","ontology_id":"`+testOntologyID2+`","name":"Process"}`)

	// then: invalid payloads return 400 and unknown handles return 404
	if missing.Code != http.StatusBadRequest {
		t.Errorf("missing fields status=%d, want 400", missing.Code)
	}
	if badVisibility.Code != http.StatusBadRequest {
		t.Errorf("bad visibility status=%d, want 400", badVisibility.Code)
	}
	if unknownHandle.Code != http.StatusNotFound {
		t.Errorf("unknown handle status=%d, want 404", unknownHandle.Code)
	}
}

// TestWhenSponsorshipTierSelected_CreatedOrRejected_AndDisabledProviderUnavailable
// verifies sponsorship creation and the explicit unavailable state.
func TestWhenSponsorshipTierSelected_CreatedOrRejected_AndDisabledProviderUnavailable(t *testing.T) {
	// given: enabled and disabled payment providers
	enabled := newSocialTestServer(t, true)
	disabled := newSocialTestServer(t, false)

	// when: a tier is selected and sponsored
	created := doSocial(enabled, http.MethodPost, "/api/v1/authors/alice/sponsorships", "user-1", `{"tier_id":"coffee"}`)
	invalid := doSocial(enabled, http.MethodPost, "/api/v1/authors/alice/sponsorships", "user-1", `{"tier_id":"nope"}`)
	unavailable := doSocial(disabled, http.MethodPost, "/api/v1/authors/alice/sponsorships", "user-1", `{"tier_id":"coffee"}`)

	// then: valid tier succeeds, invalid tier 400, disabled provider 503
	if created.Code != http.StatusCreated || !strings.Contains(created.Body.String(), `"status":"pending"`) {
		t.Errorf("created status=%d body=%s", created.Code, created.Body.String())
	}
	if invalid.Code != http.StatusBadRequest {
		t.Errorf("invalid tier status=%d, want 400", invalid.Code)
	}
	if unavailable.Code != http.StatusServiceUnavailable {
		t.Errorf("unavailable status=%d, want 503", unavailable.Code)
	}
}

// TestWhenPayoutRequested_NonOwnerDenied_OwnerSucceeds_DuplicateConflicts
// verifies owner-scoped payout (IDOR denial).
func TestWhenPayoutRequested_NonOwnerDenied_OwnerSucceeds_DuplicateConflicts(t *testing.T) {
	// given: a commission owned by alice
	handler := newSocialTestServer(t, true)

	// when: another user requests payout, then the owner does
	forbidden := doSocial(handler, http.MethodPost, "/api/v1/commissions/com-alice-1/payout", "mallory", "")
	owner := doSocial(handler, http.MethodPost, "/api/v1/commissions/com-alice-1/payout", "alice", "")
	duplicate := doSocial(handler, http.MethodPost, "/api/v1/commissions/com-alice-1/payout", "alice", "")

	// then: non-owner is denied, owner succeeds, second payout conflicts
	if forbidden.Code != http.StatusForbidden {
		t.Errorf("non-owner status=%d, want 403", forbidden.Code)
	}
	if owner.Code != http.StatusOK || !strings.Contains(owner.Body.String(), `"status":"requested"`) {
		t.Errorf("owner status=%d body=%s", owner.Code, owner.Body.String())
	}
	if duplicate.Code != http.StatusConflict {
		t.Errorf("duplicate payout status=%d, want 409", duplicate.Code)
	}

	// when: alice lists her commissions
	list := doSocial(handler, http.MethodGet, "/api/v1/commissions", "alice", "")

	// then: only her commissions are returned
	if list.Code != http.StatusOK || !strings.Contains(list.Body.String(), "com-alice-1") || strings.Contains(list.Body.String(), "com-bob") {
		t.Errorf("commissions list=%s", list.Body.String())
	}
}

// TestWhenStoreFails_PersistenceErrorReturns500AndLogsContext verifies handler
// error mapping and the ERROR log contract (operation + entity id, no secrets).
func TestWhenStoreFails_PersistenceErrorReturns500AndLogsContext(t *testing.T) {
	// given: a store that fails persistence operations and captured logs
	var logBuf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&logBuf, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(previous) })

	store := newMemoryStore()
	store.failWith = errors.New("connection refused for secret-dsn")
	handler := newSocialTestServerWithStore(t, true, store)

	// when: a star write fails
	w := doSocial(handler, http.MethodPost, "/api/v1/projects/"+testProjectID+"/star", "viewer-1", "")

	// then: the handler returns 500 without leaking internals
	if w.Code != http.StatusInternalServerError {
		t.Fatalf("status=%d, want 500", w.Code)
	}
	if !strings.Contains(w.Body.String(), "PERSISTENCE_ERROR") {
		t.Errorf("body = %s", w.Body.String())
	}
	if strings.Contains(w.Body.String(), "secret-dsn") {
		t.Errorf("response leaked persistence details: %s", w.Body.String())
	}

	// then: the ERROR log carries operation and entity id
	logOutput := logBuf.String()
	for _, want := range []string{`"level":"ERROR"`, `"operation":"star"`, `"entity_id":"` + testProjectID + `"`} {
		if !strings.Contains(logOutput, want) {
			t.Errorf("log missing %q: %s", want, logOutput)
		}
	}
}
