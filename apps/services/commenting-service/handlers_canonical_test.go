// Validates: US-team.comments.feed
// Validates: US-team.comments.visibility
//
// Canonical comment scope tests for the commenting-service HTTP handlers.
package main

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"
)

type fakeCommentStore struct {
	createCalls int
	createdWith struct {
		ontologyID string
		entityID   string
		authorID   string
	}

	listCalls  int
	listedWith struct {
		ontologyID string
		entityID   string
		page       int
		pageSize   int
	}
	comments []Comment
	total    int

	countCalls    int
	filteredCalls int
	filteredWith  struct {
		ontologyID string
		entityID   string
	}
	countTotal int
}

func (f *fakeCommentStore) CreateComment(_ context.Context, ontologyID string, req CreateCommentRequest, authorID string) (*Comment, error) {
	f.createCalls++
	f.createdWith.ontologyID = ontologyID
	f.createdWith.entityID = req.EntityID
	f.createdWith.authorID = authorID
	return &Comment{
		ID:         "cmt-1",
		OntologyID: ontologyID,
		EntityID:   req.EntityID,
		EntityType: EntityType(req.EntityType),
		AuthorID:   authorID,
		Body:       req.Body,
		CreatedAt:  time.Unix(1, 0).UTC(),
		UpdatedAt:  time.Unix(1, 0).UTC(),
	}, nil
}

func (f *fakeCommentStore) GetComment(context.Context, string) (*Comment, error) { return nil, nil }

func (f *fakeCommentStore) UpdateComment(context.Context, string, UpdateCommentRequest) (*Comment, error) {
	return nil, nil
}

func (f *fakeCommentStore) DeleteComment(context.Context, string) error { return nil }

func (f *fakeCommentStore) ListCommentsByEntity(_ context.Context, ontologyID, entityID string, page, pageSize int) ([]Comment, int, error) {
	f.listCalls++
	f.listedWith.ontologyID = ontologyID
	f.listedWith.entityID = entityID
	f.listedWith.page = page
	f.listedWith.pageSize = pageSize
	return f.comments, f.total, nil
}

func (f *fakeCommentStore) getRepliesRaw(context.Context, string, string) ([]Comment, error) {
	return nil, nil
}

func (f *fakeCommentStore) ListCommentFeed(context.Context, string, *time.Time, string, int) ([]Comment, int, error) {
	return nil, 0, nil
}

func (f *fakeCommentStore) CountComments(context.Context) (int, error) {
	f.countCalls++
	return f.countTotal, nil
}

func (f *fakeCommentStore) CountCommentsFiltered(_ context.Context, ontologyID, entityID string) (int, error) {
	f.filteredCalls++
	f.filteredWith.ontologyID = ontologyID
	f.filteredWith.entityID = entityID
	return f.countTotal, nil
}

func canonicalTestMux(store commentStore) *http.ServeMux {
	mux := http.NewServeMux()
	registerCommentRoutes(mux, newCommentHandlers(store, nil))
	return mux
}

func TestGivenCanonicalOntologyPath_WhenCreatingComment_ThenStoreAndResponseUseCanonicalID(t *testing.T) {
	// given: a handler backed by a recording store
	store := &fakeCommentStore{}
	mux := canonicalTestMux(store)
	body := `{"entity_id":"Commit","entity_type":"class","body":"Canonical thread"}`

	// when: a comment is created under the canonical ontology id
	w := executeRequest(mux, http.MethodPost, "/api/v1/ontologies/onto-canonical/comments", []byte(body))

	// then: the canonical ontology id reaches the store and is returned once
	if w.Code != http.StatusCreated {
		t.Fatalf("status = %d, want 201 (body=%s)", w.Code, w.Body.String())
	}
	if store.createdWith.ontologyID != "onto-canonical" {
		t.Errorf("store ontology id = %q, want onto-canonical", store.createdWith.ontologyID)
	}
	if store.createdWith.entityID != "Commit" {
		t.Errorf("store entity id = %q, want Commit", store.createdWith.entityID)
	}
	var resp CommentResponse
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if resp.OntologyID != "onto-canonical" {
		t.Errorf("response ontology_id = %q, want onto-canonical", resp.OntologyID)
	}
}

