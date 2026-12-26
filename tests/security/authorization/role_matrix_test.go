//go:build integration

// Role matrix BOLA/BFLA regression — Owner, Maintainer, Developer, Reporter, Guest.
//
// Validates: BR-auth.role-ladder
// Validates: REQ-NFR-SECURITY.organization-access-model
// Validates: ADR-DES.SECURITY.gitlab-like-organization-model

package authorization

import (
	"fmt"
	"net/http"
	"testing"
)

func ensureOrFail(t *testing.T, token, name, parentID, visibility string) string {
	t.Helper()
	id, err := ensureGroup(token, name, parentID, visibility)
	if err != nil {
		t.Fatalf("ensure group %s: %v", name, err)
	}
	return id
}

func createProjectOrFail(t *testing.T, token, name, groupID string) string {
	t.Helper()
	id, err := ensureProject(token, name, groupID, "private")
	if err != nil {
		t.Fatalf("ensure project %s: %v", name, err)
	}
	return id
}

// TestRoleMatrix_ProjectAccess_EnforcesLadder verifies the project role matrix:
// every member role can read the private project (BOLA positive), while only
// Owner can manage membership and delete the project (BFLA boundary).
func TestRoleMatrix_ProjectAccess_EnforcesLadder(t *testing.T) {
	roles := []struct {
		name  string
		alias string
	}{
		{"Owner", userOwnerA},
		{"Maintainer", userMaintainerA},
		{"Developer", userDeveloperA},
		{"Reporter", userReporterA},
		{"Guest", userGuestA},
	}

	for _, role := range roles {
		t.Run(role.name, func(t *testing.T) {
			// given: a member of proj_private_A with the matrix role
			jwt, ok := setupTest(t, role.alias)
			if !ok {
				return
			}

			// when: the member reads the private project
			readResp := doRequest(t, http.MethodGet, apiBase+"/projects/"+projPrivateA, nil, jwt, "")
			if readResp == nil {
				return
			}
			readResp.Body.Close()

			// then: read is allowed for every member role
			assertStatusStrict(t, readResp, http.StatusOK, role.name+": member reads private project")

			// Owner destructive path is covered by the disposable-project test.
			if role.name == "Owner" {
				return
			}

			// when: the member attempts an Owner-only destructive action
			delResp := doRequest(
				t,
				http.MethodDelete,
				apiBase+"/projects/"+projPrivateA,
				nil,
				jwt,
				idemKey("role-matrix-delete-"+role.name),
			)
			if delResp == nil {
				return
			}
			delBody := readBody(t, delResp)
			delResp.Body.Close()

			// then: non-owners are denied with 403 (never 404/500)
			assertStatusStrict(t, delResp, http.StatusForbidden, role.name+": delete project denied")
			assertNotStatus(t, delResp, http.StatusNotFound, role.name+": must not return 404")
			if delBody == "" {
				t.Fatalf("%s: expected error body on denied delete", role.name)
			}
		})
	}
}

// TestRoleMatrix_OwnerDeletesDisposableProject_Returns204 verifies the positive
// Owner path on a project created for this test.
func TestRoleMatrix_OwnerDeletesDisposableProject_Returns204(t *testing.T) {
	// given: an Owner creates a disposable project in a private group
	ownerJWT, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}
	groupID := ensureOrFail(t, ownerJWT, "group_parent", "", "private")
	projectName := fmt.Sprintf("role_matrix_disposable_%s", randomSuffix())
	projectID := createProjectOrFail(t, ownerJWT, projectName, groupID)

	// when: the Owner deletes the project
	resp := doRequest(t, http.MethodDelete, apiBase+"/projects/"+projectID, nil, ownerJWT, idemKey("owner-delete-"+projectName))
	if resp == nil {
		return
	}
	resp.Body.Close()

	// then: deletion succeeds (200/204) and never 403/404/500
	assertStatusOneOfStrict(t, resp, "Owner deletes disposable project", http.StatusOK, http.StatusNoContent)
}

// TestRoleMatrix_OutsiderCrossTenant_Returns403 verifies a tenant_B member
// cannot read or mutate a tenant_A private project.
func TestRoleMatrix_OutsiderCrossTenant_Returns403(t *testing.T) {
	// given: a tenant_B viewer
	jwt, ok := setupTest(t, userViewerB)
	if !ok {
		return
	}

	// when: the tenant_B viewer reads a tenant_A private project
	resp := doRequest(t, http.MethodGet, apiBase+"/projects/"+projPrivateA, nil, jwt, "")
	if resp == nil {
		return
	}
	body := readBody(t, resp)
	resp.Body.Close()

	// then: strict 403 with non-disclosure error code
	assertStatusStrict(t, resp, http.StatusForbidden, "cross-tenant project read")
	assertBodyContainsStrict(t, body, errObjectNotFoundAccessDenied, "cross-tenant project read: error code")
}
