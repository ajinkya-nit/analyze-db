import { test, expect } from '@playwright/test';

test('desktop navigation, theme persistence, and command palette', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Database overview' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(navigation.locator('.icon-tile')).toHaveCount(13);
  await expect(navigation.getByRole('link', { name: 'Schema explorer' }).locator('.icon-tile-blue')).toBeVisible();
  await page.getByRole('link', { name: 'Schema explorer' }).click();
  await expect(page).toHaveURL('/schema');
  await expect(page.locator('.page-title .icon-tile-blue')).toBeVisible();
  await expect(page.locator('.empty-state .icon-tile-blue')).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Search pages' }).fill('workload');
  await expect(page.getByRole('button', { name: 'Workload analytics' }).locator('.icon-tile-violet')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/workload');
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Toggle sidebar' }).click();
  await expect(page.locator('.app')).toHaveClass(/collapsed/);
  await expect(navigation.getByRole('link', { name: 'Schema explorer' }).locator('.icon-tile-blue')).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Schema explorer' }).locator('.nav-text')).toBeHidden();
});

test('mobile sidebar and dashboard fit the viewport', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Database overview' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: testInfo.outputPath('overview-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Index intelligence' }).click();
  await expect(page).toHaveURL('/indexes');
  await expect(page.locator('.app')).not.toHaveClass(/mobile-open/);
});

test('overview shows example data and updates the workload range', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('heading', { name: 'Get started with AnalyzeDB' })).toBeVisible();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('table').getByText('orders', { exact: true })).toBeVisible();
  await expect(page.getByText('Example data', { exact: false }).first()).toBeVisible();
  const schemaMetricIcon = page.locator('.metric').filter({ hasText: 'Schema objects' }).locator('.icon-tile-blue svg');
  const findingsMetricIcon = page.locator('.metric').filter({ hasText: 'Optimization findings' }).locator('.icon-tile-amber svg');
  await expect(schemaMetricIcon).toHaveCSS('color', 'rgb(57, 108, 175)');
  await expect(findingsMetricIcon).toHaveCSS('color', 'rgb(148, 96, 23)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  await page.screenshot({ path: testInfo.outputPath('overview-light.png'), fullPage: true });
  await page.getByRole('button', { name: '7 days' }).click();
  await expect(page.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('img', { name: /over 7 days/ })).toBeVisible();
  await expect(page.locator('.bars .bar')).toHaveCount(7);
  await page.getByRole('button', { name: '30 days' }).click();
  await expect(page.locator('.bars .bar')).toHaveCount(30);
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(schemaMetricIcon).toHaveCSS('color', 'rgb(155, 191, 240)');
  await expect(findingsMetricIcon).toHaveCSS('color', 'rgb(237, 193, 132)');
  await page.screenshot({ path: testInfo.outputPath('overview-dark.png'), fullPage: true });
  await page.getByRole('link', { name: 'Analyze a query' }).click();
  await expect(page).toHaveURL('/sql');
});
