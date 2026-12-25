package handlers

// Validates: ADR-DES.API.write-path-invariant
// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
// Validates: REQ-FR-agent.assist.propose-changes

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/auth"
)

type recordedHTTPRequest struct {
	Method   string
	Path     string
	RawQuery string
	Body     map[string]any
}

func captureRequests(handler func(w http.ResponseWriter, r *http.Request, req recordedHTTPRequest)) (*httptest.Server, *[]recordedHTTPRequest) {
	var mu sync.Mutex
	recorded := make([]recordedHTTPRequest, 0)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		raw, _ := io.ReadAll(r.Body)
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &body)
		}
		recordedReq := recordedHTTPRequest{
			Method:   r.Method,
			Path:     r.URL.Path,
			RawQuery: r.URL.RawQuery,
			Body:     body,
		}
		mu.Lock()
		recorded = append(recorded, recordedReq)
		mu.Unlock()
		handler(w, r, recordedReq)
	}))
	return server, &recorded
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func TestProposalPipeline_EnsureBranch_ReusesExistingBranch(t *testing.T) {
	// given: versioning already lists the sandbox branch
	versioning, recorded := captureRequests(func(w http.ResponseWriter, _ *http.Request, req recordedHTTPRequest) {
		if req.Method == http.MethodPost {
			t.Errorf("must not create a duplicate branch")
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"items": []map[string]any{{
				"id": "br-existing", "name": "branches/agent-1/draft-one", "head_commit_id": "head-1",
			}},
			"total": 1,
		})
	})
	defer versioning.Close()
	pipeline := NewProposalPipeline(versioning.URL, "http://127.0.0.1:1")

	// when: EnsureBranch is called for the same sandbox
	ref, err := pipeline.EnsureBranch(context.Background(), "proj-1", "agent-1", "Draft One")

	// then: the existing branch is reused without creation
	if err != nil {
		t.Fatalf("EnsureBranch error: %v", err)
	}
	if ref.ID != "br-existing" || ref.Name != "branches/agent-1/draft-one" || ref.HeadCommitID != "head-1" || ref.Created {
		t.Errorf("branch ref = %+v", ref)
	}
	if len(*recorded) != 1 || (*recorded)[0].Method != http.MethodGet {
		t.Errorf("recorded requests = %+v, want single GET", *recorded)
	}
}

func TestProposalPipeline_EnsureBranch_CreatesMissingBranchFromMain(t *testing.T) {
	// given: versioning lists main but not the sandbox branch
	var createdBodies []map[string]any
	versioning, _ := captureRequests(func(w http.ResponseWriter, _ *http.Request, req recordedHTTPRequest) {
		if req.Method == http.MethodGet {
			writeJSON(w, http.StatusOK, map[string]any{
				"items": []map[string]any{{
					"id": "main-1", "name": "main", "head_commit_id": "main-head",
				}},
				"total": 1,
			})
			return
		}
		createdBodies = append(createdBodies, req.Body)
		name, _ := req.Body["name"].(string)
		writeJSON(w, http.StatusCreated, map[string]any{
			"id": "br-new", "name": name, "head_commit_id": "main-head",
		})
	})
	defer versioning.Close()
	pipeline := NewProposalPipeline(versioning.URL, "http://127.0.0.1:1")

	// when: EnsureBranch is called for a missing branch
	ref, err := pipeline.EnsureBranch(context.Background(), "proj-1", "agent-1", "Draft One")

	// then: the branch is created from main with the exact versioning body
	if err != nil {
		t.Fatalf("EnsureBranch error: %v", err)
	}
	if ref.ID != "br-new" || ref.Name != "branches/agent-1/draft-one" || !ref.Created {
		t.Errorf("branch ref = %+v, want created br-new", ref)
	}
	if ref.HeadCommitID != "main-head" {
		t.Errorf("head commit = %q, want main-head", ref.HeadCommitID)
	}
	if len(createdBodies) != 1 {
		t.Fatalf("create bodies = %+v, want 1", createdBodies)
	}
	body := createdBodies[0]
	if body["name"] != "branches/agent-1/draft-one" || body["ontology_id"] != "proj-1" || body["source_branch_id"] != "main-1" {
		t.Errorf("create body = %+v", body)
	}
}

