// Validates: US-git.branches.create-merge
// Validates: US-git.commits.compare
import { test, expect } from '@playwright/test';

// @skip — Feature not implemented in MVP: MR lifecycle (create branch → MR → merge) is
// M10 (Collaboration & Review 1.0) per ADR-DES.API.rest-gitlab-alignment. Commit diff
// view is partially covered by active versioning-tabs smoke tests.
// Milestones: M10 (Collaboration & Review 1.0 — MR lifecycle UI, commit comparison view).
// Disposition (M7 Task 5): post-MVP suite — stays skipped; branch/commit API paths are
// covered by active M7 demo-chain spec and ontology-lifecycle.spec.ts.
test.describe.skip('Git — versioning workflow (branches, commits, compare)', () => {
  test('US-git.branches.create-merge: create branch and merge via MR', async ({ page }) => {
    // TODO: Create branch → make changes → create MR → merge → verify
  });

  test('US-git.commits.compare: compare two commits side-by-side', async ({ page }) => {
    // TODO: Open commit history → select two commits → verify diff view
  });
});
