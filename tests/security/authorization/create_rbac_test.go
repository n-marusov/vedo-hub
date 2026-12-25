//go:build integration

// RBAC create-endpoint tests — strict status assertions for viewer/guest denial.
//
// Validates: REQ-NFR-security.functional-suitability.organization-access-model
// Validates: REQ-FR-org.organization.project-creation
// Validates: REQ-FR-org.organization.group-crud

package authorization

import (
	"fmt"
	"net/http"
	"testing"
	"time"
)

func TestCreateEndpoints_ReadOnlyRolesForbidden_OwnerAllowed(t *testing.T) {
	viewerJWT, ok := setupTest(t, userViewerA)
	if !ok || viewerJWT == "" {
		t.Skip("test API not available")
	}
	guestJWT, _ := setupTest(t, userOutsiderA)
	ownerJWT, _ := setupTest(t, userOwnerA)

	denied := []struct {
		name string
		jwt  string
		path string
		body string
		key  string
	}{
		{
			name: "viewer creates project",
			jwt:  viewerJWT,
			path: "/projects",
			body: `{"name":"viewer-project","visibility":"Private"}`,
			key:  "11111111-aaaa-4aaa-8aaa-000000000001",
		},
		{
			name: "viewer creates group",
			jwt:  viewerJWT,
			path: "/groups",
			body: `{"name":"viewer-group","visibility":"private"}`,
			key:  "11111111-aaaa-4aaa-8aaa-000000000002",
		},
		{
			name: "guest creates project",
			jwt:  guestJWT,
			path: "/projects",
			body: `{"name":"guest-project","visibility":"Private"}`,
			key:  "11111111-aaaa-4aaa-8aaa-000000000003",
		},
		{
			name: "guest creates group",
			jwt:  guestJWT,
			path: "/groups",
			body: `{"name":"guest-group","visibility":"private"}`,
			key:  "11111111-aaaa-4aaa-8aaa-000000000004",
		},
	}
	for _, tc := range denied {
		t.Run(tc.name, func(t *testing.T) {
			resp := doRequest(t, http.MethodPost, apiBase+tc.path, []byte(tc.body), tc.jwt, tc.key)
			defer resp.Body.Close()
			assertStatusStrict(t, resp, http.StatusForbidden, tc.name)
		})
	}

	t.Run("anonymous creates project returns 401", func(t *testing.T) {
		resp := doRequest(t, http.MethodPost, apiBase+"/projects", []byte(`{"name":"anon-project"}`), "", "11111111-aaaa-4aaa-8aaa-000000000005")
		defer resp.Body.Close()
		assertStatusStrict(t, resp, http.StatusUnauthorized, "anonymous create project")
	})

	t.Run("owner creates group succeeds", func(t *testing.T) {
		suffix := fmt.Sprintf("%d", time.Now().UnixNano())
		body := fmt.Sprintf(`{"name":"owner-create-%s","visibility":"private"}`, suffix)
		resp := doRequest(t, http.MethodPost, apiBase+"/groups", []byte(body), ownerJWT, "11111111-aaaa-4aaa-8aaa-000000000006")
		defer resp.Body.Close()
		assertStatusStrict(t, resp, http.StatusCreated, "owner create group")
	})
}