func TestProposalPipeline_EnsureBranch_ReusesBranchCreatedByConcurrentRequest(t *testing.T) {
	// given: create loses a race and a re-list reveals the concurrent branch
	listCalls := 0
	versioning, recorded := captureRequests(func(w http.ResponseWriter, _ *http.Request, req recordedHTTPRequest) {
		if req.Method == http.MethodPost {
			writeJSON(w, http.StatusConflict, map[string]any{
				"error": map[string]any{"code": "VERSION-BRANCH-ALREADY-EXISTS"},
			})
			return
		}
		listCalls++
		if listCalls == 1 {
			writeJSON(w, http.StatusOK, map[string]any{
				"items": []map[string]any{{"id": "main-1", "name": "main"}},
				"total": 1,
			})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"items": []map[string]any{
				{"id": "main-1", "name": "main"},
				{"id": "br-racer", "name": "branches/agent-1/draft-one", "head_commit_id": "main-head"},
			},
			"total": 2,
		})
	})
	defer versioning.Close()
	pipeline := NewProposalPipeline(versioning.URL, "http://127.0.0.1:1")

	// when: EnsureBranch is called
	ref, err := pipeline.EnsureBranch(context.Background(), "proj-1", "agent-1", "Draft One")

	// then: the concurrently created branch is reused, not reported as an error
	if err != nil {
		t.Fatalf("EnsureBranch error: %v", err)
	}
	if ref.ID != "br-racer" || ref.Name != "branches/agent-1/draft-one" || ref.HeadCommitID != "main-head" || ref.Created {
		t.Errorf("branch ref = %+v, want reused br-racer", ref)
	}
	if len(*recorded) != 3 {
		t.Errorf("recorded requests = %d, want 3 (list, failed create, re-list)", len(*recorded))
	}
}

func TestProposalPipeline_ApplyCreate_RejectsMissingIdWithoutOntologyCall(t *testing.T) {
	// given: a pipeline whose ontology URL is unreachable
	pipeline := NewProposalPipeline("http://127.0.0.1:1", "http://127.0.0.1:1")

	// when: a class proposal without id is applied
	_, err := pipeline.ApplyCreate(context.Background(), ProposalCreateRequest{
		ProjectID:  "proj-1",
		Branch:     "branches/agent-1/draft-one",
		EntityType: "class",
		Payload:    map[string]any{"label": "No Id"},
	})

	// then: it fails structurally with 422 before any ontology request
	var pipelineErr *PipelineError
	if !errors.As(err, &pipelineErr) {
		t.Fatalf("error = %v, want PipelineError", err)
	}
	if pipelineErr.Status != http.StatusUnprocessableEntity || pipelineErr.Code != "AGENT-PROPOSAL-SCOPE-VIOLATION" {
		t.Errorf("pipeline error = %+v", pipelineErr)
	}
}

func TestProposalPipeline_EnsureBranch_CreatesMainWhenMissing(t *testing.T) {
	// given: versioning has no branches at all
	var createdBodies []map[string]any
	versioning, _ := captureRequests(func(w http.ResponseWriter, _ *http.Request, req recordedHTTPRequest) {
		if req.Method == http.MethodGet {
			writeJSON(w, http.StatusOK, map[string]any{"items": []any{}, "total": 0})
			return
		}
		createdBodies = append(createdBodies, req.Body)
		name, _ := req.Body["name"].(string)
		id := "br-new"
		if name == "main" {
			id = "main-1"
		}
		writeJSON(w, http.StatusCreated, map[string]any{"id": id, "name": name, "head_commit_id": nil})
	})
	defer versioning.Close()
	pipeline := NewProposalPipeline(versioning.URL, "http://127.0.0.1:1")

	// when: EnsureBranch is called on a fresh project
	ref, err := pipeline.EnsureBranch(context.Background(), "proj-1", "agent-1", "Draft One")

	// then: main is created first, then the sandbox branch from main
	if err != nil {
		t.Fatalf("EnsureBranch error: %v", err)
	}
	if ref.ID != "br-new" || !ref.Created {
		t.Errorf("branch ref = %+v", ref)
	}
	if len(createdBodies) != 2 {
		t.Fatalf("create bodies = %+v, want 2", createdBodies)
	}
	if createdBodies[0]["name"] != "main" || createdBodies[0]["source_branch_id"] != nil {
		t.Errorf("main create body = %+v", createdBodies[0])
	}
	if createdBodies[1]["source_branch_id"] != "main-1" {
		t.Errorf("sandbox create body = %+v", createdBodies[1])
	}
}

