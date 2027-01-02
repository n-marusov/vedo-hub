package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/auth"
)

// Validates: US-query.introspection.load-schema
// Validates: REQ-FR-agent.model.retrieve

func newIntrospectionTestRouter(t *testing.T, upstream http.HandlerFunc) (*gin.Engine, *[]FragmentAuditEvent) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	srv := httptest.NewServer(upstream)
	t.Cleanup(srv.Close)

	h := NewIntrospectionHandler(srv.URL)
	audits := make([]FragmentAuditEvent, 0)
	h.SetAuditLogger(func(event FragmentAuditEvent) {
		audits = append(audits, event)
	})

	r := gin.New()
	r.GET("/api/v1/projects/:id/introspection", func(c *gin.Context) {
		if caps := c.GetHeader("X-Test-Capabilities"); caps != "" {
			c.Set(string(auth.CtxKeyCapabilities), strings.Split(caps, ","))
		}
		c.Set(string(auth.CtxKeyUserID), "user-1")
		h.HandleIntrospection(c)
	})
	return r, &audits
}

func introspectionUpstream(t *testing.T) http.HandlerFunc {
	t.Helper()
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case strings.HasSuffix(r.URL.Path, "/classes"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"items": []map[string]any{
					{"id": "Person", "label": "Person", "parents": []string{}},
					{"id": "Organization", "label": "Organization", "parents": []string{}},
				},
				"total":    2,
				"page":     0,
				"per_page": 100,
			})
		case strings.HasSuffix(r.URL.Path, "/properties"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"items": []map[string]any{
					{"id": "worksFor", "label": "works for", "property_type": "object", "domains": []string{"Person"}},
					{"id": "name", "label": "name", "property_type": "datatype", "xsd_type": "string"},
				},
				"total":    2,
				"page":     0,
				"per_page": 100,
			})
		default:
			http.NotFound(w, r)
		}
	}
}

// TestIntrospection_AllowedFragment_ReturnsSchemaAndAudit verifies the happy
// path returns classes/properties/datatypes/relationship types with cache
// headers and emits an audit record.
func TestIntrospection_AllowedFragment_ReturnsSchemaAndAudit(t *testing.T) {
	// given: an ontology upstream with one object property and one datatype property
	router, audits := newIntrospectionTestRouter(t, introspectionUpstream(t))
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/introspection?branch=main", nil)
	req.Header.Set("X-Test-Capabilities", "read")
	req.Header.Set("X-User-Id", "user-1")
	w := httptest.NewRecorder()

	// when: the introspection endpoint is called with the read capability
	router.ServeHTTP(w, req)

	// then: the fragment is returned, cacheable for 5 minutes, and audited
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	var body IntrospectionResponse
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if len(body.Classes) != 2 || len(body.Properties) != 2 {
		t.Errorf("classes=%d properties=%d, want 2 and 2", len(body.Classes), len(body.Properties))
	}
	if len(body.Datatypes) != 1 || body.Datatypes[0] != "xsd:string" {
		t.Errorf("datatypes = %v, want [xsd:string]", body.Datatypes)
	}
	if len(body.RelationshipTypes) != 1 || body.RelationshipTypes[0] != "worksFor" {
		t.Errorf("relationship_types = %v, want [worksFor]", body.RelationshipTypes)
	}
	if body.Classes[0].IRI != "http://vedo.dev/ontology/proj-1#Person" {
		t.Errorf("class iri = %q, want canonical IRI", body.Classes[0].IRI)
	}
	if body.Properties[0].IRI != "http://vedo.dev/ontology/proj-1#worksFor" {
		t.Errorf("property iri = %q, want canonical IRI", body.Properties[0].IRI)
	}
	if body.Branch != "main" {
		t.Errorf("branch = %q, want main", body.Branch)
	}
	if got := w.Header().Get("Cache-Control"); !strings.Contains(got, "max-age=300") {
		t.Errorf("Cache-Control = %q, want max-age=300", got)
	}
	if len(*audits) != 1 || (*audits)[0].Result != "ok" {
		t.Fatalf("audits = %+v, want one ok audit", *audits)
	}
	if (*audits)[0].ProjectID != "proj-1" || (*audits)[0].Scope != "read" {
		t.Errorf("audit fields = %+v, want project proj-1 and scope read", (*audits)[0])
	}
}

