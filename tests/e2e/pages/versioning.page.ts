import { type Page, expect } from '@playwright/test';

// Page Object Model for Versioning page
// Covers: screens 10–14 — Commits, Branches, Tags, Graph, Compare

export class VersioningPage {
  constructor(public readonly page: Page) {}

  async goto(ontologyId?: string, view?: string) {
    const id = ontologyId || 'test';
    const v = view || 'commits';
    		await this.page.goto(`/project/${id}/versioning/${v}`);
  }

  async switchTab(tab: string) {
    await this.page.getByRole('tab', { name: new RegExp(tab, 'i') }).click();
  }

  getCommits() {
    return this.page.locator('.commit-history__table tbody tr');
  }

  getBranches() {
    return this.page.locator('.branch-list__item');
  }

  getTags() {
    return this.page.locator('.tag-list__table tbody tr');
  }

  getGraphNodes() {
    return this.page.locator('.repo-graph__node');
  }

  getSemanticDiff() {
    return this.page.getByTestId('semantic-diff');
  }

  async toggleRawDiff() {
    await this.page.getByTestId('diff-mode-raw').click();
  }

  async swapRevisions() {
    await this.page.getByTestId('diff-swap').click();
  }
}