func TestProposalPipeline_EnsureBranch_VersioningFailureReturns502WithoutOntologyCall(t *testing.T) {
	// given: versioning fails branch listing and ontology counts calls
	versioning := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error":"boom"}`))
	}))
	defer versioning.Close()
	var ontologyCalls int
	ontology := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		ontologyCalls++
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer ontology.Close()
	pipeline := NewProposalPipeline(versioning.URL, ontology.URL)

	// when: the pipeline ensures a branch and a sandbox request is dispatched
	_, err := pipeline.EnsureBranch(context.Background(), "proj-1", "agent-1", "Draft One")
	r := newPipelineRouter(pipeline)
	w := agentRequestWithClient(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes", "agent-1", "agent-1", "propose:tbox", `{"name":"Draft One"}`)

	// then: both fail with 502 and ontology is never called
	pipelineErr, ok := err.(*PipelineError)
	if !ok || pipelineErr.Status != http.StatusBadGateway {
		t.Fatalf("EnsureBranch error = %#v, want 502 PipelineError", err)
	}
	if w.Code != http.StatusBadGateway || !strings.Contains(w.Body.String(), "AGENT-VERSIONING-UNAVAILABLE") {
		t.Errorf("sandbox status=%d body=%s", w.Code, w.Body.String())
	}
	if ontologyCalls != 0 {
		t.Errorf("ontology calls = %d, want 0", ontologyCalls)
	}
}

