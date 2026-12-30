import { type Locator, type Page, expect } from '@playwright/test';

// Page Object Model for global search and command palette.
export class SearchPage {
  constructor(public readonly page: Page) {}

  async gotoInline(query?: string) {
    const target = query ? `/search?q=${encodeURIComponent(query)}` : '/search';
    await this.page.goto(target);
  }

  getInlinePanel(): Locator {
    return this.page.getByTestId('search-inline');
  }

  getInlineInput(): Locator {
    return this.page.getByTestId('search-inline-input');
  }

  getInlineResults(): Locator {
    return this.page.getByTestId('search-inline-results');
  }

  getInlineResult(type: string, id: string): Locator {
    return this.page.getByTestId(`search-inline-result-${type}-${id}`);
  }

  getPalette(): Locator {
    return this.page.getByTestId('command-palette');
  }

  getPaletteInput(): Locator {
    return this.page.getByTestId('command-palette-input');
  }

  getPaletteOption(id: string): Locator {
    return this.page.getByTestId(`command-palette-option-${id}`);
  }

  getPaletteScope(scope: string): Locator {
    return this.page.getByTestId(`command-palette-scope-${scope}`);
  }

  async openPaletteWithKeyboard() {
    await this.page.keyboard.press('Control+K');
    await expect(this.getPalette()).toBeVisible();
  }

  async fillPalette(query: string) {
    await this.getPaletteInput().fill(query);
  }
}
