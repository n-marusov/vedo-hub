// Validates: REQ-FR-api.contract.cypher-query-language
// Validates: REQ-FR-ui.experience.external-llm-consent
// Validates: US-query.results.unified-response
// Validates: US-browse.search.execute-sparql-query
// Validates: US-api.cypher.execute
import { test, expect } from '../../fixtures';
import { SparqlPage } from '../../../pages/sparql.page';
import type { Page, Route } from '@playwright/test';

const PROJECT_ID = 'ont-query-e2e';

const SPARQL_RESULT = {
  columns: ['s', 'p', 'o'],
  rows: [
    ['Person', 'rdf:type', 'Class'],
    ['Student', 'rdfs:subClassOf', 'Person']
  ],
  total: 2,
  execution_time_ms: 12
};

const CYPHER_RESULT = {
  columns: ['n', 'r', 'm'],
  rows: [['Organization', 'hasDepartment', 'Department']],
  total: 1,
  execution_time_ms: 9
};

type QueryRoutesState = {
  sparqlBodies: Array<Record<string, unknown>>;
  cypherBodies: Array<Record<string, unknown>>;
  generateBodies: Array<Record<string, unknown>>;
  consentBodies: Array<Record<string, unknown>>;
  sparqlError?: { status: number; body: unknown };
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body)
  });
}