func TestProposalPipeline_ApplyCreate_MapsEntityPayloadsAndNormalizesAliases(t *testing.T) {
	// given: an ontology stub that records requests and returns a commit id
	cases := []struct {
		name           string
		entityType     string
		payload        map[string]any
		wantPath       string
		wantCommitID   string
		commitInHeader bool
		checkBody      func(t *testing.T, body map[string]any)
	}{
		{
			name:           "class_parent_alias",
			entityType:     "class",
			payload:        map[string]any{"id": "Person", "label": "Person", "parent": "Thing"},
			wantPath:       "/api/v1/ontologies/proj-1/classes",
			wantCommitID:   "commit-hdr",
			commitInHeader: true,
			checkBody: func(t *testing.T, body map[string]any) {
				if body["id"] != "Person" || body["label"] != "Person" {
					t.Errorf("class body = %+v", body)
				}
				parents, _ := body["parents"].([]any)
				if len(parents) != 1 || parents[0] != "Thing" {
					t.Errorf("class parents = %+v", body["parents"])
				}
				if _, hasLegacy := body["parent"]; hasLegacy {
					t.Errorf("legacy parent key leaked: %+v", body)
				}
			},
		},
		{
			name:       "property_aliases_and_fields",
			entityType: "property",
			payload: map[string]any{
				"id": "hasParent", "label": "has parent", "property_type": "object",
				"domain": "Person", "range": []any{"Person"}, "xsd_type": "string",
				"annotations": []any{map[string]any{"property_iri": "skos:definition", "value": "Parent link"}},
			},
			wantPath:     "/api/v1/ontologies/proj-1/properties",
			wantCommitID: "commit-body",
			checkBody: func(t *testing.T, body map[string]any) {
				domains, _ := body["domains"].([]any)
				ranges, _ := body["ranges"].([]any)
				if len(domains) != 1 || domains[0] != "Person" || len(ranges) != 1 || ranges[0] != "Person" {
					t.Errorf("property domains/ranges = %+v", body)
				}
				if body["property_type"] != "object" || body["xsd_type"] != "string" {
					t.Errorf("property type/xsd = %+v", body)
				}
				annotations, _ := body["annotations"].([]any)
				if len(annotations) != 1 {
					t.Errorf("property annotations = %+v", body["annotations"])
				}
			},
		},
		{
			name:       "individual_class_alias_and_values",
			entityType: "individual",
			payload: map[string]any{
				"id": "p1", "label": "Alice", "class": "Person",
				"literal_values":   []any{map[string]any{"property_id": "age", "value": "30"}},
				"reference_values": []any{map[string]any{"property_id": "knows", "target_id": "p2"}},
			},
			wantPath:     "/api/v1/ontologies/proj-1/individuals",
			wantCommitID: "commit-body",
			checkBody: func(t *testing.T, body map[string]any) {
				if body["class_id"] != "Person" || body["label"] != "Alice" {
					t.Errorf("individual body = %+v", body)
				}
				literals, _ := body["literal_values"].([]any)
				refs, _ := body["reference_values"].([]any)
				if len(literals) != 1 || len(refs) != 1 {
					t.Errorf("individual values = %+v", body)
				}
			},
		},
		{
			name:         "annotation_target_alias",
			entityType:   "annotation",
			payload:      map[string]any{"target": "Person", "property_iri": "skos:definition", "value": "A human"},
			wantPath:     "/api/v1/ontologies/proj-1/annotations",
			wantCommitID: "commit-body",
			checkBody: func(t *testing.T, body map[string]any) {
				if body["target_id"] != "Person" || body["property_iri"] != "skos:definition" || body["value"] != "A human" {
					t.Errorf("annotation body = %+v", body)
				}
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			ontology, recorded := captureRequests(func(w http.ResponseWriter, _ *http.Request, req recordedHTTPRequest) {
				if tc.commitInHeader {
					w.Header().Set("X-Commit-Id", tc.wantCommitID)
					writeJSON(w, http.StatusCreated, map[string]any{"id": "created"})
				} else {
					writeJSON(w, http.StatusCreated, map[string]any{"commit_id": tc.wantCommitID})
				}
			})
			defer ontology.Close()
			pipeline := NewProposalPipeline("http://127.0.0.1:1", ontology.URL)

			// when: ApplyCreate runs for the entity payload
			commitID, err := pipeline.ApplyCreate(context.Background(), ProposalCreateRequest{
				ProjectID:  "proj-1",
				Branch:     "branches/agent-1/draft-one",
				AuthorID:   "alice",
				AuthorName: "Alice",
				EntityType: tc.entityType,
				Payload:    tc.payload,
			})

			// then: path, query params, normalized body and commit id are correct
			if err != nil {
				t.Fatalf("ApplyCreate error: %v", err)
			}
			if commitID != tc.wantCommitID {
				t.Errorf("commit id = %q, want %q", commitID, tc.wantCommitID)
			}
			if len(*recorded) != 1 {
				t.Fatalf("recorded = %+v, want 1 request", *recorded)
			}
			req := (*recorded)[0]
			if req.Method != http.MethodPost || req.Path != tc.wantPath {
				t.Errorf("request = %s %s, want POST %s", req.Method, req.Path, tc.wantPath)
			}
			query, err := url.ParseQuery(req.RawQuery)
			if err != nil {
				t.Fatalf("parse query: %v", err)
			}
			if query.Get("ref") != "branches/agent-1/draft-one" || query.Get("author_id") != "alice" || query.Get("author_name") != "Alice" {
				t.Errorf("query = %v", query)
			}
			tc.checkBody(t, req.Body)
		})
	}
}

