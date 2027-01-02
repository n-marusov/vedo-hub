import { type Locator, type Page, expect } from '@playwright/test';

// Page Object Model for SPARQL/CYPHER Query page.
// Covers: screen 4 — query language switch, builders, NL opt-in, results, graph/table.
export class SparqlPage {
  constructor(public readonly page: Page) {}

  async goto(ontologyId?: string) {
    const id = ontologyId || 'test';
    await this.page.goto(`/project/${id}/query`);
  }

  getEditor(): Locator {
    return this.page.locator('.sparql-editor textarea, .cm-editor');
  }

  async enterQuery(text: string) {
    await this.getEditor().fill(text);
  }

  async runQuery() {
    await this.page.getByRole('button', { name: /run|execute/i }).click();
  }

  getResults(): Locator {
    return this.page.locator('.query-results-table, .sparql-editor__table').first();
  }

  async formatQuery() {
    await this.page.getByRole('button', { name: /format/i }).click();
  }

  getLanguageSwitch(): Locator {
    return this.page.getByTestId('query-language-switch');
  }

  async selectLanguage(language: 'SPARQL' | 'CYPHER') {
    await this.getLanguageSwitch().getByRole('radio', { name: language, exact: true }).click();
  }

  async selectSparqlBuilder(subject: string, propertyId: string, object: string) {
    await this.page.getByTestId('sparql-builder-subject-class').selectOption(subject);
    await this.page.getByTestId(`sparql-builder-property-${propertyId}`).click();
    await this.page.getByTestId('sparql-builder-object-class').selectOption(object);
  }

  async selectCypherBuilder(nodeClass: string, relationship: string, targetClass: string) {
    await this.page.getByTestId('cypher-builder-node-class').selectOption(nodeClass);
    await this.page.getByTestId('cypher-builder-relationship').selectOption(relationship);
    await this.page.getByTestId('cypher-builder-target-class').selectOption(targetClass);
  }

  getPolicyIndicator(): Locator {
    return this.page.getByTestId('llm-policy-indicator');
  }

  getProviderSelector(): Locator {
    return this.page.getByTestId('llm-provider-selector');
  }

  getNlQuestionInput(): Locator {
    return this.page.getByTestId('sparql-nl-question');
  }

  async askNl(question: string) {
    await this.getNlQuestionInput().fill(question);
    await this.page.getByTestId('sparql-nl-button').click();
  }

  getNlDialogCheckbox(): Locator {
    return this.page.getByTestId('nl-query-opt-in-checkbox');
  }

  async confirmNlConsent() {
    await this.getNlDialogCheckbox().check();
    await this.page.getByTestId('nl-query-opt-in-allow').click();
  }

  async cancelNlConsent() {
    await this.page.getByTestId('nl-query-opt-in-cancel').click();
  }

  async loadSavedQuery(name: string) {
    await this.page
      .getByTestId('saved-query-library')
      .getByRole('button', { name, exact: true })
      .click();
  }

  getResultView(): Locator {
    return this.page.getByTestId('query-result-view');
  }

  async showGraph() {
    await this.page.getByTestId('query-results-graph-view').click();
  }

  async showTable() {
    await this.page.getByTestId('query-results-table-view').click();
  }

  getGraph(): Locator {
    return this.page.getByTestId('query-results-graph');
  }

  async expectResultsVisible() {
    await expect(this.getResults()).toBeVisible();
  }
}
