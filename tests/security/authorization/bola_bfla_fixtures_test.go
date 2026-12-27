//go:build integration

package authorization

import (
	"testing"
)

// BOLA/BFLA/IDOR negative gates — real HTTP dispatch against the test stack.
//
// Validates: REQ-NFR-SECURITY.bola-bfla-negative-tests
// Validates: ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate
// Validates: BR-action.negative-test-mandate

// TestBOLA_CrossTenant_Returns403 verifies a tenant_A viewer cannot read a
// private ontology owned by tenant_B.
func TestBOLA_CrossTenant_Returns403(t *testing.T) {
	// given: a tenant_A viewer and a private ontology in tenant_B
	jwt, ok := setupTest(t, userViewerA)
	if !ok {
		return
	}

	// when: the viewer reads the foreign ontology by id
	resp := doRequest(t, "GET", apiBase+"/ontologies/"+ontB, nil, jwt, "")
	if resp == nil {
		return
	}
	defer resp.Body.Close()
	body := readBody(t, resp)

	// then: strict 403 with non-disclosure error code
	assertStatusStrict(t, resp, 403, "BOLA_CROSS_TENANT: foreign ontology read")
	assertBodyContainsStrict(t, body, errObjectNotFoundAccessDenied, "BOLA_CROSS_TENANT: error code")
}

// TestBOLA_CrossObject_Returns403 verifies an authenticated outsider cannot
// read a private project they are not a member of.
func TestBOLA_CrossObject_Returns403(t *testing.T) {
	// given: an authenticated outsider and a private project in the same tenant
	jwt, ok := setupTest(t, userOutsiderA)
	if !ok {
		return
	}

	// when: the outsider reads the private project
	resp := doRequest(t, "GET", apiBase+"/projects/"+projPrivateA, nil, jwt, "")
	if resp == nil {
		return
	}
	defer resp.Body.Close()
	body := readBody(t, resp)

	// then: strict 403 with non-disclosure error code
	assertStatusStrict(t, resp, 403, "BOLA_CROSS_OBJECT: private project read")
	assertBodyContainsStrict(t, body, errObjectNotFoundAccessDenied, "BOLA_CROSS_OBJECT: error code")
}

// TestBFLA_FunctionLevel_Returns403 verifies a read-only viewer cannot delete
// an ontology (function-level authorization boundary).
func TestBFLA_FunctionLevel_Returns403(t *testing.T) {
	// given: a viewer member of proj_private_A
	jwt, ok := setupTest(t, userViewerA)
	if !ok {
		return
	}

	// when: the viewer attempts to delete the ontology
	resp := doRequest(t, "DELETE", apiBase+"/ontologies/"+ontA, nil, jwt, "77777777-7777-7777-7777-777777777777")
	if resp == nil {
		return
	}
	defer resp.Body.Close()
	body := readBody(t, resp)

	// then: strict 403, never 200/404/500
	assertStatusStrict(t, resp, 403, "BFLA: viewer deletes ontology")
	assertNotStatus(t, resp, 404, "BFLA: must not return 404")
	assertNotStatus(t, resp, 500, "BFLA: must not return 500")
	if body == "" {
		t.Fatal("BFLA: expected an error body")
	}
}

// TestIDOR_GuessableIdentifier_Returns403 verifies a guessed object id returns
// 403 non-disclosure (never 404) so resource existence is not revealed.
func TestIDOR_GuessableIdentifier_Returns403(t *testing.T) {
	// given: a tenant_A viewer and a guessed UUID
	jwt, ok := setupTest(t, userViewerA)
	if !ok {
		return
	}

	// when: the viewer requests the guessed ontology id
	resp := doRequest(t, "GET", apiBase+"/ontologies/00000000-0000-0000-0000-000000000099", nil, jwt, "")
	if resp == nil {
		return
	}
	defer resp.Body.Close()
	body := readBody(t, resp)

	// then: strict 403 with object-not-found-or-denied
	assertStatusStrict(t, resp, 403, "IDOR_GUESSABLE: guessed ontology id")
	assertNotStatus(t, resp, 404, "IDOR_GUESSABLE: must not return 404")
	assertBodyContainsStrict(t, body, errObjectNotFoundAccessDenied, "IDOR_GUESSABLE: error code")
}

// TestAuthorizationNegativeTests_NeverReturn404Or500 verifies the full negative
// matrix never leaks existence with 404 or crashes with 500.
func TestAuthorizationNegativeTests_NeverReturn404Or500(t *testing.T) {
	// given: representative cross-tenant, IDOR, and BFLA requests
	viewerJWT, ok := setupTest(t, userViewerA)
	if !ok {
		return
	}
	outsiderJWT := getJWT(t, userOutsiderA)

	requests := []struct {
		name   string
		method string
		path   string
		jwt    string
	}{
		{"cross_tenant_ontology", "GET", "/ontologies/" + ontB, viewerJWT},
		{"cross_object_project", "GET", "/projects/" + projPrivateA, outsiderJWT},
		{"cross_tenant_branch", "GET", "/branches/" + branchFeatureB, viewerJWT},
		{"idor_guessed_uuid", "GET", "/ontologies/00000000-0000-0000-0000-000000000099", viewerJWT},
		{"bfla_viewer_delete", "DELETE", "/ontologies/" + ontA, viewerJWT},
	}

	for _, req := range requests {
		t.Run(req.name, func(t *testing.T) {
			// when: the negative request is dispatched
			resp := doRequest(t, req.method, apiBase+req.path, nil, req.jwt, "88888888-8888-8888-8888-888888888888")
			if resp == nil {
				return
			}
			resp.Body.Close()

			// then: the response is 403, never 404 or 500
			assertStatusStrict(t, resp, 403, req.name)
		})
	}
}
