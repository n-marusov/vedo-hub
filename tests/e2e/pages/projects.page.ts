import { type Page, expect } from '@playwright/test';

// Page Object Model for Projects page
// Covers: screen 5 — Projects list with search, sort, and navigation

export class ProjectsPage {
  constructor(public readonly page: Page) {}

  async goto() {
    await this.page.goto('/dashboard/projects');
  }

  getProjects() {
    return this.page.locator('.pp-row');
  }

  async search(query: string) {
    const search = this.page.getByRole('searchbox', { name: /search projects/i });
    if (await search.isVisible({ timeout: 1000 }).catch(() => false)) {
      await search.fill(query);
    } else {
      await this.page.locator('.pp-search-input').fill(query);
    }
    await this.page.keyboard.press('Enter');
  }

  async sortBy(field: string, dir: 'asc' | 'desc') {
    await this.page.getByRole('button', { name: new RegExp(field, 'i') }).click();
    if (dir === 'desc') {
      await this.page.getByRole('button', { name: new RegExp(field, 'i') }).click();
    }
  }

  async clickProject(name: string) {
    // Use .first() — the API can return duplicate names (e.g. stale rows from
    // earlier runs); clicking the first match is the intent here.
    await this.page.locator('.pp-row', { hasText: name }).first().click();
  }

  getProjectCount(): Promise<number> {
    return this.page.locator('.pp-row').count();
  }

  getVisibilityIcons() {
    return this.page.locator('.pp-visibility-icon');
  }
}