func TestProposalPipeline_ApplyCreate_PropagatesUpstream409And422(t *testing.T) {
	// given: upstream ontology errors for duplicate and missing parent
	cases := []struct {
		status     int
		body       string
		wantCode   string
		wantDetail string
	}{
		{
			status:     http.StatusConflict,
			body:       `{"error":"ONT-CLASS-ALREADY-EXISTS","detail":"Class already exists: Person"}`,
			wantCode:   "ONT-CLASS-ALREADY-EXISTS",
			wantDetail: "Class already exists: Person",
		},
		{
			status:     http.StatusUnprocessableEntity,
			body:       `{"error":"ONT-CLASS-PARENT-NOT-FOUND","detail":"Parent class not found: Ghost"}`,
			wantCode:   "ONT-CLASS-PARENT-NOT-FOUND",
			wantDetail: "Parent class not found: Ghost",
		},
	}
	for _, tc := range cases {
		t.Run(tc.wantCode, func(t *testing.T) {
			ontology := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer ontology.Close()
			pipeline := NewProposalPipeline("http://127.0.0.1:1", ontology.URL)

			// when: ApplyCreate receives an upstream domain error
			_, err := pipeline.ApplyCreate(context.Background(), ProposalCreateRequest{
				ProjectID:  "proj-1",
				Branch:     "branches/agent-1/draft-one",
				AuthorID:   "alice",
				EntityType: "class",
				Payload:    map[string]any{"id": "Person", "label": "Person"},
			})

			// then: the upstream status and error code are preserved
			pipelineErr, ok := err.(*PipelineError)
			if !ok {
				t.Fatalf("error = %#v, want *PipelineError", err)
			}
			if pipelineErr.Status != tc.status || pipelineErr.Code != tc.wantCode || pipelineErr.Message != tc.wantDetail {
				t.Errorf("pipeline error = %+v, want status %d code %s detail %s", pipelineErr, tc.status, tc.wantCode, tc.wantDetail)
			}
		})
	}
}

func newPipelineRouter(pipeline AgentPipeline) *gin.Engine {
	gin.SetMode(gin.TestMode)
	h := NewAgentHandler(pipeline)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set(string(auth.CtxKeyUserID), c.GetHeader("X-User-Id"))
		if client := c.GetHeader("X-Test-Client-ID"); client != "" {
			c.Set(string(auth.CtxKeyClientID), client)
		}
		if caps := c.GetHeader("X-Test-Capabilities"); caps != "" {
			c.Set(string(auth.CtxKeyCapabilities), strings.Split(caps, ","))
		}
		c.Next()
	})
	r.POST("/api/v1/projects/:id/agent/sandboxes", h.HandleCreateSandbox)
	r.POST("/api/v1/projects/:id/agent/sandboxes/:sandboxId/proposals", h.HandleCreateProposal)
	return r
}

