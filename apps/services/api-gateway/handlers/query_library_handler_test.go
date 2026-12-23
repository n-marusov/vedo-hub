package handlers

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

// Validates: US-browse.search.save-sparql-query
// Validates: REQ-FR-api.contract.query-export-api
// Validates: REQ-FR-data.model.query-export-format
// Validates: REQ-FR-data.model.query-export-content

func newQueryLibraryRouter(t *testing.T) (*gin.Engine, *QueryLibraryHandler) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	h := NewQueryLibraryHandler(NewQueryLibraryStore())
	r := gin.New()
	withUser := func(c *gin.Context) {
		c.Set("auth_user_id", c.GetHeader("X-User-Id"))
		c.Next()
	}
	r.Use(withUser)
	r.GET("/api/v1/projects/:id/saved_queries", h.HandleListSavedQueries)
	r.POST("/api/v1/projects/:id/saved_queries", h.HandleCreateSavedQuery)
	r.GET("/api/v1/projects/:id/saved_queries/:queryId", h.HandleGetSavedQuery)
	r.PUT("/api/v1/projects/:id/saved_queries/:queryId", h.HandleUpdateSavedQuery)
	r.DELETE("/api/v1/projects/:id/saved_queries/:queryId", h.HandleDeleteSavedQuery)
	r.POST("/api/v1/user/queries/export", h.HandleCreateExport)
	r.GET("/api/v1/user/queries/export/:jobId", h.HandleGetExport)
	r.GET("/api/v1/user/queries/export/:jobId/download", h.HandleDownloadExport)
	return r, h
}

func doJSON(r *gin.Engine, method, path, user, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-User-Id", user)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func createSavedQuery(t *testing.T, r *gin.Engine, user, project, name, dialect, visibility string) SavedQuery {
	t.Helper()
	payload := map[string]any{
		"name":       name,
		"dialect":    dialect,
		"query_text": "SELECT ?s WHERE { ?s ?p ?o } LIMIT 10",
		"visibility": visibility,
		"tags":       []string{"demo"},
	}
	b, _ := json.Marshal(payload)
	w := doJSON(r, http.MethodPost, "/api/v1/projects/"+project+"/saved_queries", user, string(b))
	if w.Code != http.StatusCreated {
		t.Fatalf("create saved query status = %d, want 201 (body=%s)", w.Code, w.Body.String())
	}
	var q SavedQuery
	if err := json.Unmarshal(w.Body.Bytes(), &q); err != nil {
		t.Fatalf("invalid saved query JSON: %v", err)
	}
	return q
}

// TestSavedQuery_CRUD_OwnerCanListAndReload verifies a saved query survives a
// fresh list call and can be updated/deleted by its owner.
func TestSavedQuery_CRUD_OwnerCanListAndReload(t *testing.T) {
	// given: a saved query created by user-1
	r, _ := newQueryLibraryRouter(t)
	created := createSavedQuery(t, r, "user-1", "proj-1", "People", "sparql", "private")

	// when: the owner lists and reloads the query
	listW := doJSON(r, http.MethodGet, "/api/v1/projects/proj-1/saved_queries", "user-1", "")
	getW := doJSON(r, http.MethodGet, "/api/v1/projects/proj-1/saved_queries/"+created.ID, "user-1", "")

	// then: both return the stored query
	if listW.Code != http.StatusOK || !strings.Contains(listW.Body.String(), created.ID) {
		t.Fatalf("list status=%d body=%s", listW.Code, listW.Body.String())
	}
	if getW.Code != http.StatusOK {
		t.Fatalf("get status=%d body=%s", getW.Code, getW.Body.String())
	}
	var loaded SavedQuery
	if err := json.Unmarshal(getW.Body.Bytes(), &loaded); err != nil {
		t.Fatalf("invalid get JSON: %v", err)
	}
	if loaded.Name != "People" || loaded.QueryText == "" {
		t.Errorf("loaded query = %+v", loaded)
	}

	// when: the owner updates and deletes it
	updateW := doJSON(r, http.MethodPut, "/api/v1/projects/proj-1/saved_queries/"+created.ID, "user-1",
		`{"name":"People v2","dialect":"sparql","query_text":"SELECT ?x WHERE { ?x ?p ?o }","visibility":"project"}`)
	deleteW := doJSON(r, http.MethodDelete, "/api/v1/projects/proj-1/saved_queries/"+created.ID, "user-1", "")

	// then: update succeeds and delete removes it
	if updateW.Code != http.StatusOK || !strings.Contains(updateW.Body.String(), "People v2") {
		t.Fatalf("update status=%d body=%s", updateW.Code, updateW.Body.String())
	}
	if deleteW.Code != http.StatusNoContent {
		t.Fatalf("delete status=%d want 204", deleteW.Code)
	}
	afterW := doJSON(r, http.MethodGet, "/api/v1/projects/proj-1/saved_queries/"+created.ID, "user-1", "")
	if afterW.Code != http.StatusNotFound {
		t.Errorf("get after delete status=%d, want 404", afterW.Code)
	}
}

