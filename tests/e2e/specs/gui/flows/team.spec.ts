// Validates: US-team.comments.visibility
// Validates: US-team.reviews.approve
// Validates: US-projects.lifecycle.fork
import { test, expect } from '@playwright/test';

// @skip — Feature not implemented in MVP: merge request review/approval workflow and
// comment visibility enforcement are M10 (Collaboration & Review 1.0). Fork is covered
// by API security tests (tests/security/authorization/fork_bola_test.go).
// Milestones: M10 (Collaboration & Review 1.0 — review/approval UI, comment visibility).
// Disposition (M7 Task 5): post-MVP suite — stays skipped; fork API path is covered by
// the active M7 demo-chain spec and security fork tests.
test.describe.skip('Team & Projects — collaboration and project management', () => {
  test('US-team.comments.visibility: enforce comment visibility by access rights', async ({ page }) => {
    // TODO: Login as viewer → verify restricted comments hidden → login as owner → verify visible
  });

  test('US-team.reviews.approve: approve ontology merge request', async ({ page }) => {
    // TODO: Open MR → review changes → approve → verify MR status
  });

  test('US-projects.lifecycle.fork: fork an ontology project', async ({ page }) => {
    // TODO: Open project → fork → verify new fork appears in user projects
  });
});