async function installQueryRoutes(page: Page): Promise<QueryRoutesState> {
  const state: QueryRoutesState = {
    sparqlBodies: [],
    cypherBodies: [],
    generateBodies: [],
    consentBodies: []
  };

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const body = request.postData() ? (JSON.parse(request.postData() ?? '{}') as Record<string, unknown>) : {};

    if (path === `/api/v1/projects/${PROJECT_ID}` && method === 'GET') {
      return json(route, {
        data: {
          id: PROJECT_ID,
          name: 'Query Project',
          ontology_id: PROJECT_ID,
          visibility: 'public'
        }
      });
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/introspection` && method === 'GET') {
      return json(route, {
        project_id: PROJECT_ID,
        branch: 'main',
        classes: [
          {
            id: 'Organization',
            iri: 'http://vedo.app/Organization',
            label: 'Organization'
          },
          {
            id: 'Department',
            iri: 'http://vedo.app/Department',
            label: 'Department'
          }
        ],
        properties: [
          {
            id: 'worksFor',
            iri: 'http://vedo.app/worksFor',
            label: 'works for',
            domain: 'Person'
          }
        ],
        datatypes: ['xsd:string'],
        relationship_types: ['hasDepartment']
      });
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/saved_queries` && method === 'GET') {
      return json(route, {
        queries: [
          {
            id: 'sq-sparql',
            project_id: PROJECT_ID,
            name: 'Class hierarchy',
            dialect: 'sparql',
            query_text: 'SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10',
            visibility: 'project'
          },
          {
            id: 'sq-cypher',
            project_id: PROJECT_ID,
            name: 'Organizations with departments',
            dialect: 'cypher',
            query_text:
              'MATCH (o:Organization)-[:hasDepartment]->(d:Department) RETURN o, d LIMIT 100',
            visibility: 'private'
          }
        ]
      });
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/query/nl-policy` && method === 'GET') {
      return json(route, {
        available: true,
        external_provider: true,
        provider_name: 'openai',
        providers: [
          { id: 'openai', label: 'OpenAI', external: true, is_default: true },
          { id: 'anthropic', label: 'Anthropic', external: true, is_default: false }
        ],
        default_provider: 'openai',
        ontology_visibility: 'public',
        external_allowed: true,
        max_length: 2000
      });
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/query/generate` && method === 'POST') {
      state.generateBodies.push(body);
      if (body.consent !== true) {
        return json(
          route,
          {
            error: {
              code: 'GATEWAY-NL-CONSENT-REQUIRED',
              message: 'Explicit consent is required before sending ontology data to an external LLM.'
            }
          },
          403
        );
      }
      return json(route, {
        query:
          body.dialect === 'cypher'
            ? 'MATCH (o:Organization)-[:hasDepartment]->(d:Department) RETURN o, d LIMIT 100'
            : 'SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10',
        dialect: body.dialect ?? 'sparql',
        provider_name: body.provider ?? 'openai',
        external_provider: true,
        tokens_used: 21
      });
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/query/nl-consent` && method === 'POST') {
      state.consentBodies.push(body);
      return json(route, { status: 'ok', decision: body.decision });
    }
    if (path === '/api/v1/sparql' && method === 'POST') {
      state.sparqlBodies.push(body);
      if (state.sparqlError) {
        return json(route, state.sparqlError.body, state.sparqlError.status);
      }
      return json(route, SPARQL_RESULT);
    }
    if (path === '/api/v1/cypher' && method === 'POST') {
      state.cypherBodies.push(body);
      return json(route, CYPHER_RESULT);
    }
    if (path === '/api/v1/projects' && method === 'GET') {
      return json(route, { data: [{ id: PROJECT_ID, name: 'Query Project' }], total: 1 });
    }
    if (path === '/api/v1/dashboard' && method === 'GET') {
      return json(route, {
        success: true,
        data: {
          widgets: [],
          demoProjects: [],
          recentOntologies: [],
          activityFeed: [],
          attentionItems: []
        },
        metadata: { partial: false, errors: {} }
      });
    }
    if (method === 'GET') return json(route, {});
    return json(route, { error: { message: `Unmocked endpoint: ${method} ${path}` } }, 404);
  });

  return state;
}

test.describe('Query UI — CYPHER, NL opt-in, and graph results', () => {
  test('should execute a PREFIX SELECT and keep results when switching graph and table views', async ({
    page
  }) => {
    // given: a project with mocked introspection and a normalized SPARQL result
    const state = await installQueryRoutes(page);
    const sparql = new SparqlPage(page);
    await sparql.goto(PROJECT_ID);

    // when: a PREFIX query is executed and graph mode is opened then closed
    await sparql.enterQuery(
      'PREFIX ex: <http://vedo.app/> SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10'
    );
    await sparql.runQuery();
    await sparql.expectResultsVisible();
    await expect(sparql.getResultView()).toContainText('Person');
    await expect(page.getByTestId('query-results-summary')).toContainText('2 results');

    await sparql.showGraph();
    await expect(sparql.getGraph()).toBeVisible();
    await expect(page.getByTestId('query-results-table')).toHaveCount(0);
    await sparql.showTable();
    await expect(page.getByTestId('query-results-table')).toBeVisible();

    // then: PREFIX reached /sparql and toggling views did not re-run the query
    expect(state.sparqlBodies).toHaveLength(1);
    expect(state.sparqlBodies[0]?.query).toContain('PREFIX ex:');
  });

  test('should execute CYPHER through /api/v1/cypher when language switch changes', async ({
    page
  }) => {
    // given: the query page is open with introspection data
    const state = await installQueryRoutes(page);
    const sparql = new SparqlPage(page);
    await sparql.goto(PROJECT_ID);

    // when: CYPHER is selected and the builder generates a MATCH query
    await sparql.selectLanguage('CYPHER');
    await sparql.selectCypherBuilder('Organization', 'hasDepartment', 'Department');
    await sparql.runQuery();
    await sparql.expectResultsVisible();

    // then: the request goes to /cypher, table rows render, and the graph supports n/r/m
    expect(state.cypherBodies).toHaveLength(1);
    expect(state.sparqlBodies).toHaveLength(0);
    expect(state.cypherBodies[0]?.query).toContain('MATCH (n:Individual)-[r:HAS_REF]->(m:Individual)');
    expect(state.cypherBodies[0]?.query).toContain("r.property_id = 'hasDepartment'");
    expect(state.cypherBodies[0]?.query).toContain("c.id = 'Organization'");
    expect(state.cypherBodies[0]?.query).toContain("d.id = 'Department'");
    await expect(sparql.getResultView()).toContainText('Organization');
    await sparql.showGraph();
    await expect(sparql.getGraph()).toBeVisible();
    await expect(page.getByTestId('query-results-table')).toHaveCount(0);
  });

  test('should require explicit NL consent before calling /query/generate', async ({ page }) => {
    // given: the query page has an external provider policy with two providers
    const state = await installQueryRoutes(page);
    const sparql = new SparqlPage(page);
    await sparql.goto(PROJECT_ID);
    await expect(sparql.getPolicyIndicator()).toBeVisible();

    // when: the user asks a NL question and selects a non-default provider
    await sparql.getProviderSelector().selectOption('anthropic');
    await sparql.askNl('show departments');
    await expect(page.getByTestId('nl-query-opt-in-allow')).toBeDisabled();
    expect(state.generateBodies).toHaveLength(0);

    await sparql.confirmNlConsent();

    // then: consent is recorded, generation carries the provider/consent, and query text appears
    await expect(page.getByTestId('nl-query-opt-in-allow')).toHaveCount(0);
    expect(state.consentBodies).toEqual([
      { decision: 'granted', provider_name: 'anthropic' }
    ]);
    expect(state.generateBodies).toHaveLength(1);
    expect(state.generateBodies[0]).toMatchObject({
      query: 'show departments',
      dialect: 'sparql',
      provider: 'anthropic',
      consent: true
    });
    await expect(sparql.getEditor()).toHaveValue(/SELECT \?s \?p \?o/);
  });

  test('should record a denied consent decision when the NL dialog is cancelled', async ({
    page
  }) => {
    // given: an external provider policy and an open NL consent dialog
    const state = await installQueryRoutes(page);
    const sparql = new SparqlPage(page);
    await sparql.goto(PROJECT_ID);
    await expect(sparql.getPolicyIndicator()).toBeVisible();
    await sparql.askNl('show departments');
    await expect(page.getByTestId('nl-query-opt-in-allow')).toBeVisible();

    // when: the user cancels the consent dialog
    await sparql.cancelNlConsent();

    // then: denial is audited and no generation request was sent
    await expect(page.getByTestId('nl-query-opt-in-allow')).toHaveCount(0);
    expect(state.consentBodies).toEqual([{ decision: 'denied', provider_name: 'openai' }]);
    expect(state.generateBodies).toHaveLength(0);
  });

  test('should switch dialect when loading a saved CYPHER query and route it to /cypher', async ({
    page
  }) => {
    // given: the saved query library contains SPARQL and CYPHER entries
    const state = await installQueryRoutes(page);
    const sparql = new SparqlPage(page);
    await sparql.goto(PROJECT_ID);
    await expect(page.getByTestId('saved-query-library')).toContainText('Organizations with departments');

    // when: the CYPHER saved query is loaded and executed
    await sparql.loadSavedQuery('Organizations with departments');
    await expect(
      sparql.getLanguageSwitch().getByRole('radio', { name: 'CYPHER', exact: true })
    ).toHaveAttribute('aria-checked', 'true');
    await expect(sparql.getEditor()).toHaveValue(/MATCH \(o:Organization\)/);
    await sparql.runQuery();
    await sparql.expectResultsVisible();

    // then: the saved dialect routed execution to /cypher
    expect(state.cypherBodies).toHaveLength(1);
    expect(state.sparqlBodies).toHaveLength(0);
    expect(state.cypherBodies[0]?.query).toContain('MATCH (o:Organization)');
  });

  test('should show a read-only server error once when SPARQL execution fails', async ({
    page
  }) => {
    // given: the gateway rejects a mutation query with GATEWAY-QUERY-READONLY
    const state = await installQueryRoutes(page);
    state.sparqlError = {
      status: 400,
      body: {
        error: {
          code: 'GATEWAY-QUERY-READONLY',
          message: 'Only read-only SPARQL queries are allowed'
        }
      }
    };
    const sparql = new SparqlPage(page);
    await sparql.goto(PROJECT_ID);

    // when: a mutating query is submitted
    await sparql.enterQuery('INSERT DATA { <urn:a> <urn:b> <urn:c> }');
    await sparql.runQuery();

    // then: exactly one error surface shows the server reason
    await expect(page.getByTestId('spq-error')).toContainText(
      'Only read-only SPARQL queries are allowed'
    );
    await expect(page.locator('[role="alert"]')).toHaveCount(1);
  });
});