func TestAgentProposal_ForbiddenOrUnknownPayload_NoUpstreamCalls(t *testing.T) {
	// given: a real pipeline wired to stub versioning and ontology servers
	versioning, _ := captureRequests(func(w http.ResponseWriter, _ *http.Request, req recordedHTTPRequest) {
		writeJSON(w, http.StatusOK, map[string]any{
			"items": []map[string]any{{
				"id": "br-existing", "name": "branches/agent-1/draft-one", "head_commit_id": "head-1",
			}},
			"total": 1,
		})
	})
	defer versioning.Close()
	var ontologyMu sync.Mutex
	ontologyCalls := 0
	ontology, _ := captureRequests(func(w http.ResponseWriter, _ *http.Request, _ recordedHTTPRequest) {
		ontologyMu.Lock()
		ontologyCalls++
		ontologyMu.Unlock()
		w.Header().Set("X-Commit-Id", "commit-1")
		writeJSON(w, http.StatusCreated, map[string]any{"id": "Person"})
	})
	defer ontology.Close()
	r := newPipelineRouter(NewProposalPipeline(versioning.URL, ontology.URL))

	// given: a sandbox created through the real pipeline
	sandboxW := agentRequestWithClient(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes", "agent-1", "agent-1", "propose:tbox", `{"name":"Draft One"}`)
	if sandboxW.Code != http.StatusCreated {
		t.Fatalf("sandbox status=%d body=%s", sandboxW.Code, sandboxW.Body.String())
	}
	var sandbox struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(sandboxW.Body.Bytes(), &sandbox)
	proposalPath := "/api/v1/projects/proj-1/agent/sandboxes/" + sandbox.ID + "/proposals"

	// when: forbidden and unknown payloads are proposed
	for _, payload := range []string{
		`{"entity_type":"class","payload":{"id":"Person","label":"Person","delete":true}}`,
		`{"entity_type":"class","payload":{"id":"Person","label":"Person","unexpected":"x"}}`,
	} {
		w := agentRequestWithClient(r, http.MethodPost, proposalPath, "agent-1", "agent-1", "propose:tbox", payload)
		// then: both are rejected before any ontology call
		if w.Code != http.StatusUnprocessableEntity || !strings.Contains(w.Body.String(), "AGENT-PROPOSAL-SCOPE-VIOLATION") {
			t.Errorf("payload %s → status=%d body=%s", payload, w.Code, w.Body.String())
		}
	}
	ontologyMu.Lock()
	callsAfterRejections := ontologyCalls
	ontologyMu.Unlock()
	if callsAfterRejections != 0 {
		t.Fatalf("ontology calls after rejected payloads = %d, want 0", callsAfterRejections)
	}

	// when: a valid proposal with scalar parent alias is proposed
	w := agentRequestWithClient(r, http.MethodPost, proposalPath, "agent-1", "agent-1", "propose:tbox",
		`{"entity_type":"class","payload":{"id":"Person","label":"Person","parent":"Thing"}}`)

	// then: the proposal is committed with the real commit id and normalized payload
	if w.Code != http.StatusCreated {
		t.Fatalf("valid proposal status=%d body=%s", w.Code, w.Body.String())
	}
	var proposal struct {
		CommitID   string         `json:"commit_id"`
		BranchName string         `json:"branch_name"`
		Payload    map[string]any `json:"payload"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &proposal)
	if proposal.CommitID != "commit-1" || proposal.BranchName != "branches/agent-1/draft-one" {
		t.Errorf("proposal = %+v", proposal)
	}
	parents, _ := proposal.Payload["parents"].([]any)
	if len(parents) != 1 || parents[0] != "Thing" {
		t.Errorf("normalized payload = %+v", proposal.Payload)
	}
	ontologyMu.Lock()
	callsAfterValid := ontologyCalls
	ontologyMu.Unlock()
	if callsAfterValid != 1 {
		t.Errorf("ontology calls after valid proposal = %d, want 1", callsAfterValid)
	}
}

func TestAgentProposal_Upstream422_PropagatedWithDomainCode(t *testing.T) {
	// given: versioning resolves the branch and ontology rejects with 422
	versioning, _ := captureRequests(func(w http.ResponseWriter, _ *http.Request, _ recordedHTTPRequest) {
		writeJSON(w, http.StatusOK, map[string]any{
			"items": []map[string]any{{
				"id": "br-existing", "name": "branches/agent-1/draft-one", "head_commit_id": "head-1",
			}},
			"total": 1,
		})
	})
	defer versioning.Close()
	ontology := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnprocessableEntity)
		_, _ = w.Write([]byte(`{"error":"ONT-CLASS-PARENT-NOT-FOUND","detail":"Parent class not found: Ghost"}`))
	}))
	defer ontology.Close()
	r := newPipelineRouter(NewProposalPipeline(versioning.URL, ontology.URL))

	sandboxW := agentRequestWithClient(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes", "agent-1", "agent-1", "propose:tbox", `{"name":"Draft One"}`)
	var sandbox struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(sandboxW.Body.Bytes(), &sandbox)
	proposalPath := "/api/v1/projects/proj-1/agent/sandboxes/" + sandbox.ID + "/proposals"

	// when: a proposal references a missing parent
	w := agentRequestWithClient(r, http.MethodPost, proposalPath, "agent-1", "agent-1", "propose:tbox",
		`{"entity_type":"class","payload":{"id":"Person","label":"Person","parents":["Ghost"]}}`)

	// then: the upstream 422 and domain code are propagated
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("status = %d, want 422 (body=%s)", w.Code, w.Body.String())
	}
	if !strings.Contains(w.Body.String(), "ONT-CLASS-PARENT-NOT-FOUND") {
		t.Errorf("body = %s, want ONT-CLASS-PARENT-NOT-FOUND", w.Body.String())
	}
}
