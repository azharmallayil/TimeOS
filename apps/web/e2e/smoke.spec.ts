import { expect, test } from '@playwright/test';

test.describe('TimeOS Phase 2 Auth Guard & Public Routes Browser Suite', () => {
  test('redirects unauthenticated routes to /login and renders public auth pages with zero errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    for (const protectedPath of [
      '/',
      '/dashboard',
      '/employees',
      '/devices',
      '/live-attendance',
      '/attendance-records',
      '/shifts',
      '/leave-overtime',
      '/self-service',
      '/mobile',
      '/payroll',
      '/reports',
      '/intelligence',
      '/integrations',
      '/platform',
      '/settings',
    ]) {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
    }

    await expect(page.getByRole('tab', { name: 'Register' })).toHaveCount(0);

    await page.getByRole('tab', { name: 'Reset' }).click();
    await expect(page.getByRole('heading', { name: 'Recover password' })).toBeVisible();

    await page.goto('/accept-invite');
    await expect(
      page.getByRole('heading', { name: 'Accept Organization Invitation' }),
    ).toBeVisible();

    await page.goto('/login?org=acme-corp');
    await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(page.getByLabel(/Organization Slug/i)).toHaveValue('acme-corp');

    await page.goto('/login/beta-logistics');
    await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(page.getByLabel(/Organization Slug/i)).toHaveValue('beta-logistics');

    expect(consoleErrors, `Browser console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
  });

  test('supports theme toggle and responsive mobile layout on auth portal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');

    await page.getByRole('button', { name: 'Toggle theme' }).click();
    const themeClass = await page.locator('html').getAttribute('class');
    expect(themeClass === 'dark' || themeClass === 'light').toBe(true);

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test('serves valid PWA manifest and SVG icon for Mobile PWA shell', async ({ request }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as { start_url: string; display: string };
    expect(manifest.start_url).toBe('/mobile');
    expect(manifest.display).toBe('standalone');

    const iconRes = await request.get('/icon.svg');
    expect(iconRes.status()).toBe(200);
  });
});
