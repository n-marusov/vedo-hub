// Validates: REQ-FR-process.workflow.e2e-testing
// Real service health checks against the isolated test compose stack.
// Fails with the service name and observed HTTP status when a service is down.
import { test, expect } from '@playwright/test';

const FRONTEND_PORT = process.env.FRONTEND_PORT || '13000';
const API_GATEWAY_PORT = process.env.API_GATEWAY_PORT || '18080';
const PUBLISH_BROWSE_UI_PORT = process.env.PUBLISH_BROWSE_UI_PORT || '13002';
const PUBLIC_BROWSE_PORT = process.env.PUBLIC_BROWSE_PORT || '13003';
const MCP_SERVER_HOST_PORT = process.env.MCP_SERVER_HOST_PORT || '18095';

const SERVICES: Array<{ name: string; url: string; expectedService?: string }> = [
  { name: 'frontend', url: `http://localhost:${FRONTEND_PORT}/health` },
  { name: 'api-gateway', url: `http://localhost:${API_GATEWAY_PORT}/health`, expectedService: 'api-gateway' },
  { name: 'publish-browse-ui', url: `http://localhost:${PUBLISH_BROWSE_UI_PORT}/health` },
  {
    name: 'public-browse-api',
    url: `http://localhost:${PUBLIC_BROWSE_PORT}/health`,
    expectedService: 'public-browse-api',
  },
  { name: 'mcp-server', url: `http://localhost:${MCP_SERVER_HOST_PORT}/health`, expectedService: 'mcp-server' },
];

test.describe('compose health — real service /health responses', () => {
  for (const service of SERVICES) {
    test(`should report healthy when ${service.name} /health is requested`, async ({ request }) => {
      // given: the test stack service is running
      const response = await request.get(service.url, { timeout: 10_000 });

      // then: HTTP 200 with a healthy status payload from the exact service
      expect(
        response.status(),
        `service=${service.name} endpoint=${service.url} status=${response.status()}`,
      ).toBe(200);
      const body = (await response.json()) as { status?: string; service?: string };
      expect(body.status, `service=${service.name} body=${JSON.stringify(body)}`).toBe('healthy');
      if (service.expectedService) {
        expect(body.service, `service=${service.name} body=${JSON.stringify(body)}`).toBe(
          service.expectedService,
        );
      }
    });
  }

  test('should report ready for frontend and api-gateway /ready endpoints', async ({ request }) => {
    for (const target of [
      { name: 'frontend', url: `http://localhost:${FRONTEND_PORT}/ready` },
      { name: 'api-gateway', url: `http://localhost:${API_GATEWAY_PORT}/ready` },
    ]) {
      const response = await request.get(target.url, { timeout: 10_000 });
      expect(
        response.status(),
        `service=${target.name} endpoint=${target.url} status=${response.status()}`,
      ).toBe(200);
      const body = (await response.json()) as { status?: string };
      expect(body.status, `service=${target.name} body=${JSON.stringify(body)}`).toBe('ready');
    }
  });
});