// TestSavedQuery_CrossUser_PrivateDeniedProjectVisibleAllowed verifies ownership
// and visibility rules.
func TestSavedQuery_CrossUser_PrivateDeniedProjectVisibleAllowed(t *testing.T) {
	// given: one private and one project-visible query owned by user-1
	r, _ := newQueryLibraryRouter(t)
	privateQ := createSavedQuery(t, r, "user-1", "proj-1", "Private", "sparql", "private")
	projectQ := createSavedQuery(t, r, "user-1", "proj-1", "Shared", "sparql", "project")

	// when: user-2 reads both
	privateW := doJSON(r, http.MethodGet, "/api/v1/projects/proj-1/saved_queries/"+privateQ.ID, "user-2", "")
	projectW := doJSON(r, http.MethodGet, "/api/v1/projects/proj-1/saved_queries/"+projectQ.ID, "user-2", "")

	// then: private is denied and project-visible is readable
	if privateW.Code != http.StatusForbidden {
		t.Errorf("private cross-user status=%d, want 403", privateW.Code)
	}
	if projectW.Code != http.StatusOK {
		t.Errorf("project-visible cross-user status=%d, want 200", projectW.Code)
	}
}

// TestQueryExport_Archive_ContainsManifestQueriesAndChecksums verifies the ZIP
// structure and that only the requesting user's queries are exported.
func TestQueryExport_Archive_ContainsManifestQueriesAndChecksums(t *testing.T) {
	// given: user-1 has a SPARQL query and a CYPHER query; user-2 has another
	r, _ := newQueryLibraryRouter(t)
	sparqlQ := createSavedQuery(t, r, "user-1", "proj-1", "People", "sparql", "private")
	cypherQ := createSavedQuery(t, r, "user-1", "proj-1", "Graph", "cypher", "private")
	otherQ := createSavedQuery(t, r, "user-2", "proj-1", "Other", "sparql", "private")

	// when: user-1 starts an export and downloads it
	createW := doJSON(r, http.MethodPost, "/api/v1/user/queries/export", "user-1", "{}")
	if createW.Code != http.StatusAccepted {
		t.Fatalf("create export status=%d body=%s", createW.Code, createW.Body.String())
	}
	var created map[string]any
	_ = json.Unmarshal(createW.Body.Bytes(), &created)
	jobID, _ := created["job_id"].(string)
	if jobID == "" {
		t.Fatalf("missing job_id: %s", createW.Body.String())
	}
	statusW := doJSON(r, http.MethodGet, "/api/v1/user/queries/export/"+jobID, "user-1", "")
	if statusW.Code != http.StatusOK || !strings.Contains(statusW.Body.String(), `"status":"ready"`) {
		t.Fatalf("status=%d body=%s", statusW.Code, statusW.Body.String())
	}
	downloadW := doJSON(r, http.MethodGet, "/api/v1/user/queries/export/"+jobID+"/download", "user-1", "")
	if downloadW.Code != http.StatusOK {
		t.Fatalf("download status=%d body=%s", downloadW.Code, downloadW.Body.String())
	}

	// then: the ZIP contains manifest, query files, metadata CSV, and valid checksums
	zr, err := zip.NewReader(bytes.NewReader(downloadW.Body.Bytes()), int64(downloadW.Body.Len()))
	if err != nil {
		t.Fatalf("invalid zip: %v", err)
	}
	files := make(map[string][]byte)
	for _, f := range zr.File {
		rc, err := f.Open()
		if err != nil {
			t.Fatalf("open zip member %s: %v", f.Name, err)
		}
		data, _ := io.ReadAll(rc)
		rc.Close()
		files[f.Name] = data
	}
	for _, want := range []string{
		"manifest.json",
		"metadata/queries.csv",
		"sparql/" + sparqlQ.ID + ".sparql",
		"cypher/" + cypherQ.ID + ".cypher",
	} {
		if _, ok := files[want]; !ok {
			t.Errorf("zip missing %s (files=%v)", want, keys(files))
		}
	}
	if _, ok := files["sparql/"+otherQ.ID+".sparql"]; ok {
		t.Errorf("export leaked another user's query")
	}
	var manifest QueryExportManifest
	if err := json.Unmarshal(files["manifest.json"], &manifest); err != nil {
		t.Fatalf("invalid manifest JSON: %v", err)
	}
	if manifest.QueryCount != 2 {
		t.Errorf("manifest query_count = %d, want 2", manifest.QueryCount)
	}
	for name, expected := range manifest.Checksums {
		sum := sha256.Sum256(files[name])
		if hex.EncodeToString(sum[:]) != expected {
			t.Errorf("checksum mismatch for %s", name)
		}
	}
}

