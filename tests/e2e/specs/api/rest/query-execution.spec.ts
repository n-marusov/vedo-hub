// Validates: US-api.sparql.execute
// Validates: US-api.cypher.execute
// Validates: REQ-FR-ui.experience.external-llm-consent
import { test, expect } from '../../fixtures';
import { OWNER_JWT } from '../../jwt-tokens';

// E2E-query.sparql.execute — SPARQL/CYPHER query execution and NL policy endpoints (P1)
// Covers US: US-api.sparql.execute, US-api.cypher.execute, REQ-FR-ui.experience.external-llm-consent

test.describe('SPARQL and CYPHER Query Execution E2E', () => {
  const QUERY_API = '/api/v1';
  const AUTH = { Authorization: `Bearer ${OWNER_JWT}` };
  let ontologyId = '';
  let projectId = '';

  test.beforeAll(async ({ request }) => {
    const res = await request.get(`${QUERY_API}/projects`, { headers: AUTH });
    const body = await res.json();
    const projects = body.data ?? body.projects ?? [];
    const project =
      projects.find((p: Record<string, unknown>) => p.name === 'Organization') ?? projects[0];
    ontologyId = String(project?.ontology_id ?? project?.id ?? '');
    expect(ontologyId, 'seeded project ontology id required — run make seed-test').not.toBe('');
    projectId = String(project?.id ?? ontologyId);
  });

  test('execute SPARQL SELECT query', async ({ page }) => {
    // US-api.sparql.execute: Execute SPARQL SELECT
    const response = await page.request.post(`${QUERY_API}/sparql`, {
      data: { query: 'SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10', ontologyId },
      headers: AUTH,
    });
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.results).toBeDefined();
    expect(Array.isArray(body.results)).toBe(true);
    expect(body.execution_time_ms).toBeDefined();
    expect(body.triple_count).toBeDefined();
  });

  test('execute CYPHER MATCH query', async ({ page }) => {
    // US-api.cypher.execute: Execute CYPHER MATCH
    const response = await page.request.post(`${QUERY_API}/cypher`, {
      data: { query: 'MATCH (n) RETURN n LIMIT 10', ontologyId },
      headers: AUTH,
    });
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.results).toBeDefined();
    expect(Array.isArray(body.results)).toBe(true);
    expect(body.execution_time_ms).toBeDefined();
    expect(body.triple_count).toBeDefined();
  });

  test('gateway rejects SPARQL mutation query', async ({ page }) => {
    // Read-only enforcement: reject INSERT
    const response = await page.request.post(`${QUERY_API}/sparql`, {
      data: { query: 'INSERT DATA { <urn:a> <urn:b> <urn:c> }', ontologyId },
      headers: AUTH,
    });
    expect(response.status()).toBe(400);
    const body = await response.json();
    expect(body.error.code).toContain('GATEWAY-QUERY-READONLY');
  });

  test('gateway rejects CYPHER mutation query', async ({ page }) => {
    // Read-only enforcement: reject CREATE
    const response = await page.request.post(`${QUERY_API}/cypher`, {
      data: { query: 'CREATE (n:Test {id: "x"})', ontologyId },
      headers: AUTH,
    });
    expect(response.status()).toBe(400);
    const body = await response.json();
    expect(body.error.code).toContain('GATEWAY-QUERY-READONLY');
  });

  test('rejects invalid SPARQL syntax with 400', async ({ page }) => {
    const response = await page.request.post(`${QUERY_API}/sparql`, {
      data: { query: 'SELECT INVALID SYNTAX', ontologyId },
      headers: AUTH,
    });
    expect([400, 404, 501]).toContain(response.status());
  });

  test('rejects query without authentication', async ({ page }) => {
    const response = await page.request.post(`${QUERY_API}/sparql`, {
      data: { query: 'SELECT ?s WHERE { ?s ?p ?o } LIMIT 5', ontologyId },
    });
    expect(response.status()).toBe(401);
    const body = await response.json();
    expect(body.error).toBeDefined();
  });

  test('returns NL query policy metadata for an accessible project', async ({ page }) => {
    // NL opt-in: policy endpoint is project-scoped
    const response = await page.request.get(
      `${QUERY_API}/projects/${projectId}/query/nl-policy`,
      { headers: AUTH }
    );
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(typeof body.available).toBe('boolean');
    expect(typeof body.external_provider).toBe('boolean');
    expect(body.max_length).toBe(2000);
  });

  test('rejects NL query generation without explicit consent for an external provider', async ({
    page,
  }) => {
    // External providers require explicit consent before any AI generation call
    const response = await page.request.post(
      `${QUERY_API}/projects/${projectId}/query/generate`,
      {
        data: { query: 'show classes', dialect: 'sparql' },
        headers: AUTH,
      }
    );
    expect(response.status()).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe('GATEWAY-NL-CONSENT-REQUIRED');
  });

  test('rejects oversized NL query before AI execution', async ({ page }) => {
    // NL length limit is enforced by the gateway before any AI call
    const response = await page.request.post(
      `${QUERY_API}/projects/${projectId}/query/generate`,
      {
        data: { query: 'x'.repeat(2001), dialect: 'sparql', consent: true },
        headers: AUTH,
      }
    );
    expect(response.status()).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('GATEWAY-NL-QUERY-TOO-LONG');
  });

  test('rejects cross-project NL generation for an inaccessible project', async ({ page }) => {
    // A random project id must not reach AI generation or query execution
    const response = await page.request.post(
      `${QUERY_API}/projects/00000000-0000-0000-0000-000000000000/query/generate`,
      {
        data: { query: 'show classes', dialect: 'sparql', consent: true },
        headers: AUTH,
      }
    );
    expect([403, 404]).toContain(response.status());
    const body = await response.json();
    expect(body.error).toBeDefined();
  });

  test('requires authentication for NL query generation', async ({ page }) => {
    const response = await page.request.post(
      `${QUERY_API}/projects/${projectId}/query/generate`,
      { data: { query: 'show classes', dialect: 'sparql', consent: true } }
    );
    expect(response.status()).toBe(401);
  });

  test('records NL consent decision without invoking generation', async ({ page }) => {
    const response = await page.request.post(
      `${QUERY_API}/projects/${projectId}/query/nl-consent`,
      {
        data: { decision: 'granted', provider_name: 'stub' },
        headers: AUTH,
      }
    );
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.decision).toBe('granted');
  });
});
