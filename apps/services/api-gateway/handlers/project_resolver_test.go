package handlers

// Validates: ADR-DES.API.organization-rest-endpoints
// Validates: ADR-DES.API.rest-gitlab-alignment

import (
	"testing"

	authv1 "vedo-core/src/services/shared/proto/auth/v1"
)

func TestMatchProjectIdentifier_ResolvesUUIDOntologyAndSlug(t *testing.T) {
	// given: a visible project with distinct project/ontology UUIDs and a slug
	projects := []*authv1.Scope{{
		Id:         "44444444-4444-4444-8444-444444444444",
		OntologyId: "00000000-0000-0000-0000-0000000000aa",
		Slug:       "demo-project",
	}}

	cases := []struct {
		name string
		raw  string
		want string
		ok   bool
	}{
		{"project id", "44444444-4444-4444-8444-444444444444", "44444444-4444-4444-8444-444444444444", true},
		{"paired ontology id", "00000000-0000-0000-0000-0000000000aa", "44444444-4444-4444-8444-444444444444", true},
		{"slug case-insensitive", "Demo-Project", "44444444-4444-4444-8444-444444444444", true},
		{"unknown slug", "missing", "", false},
		{"empty input", "", "", false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			// when: the identifier is matched against visible projects
			got, ok := matchProjectIdentifier(projects, tc.raw)

			// then: the canonical project id (or no match) is returned
			if ok != tc.ok || got != tc.want {
				t.Errorf("matchProjectIdentifier(%q) = (%q, %v), want (%q, %v)", tc.raw, got, ok, tc.want, tc.ok)
			}
		})
	}
}

func TestClassifyProjectIdentifier_ReportsKindWithoutExposingValue(t *testing.T) {
	// given/when: UUID-shaped and slug-shaped identifiers
	if got := classifyProjectIdentifier("44444444-4444-4444-8444-444444444444"); got != "uuid" {
		t.Errorf("uuid classification = %q, want uuid", got)
	}
	if got := classifyProjectIdentifier("demo-project"); got != "slug" {
		t.Errorf("slug classification = %q, want slug", got)
	}
}
