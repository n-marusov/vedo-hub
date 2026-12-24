package handlers

// Validates: REQ-FR-ui.experience.merge-request-checks
// Validates: REQ-NFR-ui.usability.error-feedback

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

type fakeOntologyResolver struct {
	ontologyID string
	err        error
}

func (f *fakeOntologyResolver) ResolveOntologyID(_ context.Context, _, _ string) (string, error) {
	return f.ontologyID, f.err
}

func validationTestRouter(handler *ValidationHandler) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	api := r.Group("/api/v1")
	api.POST("/projects/:id/repository/validate", handler.HandleRunProjectValidation)
	api.GET("/projects/:id/repository/validation/checks", handler.HandleListChecks)
	api.POST("/projects/:id/repository/validation/checks/rerun", handler.HandleRerunChecks)
	api.GET("/projects/:id/repository/validation/history", handler.HandleHistory)
	api.GET("/versioning/tags", HandleListTags)
	return r
}

func TestRunProjectValidation_ProxiesToOntologyAndRecordsHistory(t *testing.T) {
	// given: an ontology-service upstream returning a SHACL report with one violation
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/ontologies/ont-1/validate" {
			t.Errorf("upstream path = %q, want /api/v1/ontologies/ont-1/validate", r.URL.Path)
		}
		if r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("Content-Type = %q, want application/json", r.Header.Get("Content-Type"))
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"conforms": false,
			"results": []map[string]any{{
				"focus_node": "c1", "path": "subClassOf", "severity": "Violation", "message": "cycle",
			}},
			"entities_checked": 3,
		})
	}))
	t.Cleanup(upstream.Close)
	handler := NewValidationHandlerWithResolver(&fakeOntologyResolver{ontologyID: "ont-1"}, upstream.URL)
	router := validationTestRouter(handler)

	// when: the project-scoped validate endpoint is called with an empty body
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/p-1/repository/validate", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: the report is returned and recorded in history
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	req = httptest.NewRequest(http.MethodGet, "/api/v1/projects/p-1/repository/validation/history", nil)
	w = httptest.NewRecorder()
	router.ServeHTTP(w, req)
	var env struct {
		Data struct {
			Items []ValidationHistoryEntry `json:"items"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode history: %v", err)
	}
	if len(env.Data.Items) != 1 || env.Data.Items[0].Status != "failed" || env.Data.Items[0].BlockingCount != 1 {
		t.Errorf("history = %+v, want one failed entry with 1 blocking", env.Data.Items)
	}
}

func TestRunProjectValidation_UnknownProject_Returns404(t *testing.T) {
	// given: the resolver reports the project does not exist
	handler := NewValidationHandlerWithResolver(&fakeOntologyResolver{err: errValidationProjectNotFound}, "http://127.0.0.1:1")
	router := validationTestRouter(handler)

	// when: validation is requested for an unknown project
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/missing/repository/validate", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: an explicit 404 envelope is returned
	if w.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", w.Code)
	}
	env := decodeEnvelope(t, w.Body.Bytes())
	if env.Success || env.Error == nil || env.Error.Code != "PROJECT-NOT-FOUND" {
		t.Errorf("envelope = %+v, want PROJECT-NOT-FOUND", env)
	}
}

func TestRunProjectValidation_UpstreamDown_Returns503(t *testing.T) {
	// given: the ontology-service upstream is unreachable
	handler := NewValidationHandlerWithResolver(&fakeOntologyResolver{ontologyID: "ont-1"}, "http://127.0.0.1:1")
	router := validationTestRouter(handler)

	// when: validation is requested
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/p-1/repository/validate", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: an explicit 503 envelope is returned
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", w.Code)
	}
	env := decodeEnvelope(t, w.Body.Bytes())
	if env.Error == nil || env.Error.Code != "VALIDATION-UNAVAILABLE" {
		t.Errorf("envelope = %+v, want VALIDATION-UNAVAILABLE", env)
	}
	_ = errors.New("unused")
}

func TestValidationChecks_ReturnsEmptyListNot404(t *testing.T) {
	// given: a handler with no recorded checks
	handler := NewValidationHandlerWithResolver(&fakeOntologyResolver{}, "")
	router := validationTestRouter(handler)

	// when: checks are requested
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/p-1/repository/validation/checks", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: 200 with an empty items list
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", w.Code)
	}
	var env struct {
		Data struct {
			Items []any `json:"items"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(env.Data.Items) != 0 {
		t.Errorf("items = %v, want empty", env.Data.Items)
	}
}

func TestListTags_ReturnsEmptyListNot404(t *testing.T) {
	// given: a router with the tags route
	router := validationTestRouter(NewValidationHandlerWithResolver(&fakeOntologyResolver{}, ""))

	// when: tags are requested
	req := httptest.NewRequest(http.MethodGet, "/api/v1/versioning/tags?ontology_id=ont-1", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: 200 with an empty list
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", w.Code)
	}
	var body struct {
		Items []any `json:"items"`
		Total int   `json:"total"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(body.Items) != 0 || body.Total != 0 {
		t.Errorf("body = %+v, want empty list", body)
	}
}
