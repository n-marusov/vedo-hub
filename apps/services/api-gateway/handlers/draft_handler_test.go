// Validates: REQ-NFR-ui.usability.error-feedback
// Validates: specs/known-issues.md KI-071
package handlers

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/auth"
)

func closedTestDB(t *testing.T) *sql.DB {
	t.Helper()
	db, err := sql.Open("postgres", "postgres://invalid:invalid@127.0.0.1:1/invalid?sslmode=disable")
	if err != nil {
		t.Fatalf("open test db handle: %v", err)
	}
	if err := db.Close(); err != nil {
		t.Fatalf("close test db handle: %v", err)
	}
	return db
}

func newDraftTestRouter(h *DraftHandler) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.PUT("/api/v1/ontologies/:id/draft", func(c *gin.Context) {
		c.Set(ctxKeyResolvedProjectID, "proj-resolved")
		c.Set(string(auth.CtxKeyUserID), "draft-user")
		c.Next()
	}, h.HandlePutDraft)
	return r
}

// [ValidDraftBody]_[HandlePutDraft]_[PersistsAndReturnsCounts]
func TestDraftHandler_ValidBody_PersistsAndReturnsCounts(t *testing.T) {
	// given: a draft handler with an in-memory store
	store := NewDraftStore()
	handler := NewDraftHandlerWithStore(store)
	router := newDraftTestRouter(handler)
	body := `{"changes":{"fields":[{"field":"label","oldValue":"A","newValue":"B"},{"field":"comment","oldValue":null,"newValue":"x"}]}}`

	// when: PUT /api/v1/ontologies/:id/draft is called
	req := httptest.NewRequest(http.MethodPut, "/api/v1/ontologies/ont-1/draft", bytes.NewBufferString(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Idempotency-Key", "draft-key-1")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	// then: 200 with saved/changeCount and the draft stored under resolved scope
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
	}
	var resp struct {
		Saved       bool `json:"saved"`
		ChangeCount int  `json:"changeCount"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if !resp.Saved || resp.ChangeCount != 2 {
		t.Fatalf("response = %+v, want saved=true changeCount=2", resp)
	}
	stored, ok := store.Get("ont-1")
	if !ok {
		t.Fatal("draft was not stored")
	}
	if stored.ProjectID != "proj-resolved" || stored.ChangeCount != 2 {
		t.Fatalf("stored = %+v, want project=proj-resolved count=2", stored)
	}
}

// [InvalidDraftBody]_[HandlePutDraft]_[Returns400]
func TestDraftHandler_InvalidBody_Returns400(t *testing.T) {
	// given: a handler and a body missing changes.fields
	handler := NewDraftHandlerWithStore(NewDraftStore())
	router := newDraftTestRouter(handler)

	// when: the invalid payload is submitted
	req := httptest.NewRequest(http.MethodPut, "/api/v1/ontologies/ont-1/draft", bytes.NewBufferString(`{"changes":{}}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	// then: 400 with the domain error code
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body=%s", rec.Code, rec.Body.String())
	}
	if !bytes.Contains(rec.Body.Bytes(), []byte(DraftInvalidBodyCode)) {
		t.Fatalf("body missing %s: %s", DraftInvalidBodyCode, rec.Body.String())
	}
}

// [ExistingDraft]_[HandlePutDraftTwice]_[OverwritesByOntologyId]
func TestDraftHandler_RepeatedSave_OverwritesDraft(t *testing.T) {
	// given: a stored draft
	store := NewDraftStore()
	handler := NewDraftHandlerWithStore(store)
	router := newDraftTestRouter(handler)
	first := httptest.NewRequest(http.MethodPut, "/api/v1/ontologies/ont-1/draft", bytes.NewBufferString(`{"changes":{"fields":[{"field":"a"}]}}`))
	first.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(httptest.NewRecorder(), first)

	// when: a second save replaces the change set
	second := httptest.NewRequest(http.MethodPut, "/api/v1/ontologies/ont-1/draft", bytes.NewBufferString(`{"changes":{"fields":[{"field":"b"},{"field":"c"},{"field":"d"}]}}`))
	second.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, second)

	// then: one record exists with the new count
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	stored, ok := store.Get("ont-1")
	if !ok || stored.ChangeCount != 3 {
		t.Fatalf("stored = %+v ok=%v, want count=3", stored, ok)
	}
}

// [StoreError]_[HandlePutDraft]_[Returns500]
func TestDraftHandler_StoreError_Returns500(t *testing.T) {
	// given: a store whose database is closed (persistence failure)
	db := closedTestDB(t)
	store := NewDraftStore()
	store.db = db
	handler := NewDraftHandlerWithStore(store)
	router := newDraftTestRouter(handler)

	// when: a valid draft is submitted
	req := httptest.NewRequest(http.MethodPut, "/api/v1/ontologies/ont-1/draft", bytes.NewBufferString(`{"changes":{"fields":[{"field":"a"}]}}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	// then: 500 and nothing stored in memory
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500; body=%s", rec.Code, rec.Body.String())
	}
	if _, ok := store.Get("ont-1"); ok {
		t.Fatal("failed save must not mutate the in-memory store")
	}
}

func TestDraftStore_WhenContextCanceled_ReturnsError(t *testing.T) {
	// given: a store backed by a closed pool
	store := NewDraftStore()
	store.db = closedTestDB(t)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	// when: saving with a canceled context
	err := store.Save(ctx, DraftRecord{OntologyID: "ont-x", ProjectID: "proj-x", Changes: json.RawMessage(`{}`)})

	// then: the persistence error is returned
	if err == nil {
		t.Fatal("expected error from closed pool")
	}
}