func keys(m map[string][]byte) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}

// TestQueryExport_CrossUserDownload_Returns403 verifies export ownership.
func TestQueryExport_CrossUserDownload_Returns403(t *testing.T) {
	// given: an export job created by user-1
	r, _ := newQueryLibraryRouter(t)
	createSavedQuery(t, r, "user-1", "proj-1", "People", "sparql", "private")
	createW := doJSON(r, http.MethodPost, "/api/v1/user/queries/export", "user-1", "{}")
	var created map[string]any
	_ = json.Unmarshal(createW.Body.Bytes(), &created)
	jobID := created["job_id"].(string)

	// when: user-2 tries to download it
	w := doJSON(r, http.MethodGet, "/api/v1/user/queries/export/"+jobID+"/download", "user-2", "")

	// then: access is denied
	if w.Code != http.StatusForbidden {
		t.Fatalf("status=%d, want 403", w.Code)
	}
}

// TestQueryExport_Retention_ExpiresDownloadAfter7DaysAndPurgesAfter30 verifies
// the 7/30-day retention hooks.
func TestQueryExport_Retention_ExpiresDownloadAfter7DaysAndPurgesAfter30(t *testing.T) {
	// given: an export created at a fixed time
	r, h := newQueryLibraryRouter(t)
	base := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	h.Store().SetClock(func() time.Time { return base })
	createSavedQuery(t, r, "user-1", "proj-1", "People", "sparql", "private")
	createW := doJSON(r, http.MethodPost, "/api/v1/user/queries/export", "user-1", "{}")
	var created map[string]any
	_ = json.Unmarshal(createW.Body.Bytes(), &created)
	jobID := created["job_id"].(string)

	// when: 8 days pass
	h.Store().SetClock(func() time.Time { return base.Add(8 * 24 * time.Hour) })
	downloadW := doJSON(r, http.MethodGet, "/api/v1/user/queries/export/"+jobID+"/download", "user-1", "")
	statusW := doJSON(r, http.MethodGet, "/api/v1/user/queries/export/"+jobID, "user-1", "")

	// then: the download link is expired
	if downloadW.Code != http.StatusGone {
		t.Errorf("download after 8 days status=%d, want 410", downloadW.Code)
	}
	if statusW.Code != http.StatusGone {
		t.Errorf("status after 8 days = %d, want 410", statusW.Code)
	}

	// when: 31 days pass
	h.Store().SetClock(func() time.Time { return base.Add(31 * 24 * time.Hour) })
	purgedW := doJSON(r, http.MethodGet, "/api/v1/user/queries/export/"+jobID, "user-1", "")

	// then: job metadata is purged
	if purgedW.Code != http.StatusNotFound {
		t.Errorf("status after 31 days = %d, want 404", purgedW.Code)
	}
}

// TestQueryExport_RateLimit_Returns429OnSixthExport verifies the 5/hour limit.
func TestQueryExport_RateLimit_Returns429OnSixthExport(t *testing.T) {
	// given: a fixed clock and five successful export requests
	r, h := newQueryLibraryRouter(t)
	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	h.Store().SetClock(func() time.Time { return now })
	createSavedQuery(t, r, "user-1", "proj-1", "People", "sparql", "private")
	for i := range 5 {
		w := doJSON(r, http.MethodPost, "/api/v1/user/queries/export", "user-1", "{}")
		if w.Code != http.StatusAccepted {
			t.Fatalf("export %d status=%d", i+1, w.Code)
		}
	}

	// when: a sixth export is requested within the hour
	sixth := doJSON(r, http.MethodPost, "/api/v1/user/queries/export", "user-1", "{}")

	// then: the rate limit rejects it
	if sixth.Code != http.StatusTooManyRequests {
		t.Fatalf("sixth export status=%d, want 429", sixth.Code)
	}
	if sixth.Header().Get("Retry-After") == "" {
		t.Errorf("missing Retry-After header")
	}
}
