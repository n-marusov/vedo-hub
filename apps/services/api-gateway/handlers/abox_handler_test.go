package handlers

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// Validates: US-abox.individuals.search
// Validates: US-abox.individuals.bulk-edit
// Validates: US-abox.individuals.bulk-delete
// Validates: US-abox.individuals.export-xlsx
// Validates: US-abox.individuals.navigate-link

func newAboxTestRouter(t *testing.T, upstream http.HandlerFunc) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	srv := httptest.NewServer(upstream)
	t.Cleanup(srv.Close)
	h := NewAboxHandler(srv.URL)
	r := gin.New()
	r.GET("/api/v1/projects/:id/abox/individuals", h.HandleListIndividuals)
	r.POST("/api/v1/projects/:id/abox/individuals", h.HandleCreateIndividual)
	r.GET("/api/v1/projects/:id/abox/search", h.HandleSearchIndividuals)
	r.POST("/api/v1/projects/:id/abox/bulk_edit", h.HandleBulkEdit)
	r.POST("/api/v1/projects/:id/abox/bulk_delete", h.HandleBulkDelete)
	r.POST("/api/v1/projects/:id/abox/export_xlsx", h.HandleExportXlsx)
	r.GET("/api/v1/projects/:id/abox/individuals/:individualId", h.HandleGetIndividual)
	r.PUT("/api/v1/projects/:id/abox/individuals/:individualId", h.HandleUpdateIndividual)
	r.DELETE("/api/v1/projects/:id/abox/individuals/:individualId", h.HandleDeleteIndividual)
	r.GET("/api/v1/projects/:id/abox/individuals/:individualId/links", h.HandleIndividualLinks)
	return r
}

// TestAboxSearch_ForwardsQueryAndClassFilter verifies search passes q and
// class_id to the ontology service.
func TestAboxSearch_ForwardsQueryAndClassFilter(t *testing.T) {
	// given: an ontology upstream capturing query parameters
	var gotQuery, gotPath string
	r := newAboxTestRouter(t, func(w http.ResponseWriter, req *http.Request) {
		gotQuery = req.URL.RawQuery
		gotPath = req.URL.Path
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"items":[{"id":"p1","label":"Alice"}],"total":1}`))
	})

	// when: search is called with q and class_id
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/abox/search?q=Ali&class_id=Person", nil)
	r.ServeHTTP(w, req)

	// then: the ontology service receives the search params
	if w.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
	if gotPath != "/api/v1/ontologies/proj-1/individuals" {
		t.Errorf("upstream path = %q", gotPath)
	}
	if !strings.Contains(gotQuery, "q=Ali") || !strings.Contains(gotQuery, "class_id=Person") {
		t.Errorf("upstream query = %q, want q=Ali and class_id=Person", gotQuery)
	}
}

// TestAboxSearch_MissingQuery_Returns400 verifies q is required.
func TestAboxSearch_MissingQuery_Returns400(t *testing.T) {
	// given: a router with a no-op upstream
	r := newAboxTestRouter(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })

	// when: search is called without q
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/abox/search", nil))

	// then: 400 is returned
	if w.Code != http.StatusBadRequest {
		t.Fatalf("status=%d, want 400", w.Code)
	}
}

// TestAboxCreate_ReturnsCommitIdHeader verifies commit ids are surfaced.
func TestAboxCreate_ReturnsCommitIdHeader(t *testing.T) {
	// given: an upstream returning a commit_id
	r := newAboxTestRouter(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"id":"p1","label":"Alice","commit_id":"commit-1"}`))
	})

	// when: an individual is created with a ref
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/abox/individuals?ref=feature/x", strings.NewReader(`{"label":"Alice","class_id":"Person"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-User-Id", "user-1")
	r.ServeHTTP(w, req)

	// then: the commit id is exposed as a header
	if w.Code != http.StatusCreated {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
	if got := w.Header().Get("x-commit-id"); got != "commit-1" {
		t.Errorf("x-commit-id = %q, want commit-1", got)
	}
}