func TestGivenCanonicalOntologyPath_WhenListingComments_ThenOnlyCanonicalScopeIsQueried(t *testing.T) {
	// given: a store containing one thread under the canonical ontology id
	store := &fakeCommentStore{
		comments: []Comment{{
			ID:         "cmt-root",
			OntologyID: "onto-canonical",
			EntityID:   "Commit",
			EntityType: EntityTypeClass,
			AuthorID:   "alice",
			Body:       "Root comment",
			CreatedAt:  time.Unix(1, 0).UTC(),
			UpdatedAt:  time.Unix(1, 0).UTC(),
		}},
		total: 1,
	}
	mux := canonicalTestMux(store)

	// when: comments are listed for the canonical ontology/entity pair
	w := executeRequest(mux, http.MethodGet, "/api/v1/ontologies/onto-canonical/comments?entity_id=Commit&page=1&page_size=50", nil)

	// then: the store is queried once with the canonical identifiers
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	if store.listCalls != 1 {
		t.Fatalf("list calls = %d, want 1", store.listCalls)
	}
	if store.listedWith.ontologyID != "onto-canonical" || store.listedWith.entityID != "Commit" {
		t.Errorf("store scope = (%q, %q), want (onto-canonical, Commit)", store.listedWith.ontologyID, store.listedWith.entityID)
	}
	var resp CommentListResponse
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if resp.Total != 1 || len(resp.Comments) != 1 {
		t.Errorf("response total=%d comments=%d, want 1/1", resp.Total, len(resp.Comments))
	}
	if resp.Comments[0].OntologyID != "onto-canonical" {
		t.Errorf("response ontology_id = %q, want onto-canonical", resp.Comments[0].OntologyID)
	}
}

func TestGivenFilteredCountQuery_WhenCountingComments_ThenFilteredCountReturned(t *testing.T) {
	// given: a store that distinguishes filtered and global counts
	store := &fakeCommentStore{countTotal: 11}
	mux := canonicalTestMux(store)

	// when: count is requested for a canonical ontology and entity
	w := executeRequest(mux, http.MethodGet, "/api/v1/comments/count?ontology_id=onto-canonical&entity_id=Commit", nil)

	// then: the filtered count path is used and returns the unique total
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	if store.filteredCalls != 1 || store.countCalls != 0 {
		t.Errorf("filtered=%d global=%d, want 1/0", store.filteredCalls, store.countCalls)
	}
	if store.filteredWith.ontologyID != "onto-canonical" || store.filteredWith.entityID != "Commit" {
		t.Errorf("filter = (%q, %q), want (onto-canonical, Commit)", store.filteredWith.ontologyID, store.filteredWith.entityID)
	}
	var resp map[string]int
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if resp["total"] != 11 {
		t.Errorf("total = %d, want 11", resp["total"])
	}
}

func TestGivenNoCountFilter_WhenCountingComments_ThenGlobalCountReturned(t *testing.T) {
	// given: a store with 11 unique comments
	store := &fakeCommentStore{countTotal: 11}
	mux := canonicalTestMux(store)

	// when: count is requested without filters
	w := executeRequest(mux, http.MethodGet, "/api/v1/comments/count", nil)

	// then: the global count path is used
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	if store.countCalls != 1 || store.filteredCalls != 0 {
		t.Errorf("global=%d filtered=%d, want 1/0", store.countCalls, store.filteredCalls)
	}
	var resp map[string]int
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if resp["total"] != 11 {
		t.Errorf("total = %d, want 11", resp["total"])
	}
}
