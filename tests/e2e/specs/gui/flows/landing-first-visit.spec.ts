// Validates: US-platform.landing.first-visit
// Public landing first-visit flow against publish-browse-ui (no auth).
import { test, expect } from '@playwright/test';

const PUBLISH_URL = process.env.PUBLISH_BROWSE_URL || 'http://localhost:13002';

test.describe('Public landing first-visit', () => {
  test('should render landing without auth and expose both CTAs and five demos', async ({ page }) => {
    // given: a first-time visitor with no session
    await page.goto(`${PUBLISH_URL}/`);

    // then: header CTAs, hero CTAs, demo cards and role cards are visible
    await expect(page.getByTestId('landing-login')).toBeVisible();
    await expect(page.getByTestId('landing-register')).toBeVisible();
    await expect(page.locator('.demo-card')).toHaveCount(5);
    await expect(page.locator('.role-card').first()).toContainText('Бизнес-аналитик');
    await expect(page.getByTestId('role-developer')).toBeVisible();
  });

  test('should redirect to Keycloak login and registration when CTAs are clicked', async ({ page }) => {
    // given: Keycloak endpoint is intercepted so no external auth is required
    await page.route('**/realms/vedo-core/protocol/openid-connect/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Keycloak</body></html>' });
    });
    await page.goto(`${PUBLISH_URL}/`);

    // when: login CTA is clicked
    await page.getByTestId('landing-login').click();

    // then: the OIDC auth endpoint is requested
    await expect(page).toHaveURL(/protocol\/openid-connect\/auth/);

    // when: registration CTA is clicked from the landing page again
    await page.goto(`${PUBLISH_URL}/`);
    await page.getByTestId('landing-register').click();

    // then: the OIDC registrations endpoint is requested
    await expect(page).toHaveURL(/protocol\/openid-connect\/registrations/);
  });

  test('should not overflow horizontally and keep the header inside the viewport at 1440px and 320px', async ({ page }) => {
    for (const width of [1440, 320]) {
      // given: the landing page rendered at the target viewport width
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${PUBLISH_URL}/`);
      await page.waitForLoadState('networkidle');

      // then: the document does not overflow horizontally, the base reset applies,
      // and the landing header stays within the viewport
      const layout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        boxSizing: getComputedStyle(document.documentElement).boxSizing,
        bodyBackground: getComputedStyle(document.body).backgroundColor
      }));
      expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
      expect(layout.boxSizing).toBe('border-box');
      expect(layout.bodyBackground).not.toBe('rgba(0, 0, 0, 0)');

      const header = await page.locator('.landing-header').boundingBox();
      expect(header).not.toBeNull();
      expect(header!.x).toBeGreaterThanOrEqual(0);
      expect(header!.x + header!.width).toBeLessThanOrEqual(width + 1);
    }
  });

  test('should open a public demo ontology without auth and show unavailable fallback', async ({ page }) => {
    // given: the public landing
    await page.goto(`${PUBLISH_URL}/`);

    // when: a demo card is clicked
    await page.locator('.demo-card').first().click();

    // then: the demo viewer opens without authentication
    await expect(page.locator('.demo-view')).toBeVisible();
    await expect(page.locator('.demo-graph')).toBeVisible();

    // when: an unknown demo is requested
    await page.goto(`${PUBLISH_URL}/#/demo/missing-demo`);

    // then: the exact unavailable message and signup CTA are shown
    await expect(page.getByTestId('demo-unavailable')).toContainText(
      'Демо-проект временно недоступен. Пожалуйста, попробуйте позже.'
    );
    await expect(page.getByTestId('demo-signup')).toContainText('Создать аккаунт');
  });
});