// TestAboxBulkDelete_ConflictPassthrough verifies 409 conflict lists are
// passed through without mutation.
func TestAboxBulkDelete_ConflictPassthrough(t *testing.T) {
	// given: an upstream returning a conflict list
	r := newAboxTestRouter(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"deleted":[],"conflicts":[{"individual_id":"p1","dependent_count":2}],"cancelled":true}`))
	})

	// when: bulk delete is called
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/abox/bulk_delete", strings.NewReader(`{"individual_ids":["p1"]}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)

	// then: the conflict response is preserved
	if w.Code != http.StatusConflict {
		t.Fatalf("status=%d, want 409", w.Code)
	}
	if !strings.Contains(w.Body.String(), `"cancelled":true`) || !strings.Contains(w.Body.String(), "dependent_count") {
		t.Errorf("body = %s", w.Body.String())
	}
}

// TestAboxExportXlsx_EmptySelection_Returns400 verifies empty selection is
// rejected.
func TestAboxExportXlsx_EmptySelection_Returns400(t *testing.T) {
	// given: an ABox router
	r := newAboxTestRouter(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })

	// when: export is called with an empty selection
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/abox/export_xlsx", strings.NewReader(`{"individual_ids":[],"columns":["label"]}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)

	// then: 400 is returned
	if w.Code != http.StatusBadRequest {
		t.Fatalf("status=%d, want 400", w.Code)
	}
}

// TestAboxExportXlsx_ContainsSelectedRowsAndColumns verifies the workbook has
// exactly the selected individuals and columns.
func TestAboxExportXlsx_ContainsSelectedRowsAndColumns(t *testing.T) {
	// given: an upstream serving two individuals
	r := newAboxTestRouter(t, func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.HasSuffix(req.URL.Path, "/p1") {
			_, _ = w.Write([]byte(`{"id":"p1","label":"Alice","class_id":"Person","literal_values":[{"property_id":"age","value":"30"}]}`))
			return
		}
		_, _ = w.Write([]byte(`{"id":"p2","label":"Bob","class_id":"Person"}`))
	})

	// when: export requests p1 only with label + age columns
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/abox/export_xlsx", strings.NewReader(`{"individual_ids":["p1"],"columns":["label","age"]}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)

	// then: a valid XLSX zip contains only Alice and the selected columns
	if w.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
	if ct := w.Header().Get("Content-Type"); !strings.Contains(ct, "spreadsheetml") {
		t.Errorf("Content-Type = %q", ct)
	}
	zr, err := zip.NewReader(bytes.NewReader(w.Body.Bytes()), int64(w.Body.Len()))
	if err != nil {
		t.Fatalf("invalid xlsx zip: %v", err)
	}
	sheet := ""
	for _, f := range zr.File {
		if f.Name == "xl/worksheets/sheet1.xml" {
			rc, _ := f.Open()
			var buf bytes.Buffer
			_, _ = buf.ReadFrom(rc)
			rc.Close()
			sheet = buf.String()
		}
	}
	if !strings.Contains(sheet, "Alice") || !strings.Contains(sheet, "30") {
		t.Errorf("sheet missing selected values: %s", sheet)
	}
	if strings.Contains(sheet, "Bob") {
		t.Errorf("sheet contains unselected individual: %s", sheet)
	}
}

// TestAboxLinks_ForwardsToLinksEndpoint verifies linked-individual reads.
func TestAboxLinks_ForwardsToLinksEndpoint(t *testing.T) {
	// given: an upstream returning reference values
	var gotPath string
	r := newAboxTestRouter(t, func(w http.ResponseWriter, req *http.Request) {
		gotPath = req.URL.Path
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"property_id":"worksFor","target_id":"org-1","target_label":"Org"}]`))
	})

	// when: links are requested
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/abox/individuals/p1/links", nil))

	// then: the upstream links endpoint is called
	if w.Code != http.StatusOK || gotPath != "/api/v1/ontologies/proj-1/individuals/p1/links" {
		t.Fatalf("status=%d path=%q", w.Code, gotPath)
	}
	var links []map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &links); err != nil || len(links) != 1 {
		t.Errorf("links body = %s", w.Body.String())
	}
}
