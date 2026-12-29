import { expect, test } from '@playwright/test';

test('no-wallet verification center demonstrates a cancelled request and payout', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const calls: string[] = [];
  await page.route('https://**/*', route => { calls.push(route.request().url()); return route.abort(); });
  await page.goto('/judge/');
  await expect(page.getByRole('heading', { name: 'See your savings rules in action.' })).toBeVisible();
  await page.getByRole('button', { name: 'Create · 5 USDC' }).click();
  await page.getByRole('button', { name: 'Add · 2 USDC' }).click();
  await expect(page.locator('#balance')).toHaveText('7');
  await page.getByRole('button', { name: 'Withdraw all' }).click();
  await expect(page.locator('#result')).toContainText('Blocked');
  await page.getByRole('button', { name: 'Request early access' }).click();
  await expect(page.locator('#opening-text')).toHaveText('Opens day 2');
  await page.getByRole('button', { name: 'Cancel request' }).click();
  await page.getByRole('button', { name: 'Advance 48 hours' }).click();
  await expect(page.locator('#available')).toHaveText('0');
  await page.getByRole('button', { name: 'Withdraw all' }).click();
  await expect(page.locator('#result')).toContainText('Blocked');
  await page.getByRole('button', { name: 'Go to goal date' }).click();
  await expect(page.locator('#available')).toHaveText('7');
  await page.getByRole('button', { name: 'Withdraw all' }).click();
  await expect(page.locator('#vault-state')).toHaveText('Closed');
  await page.getByRole('button', { name: 'Withdraw all' }).click();
  await expect(page.locator('#result')).toContainText('already closed');
  await page.getByRole('button', { name: 'Reset' }).click();
  await page.getByLabel('Vault rule').selectOption('strict');
  await page.getByRole('button', { name: 'Create · 5 USDC' }).click();
  await page.getByRole('button', { name: 'Request early access' }).click();
  await expect(page.locator('#result')).toContainText('does not allow');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
  await page.getByRole('link', { name: 'Open receipt verifier' }).click();
  await expect(page.getByRole('button', { name: 'Verify on Stellar' })).toBeVisible();
});

test.describe('offline verification pages', () => {
  test.use({ serviceWorkers: 'allow' });
  test('offline navigation serves the correct page rather than the app shell', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.goto('/judge/');
    await expect(page.getByRole('heading', { name: 'See your savings rules in action.' })).toBeVisible();
    await page.getByRole('button', { name: 'Create · 5 USDC' }).click();
    await expect(page.locator('#balance')).toHaveText('5');
    await page.getByRole('link', { name: 'Open receipt verifier' }).click();
    await expect(page.getByRole('button', { name: 'Verify on Stellar' })).toBeVisible();
    await context.setOffline(false);
  });
});