// TestIntrospection_ForeignProject_Returns403 verifies a request targeting a
// different project id is rejected.
func TestIntrospection_ForeignProject_Returns403(t *testing.T) {
	// given: a request for proj-1 that references foreign proj-2
	router, audits := newIntrospectionTestRouter(t, introspectionUpstream(t))
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/introspection?project_id=proj-2", nil)
	req.Header.Set("X-Test-Capabilities", "read")
	w := httptest.NewRecorder()

	// when: the request is dispatched
	router.ServeHTTP(w, req)

	// then: it is denied with an audit record
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", w.Code)
	}
	if !strings.Contains(w.Body.String(), "FORBIDDEN_FOREIGN_PROJECT") {
		t.Errorf("body = %s, want FORBIDDEN_FOREIGN_PROJECT", w.Body.String())
	}
	if len(*audits) != 1 || (*audits)[0].Result != "denied_foreign_project" {
		t.Errorf("audits = %+v, want denied_foreign_project", *audits)
	}
}

// TestIntrospection_WholeOntologyExport_Returns403 verifies whole-ontology
// export parameters and Accept headers are rejected.
func TestIntrospection_WholeOntologyExport_Returns403(t *testing.T) {
	// given: export query parameters and RDF Accept headers
	cases := []struct {
		name   string
		query  string
		accept string
	}{
		{name: "export_query", query: "?export=ttl"},
		{name: "format_query", query: "?format=owl"},
		{name: "turtle_accept", query: "", accept: "text/turtle"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			router, _ := newIntrospectionTestRouter(t, introspectionUpstream(t))
			req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/introspection"+tc.query, nil)
			req.Header.Set("X-Test-Capabilities", "read")
			if tc.accept != "" {
				req.Header.Set("Accept", tc.accept)
			}
			w := httptest.NewRecorder()

			// when: the whole-ontology request is dispatched
			router.ServeHTTP(w, req)

			// then: it is forbidden
			if w.Code != http.StatusForbidden {
				t.Fatalf("status = %d, want 403", w.Code)
			}
			if !strings.Contains(w.Body.String(), "FORBIDDEN_WHOLE_ONTOLOGY_EXPORT") {
				t.Errorf("body = %s, want FORBIDDEN_WHOLE_ONTOLOGY_EXPORT", w.Body.String())
			}
		})
	}
}

// TestIntrospection_MissingReadCapability_Returns403 verifies machine tokens
// without the read capability are rejected.
func TestIntrospection_MissingReadCapability_Returns403(t *testing.T) {
	// given: a machine token with only propose:abox
	router, audits := newIntrospectionTestRouter(t, introspectionUpstream(t))
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/introspection", nil)
	req.Header.Set("X-Test-Capabilities", "propose:abox")
	w := httptest.NewRecorder()

	// when: the request is dispatched
	router.ServeHTTP(w, req)

	// then: the capability gate denies it
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", w.Code)
	}
	if !strings.Contains(w.Body.String(), "FORBIDDEN_CAPABILITY_SCOPE") {
		t.Errorf("body = %s, want FORBIDDEN_CAPABILITY_SCOPE", w.Body.String())
	}
	if len(*audits) != 1 || (*audits)[0].Result != "denied_scope" {
		t.Errorf("audits = %+v, want denied_scope", *audits)
	}
}

// TestIntrospection_DraftBranch_Returns403 verifies draft-bound introspection
// is rejected.
func TestIntrospection_DraftBranch_Returns403(t *testing.T) {
	// given: a draft branch reference
	router, _ := newIntrospectionTestRouter(t, introspectionUpstream(t))
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/introspection?branch=draft/agent-1", nil)
	req.Header.Set("X-Test-Capabilities", "read")
	w := httptest.NewRecorder()

	// when: the request is dispatched
	router.ServeHTTP(w, req)

	// then: the draft is rejected
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", w.Code)
	}
	if !strings.Contains(w.Body.String(), "FORBIDDEN_DRAFT_ACCESS") {
		t.Errorf("body = %s, want FORBIDDEN_DRAFT_ACCESS", w.Body.String())
	}
}
