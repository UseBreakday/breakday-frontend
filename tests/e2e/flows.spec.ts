import { expect, test, type Page } from '@playwright/test';

/** Faults found by walking through every flow. Each one gets a test, so it stays fixed. */
const ME = 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN', ID = 1_000_000_000;
test.use({ contextOptions: { reducedMotion: 'reduce' } });
test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('breakday-settings', JSON.stringify({ toured: true, badges: ['first', 'vault-1'] }))); });
const quiet = (page: Page) => page.route('**/api/v1/**', r => r.fulfill({ status: 404, json: { error: { code: 'x', message: 'x' } } }));
/** A press as slow as a real thumb, with something happening in the middle of it. */
async function slowPress(page: Page, name: string, during: () => Promise<unknown>) {
  const b = page.getByRole('button', { name, exact: true }).first();
  // The page may redraw while we line up the press, which replaces the button. Line up again if so.
  let box = { x: 0, y: 0, width: 0, height: 0 };
  await expect(async () => {
    await b.scrollIntoViewIfNeeded({ timeout: 1000 });
    const found = await b.boundingBox({ timeout: 1000 });
    expect(found).not.toBeNull();
    box = found!;
  }).toPass({ timeout: 10_000 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await during();
  await page.mouse.up();
}

test('a press isn’t lost when leaving a field redraws the page', async ({ page }) => {
  await quiet(page);
  await page.goto('/#coach');
  await page.locator('#v-coach input').first().fill('1000');
  await slowPress(page, 'Plan this vault', () => page.waitForTimeout(120));
  await expect(page).toHaveURL(/#new$/);
  await page.goto('/#profile');
  await page.locator('[data-panel=edit] summary').click();
  await page.locator('[data-panel=help] summary').click();
  await page.locator('[data-pref=displayName]').fill('Ada');
  await slowPress(page, 'How it works', () => page.waitForTimeout(120));
  await expect(page.locator('#sheet')).toBeVisible();
  await page.locator('#sheet').getByRole('button', { name: 'Skip' }).click();
  await expect(page.locator('#v-profile h1')).toHaveText('Ada');
});

test('a press isn’t lost when an answer arrives in the middle of it', async ({ page }) => {
  let answer: () => void = () => {}, asked = 0;
  const arrived = new Promise<void>(r => { answer = r; });
  await page.route('**/api/v1/**', async r => {
    const path = new URL(r.request().url()).pathname.replace('/api/v1', '');
    if (path === '/groups') { if (asked++) await arrived; return r.fulfill({ json: { groups: [] } }); }
    const known: Record<string, object> = { '/me': { address: ME, email: null, emailVerified: false }, '/vaults': { vaults: [] }, '/me/settings': { settings: null }, '/features': { emails: true, push: null }, '/activity': { items: [], complete: true, gap: false }, '/plans': { plans: [] }, '/skips': { items: [] }, '/pots': { pots: [] }, '/added': { items: [] }, '/cards': { cards: [] } };
    return known[path] ? r.fulfill({ json: known[path] }) : r.fulfill({ status: 404, json: { error: { code: 'x', message: 'x' } } });
  });
  await page.goto('/#vaults');
  await page.evaluate(([me, id]) => (window as unknown as { useStore(s: object, sign: () => Promise<string>): void }).useStore({ sample: false, address: me, state: 'ready', wallet: 500000000n, gifts: [], refresh: async () => {}, vaults: [{ id, kind: 'rent', name: 'Rent', target: 1000000000n, saved: 100000000n, createdAt: Date.now() - 864e5, openAt: Date.now() + 864e7, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null }] }, async () => 'x'), [ME, ID] as const);
  await page.waitForTimeout(400);
  // The second visit shows what it knew, and looks again meanwhile.
  await page.evaluate(() => { location.hash = 'groups'; });
  await expect(page.getByRole('button', { name: 'Start a group' })).toBeVisible();
  await page.evaluate(() => { location.hash = 'vaults'; });
  await page.waitForTimeout(200);
  await page.evaluate(() => { location.hash = 'groups'; });
  await expect.poll(() => asked).toBeGreaterThan(1);
  await slowPress(page, 'Start a group', async () => { answer(); await page.waitForTimeout(200); });
  await expect(page.locator('#sheet [name=gname]')).toBeVisible();
});

test('hiding amounts hides them on a vault’s own page too', async ({ page }) => {
  await quiet(page);
  await page.goto('/#vault-0');
  await page.locator('#vault-side [data-act=hide]').click();
  expect(await page.locator('#vault-side dl').allInnerTexts().then(t => t.join(' '))).not.toMatch(/\$\d/);
  await expect(page.locator('#vault-mid')).not.toContainText('$');
});

test('finishing a flexible vault says what really came back', async ({ page }) => {
  await quiet(page);
  await page.goto('/#vaults');
  // On Stellar, a finished vault remembers everything that was ever put in, even what was taken out before.
  await page.evaluate(([me, id]) => {
    const v = { id, kind: 'rent', name: 'Rent', target: 1000000000n, saved: 40000000n, createdAt: Date.now() - 864e5, openAt: Date.now() + 864e7, earlyAt: null, closed: false, rule: 'flexible', percent: 0, shareUsed: false, accepting: false, giver: null };
    (window as unknown as { useStore(s: object, sign: () => Promise<string>): void }).useStore({ sample: false, address: me, state: 'ready', wallet: 0n, gifts: [], refresh: async () => {}, vaults: [v], open: async () => { v.closed = true; v.saved = 60000000n; return 40000000n; } }, async () => 'x');
    location.hash = `#vault-${id}`;
  }, [ME, ID] as const);
  await page.locator('[data-do=finish]').click();
  await page.locator('#sheet [data-x=yes]').click();
  await expect(page.locator('#vault-low h2')).toHaveText('$4 is yours.');
  // And nothing sits on top of it.
  await expect.poll(() => page.evaluate(() => document.querySelector('#vault-low h2')!.getBoundingClientRect().top - document.querySelector('#back')!.getBoundingClientRect().bottom)).toBeGreaterThan(0);
});

test('small things: the calendar’s key, and filters that stay where they were', async ({ page }) => {
  await quiet(page);
  await page.goto('/#insights');
  expect(await page.locator('.key').evaluate(e => getComputedStyle(e).fontFamily)).toBe(await page.locator('body').evaluate(e => getComputedStyle(e).fontFamily));
  await page.goto('/#vaults');
  await page.locator('.chips').getByRole('button', { name: 'Archived' }).click();
  await expect(page.locator('.chips').getByRole('button', { name: 'Archived' })).toBeInViewport({ ratio: 0.9 });
});

test('closing Albedo’s window, or a browser that blocks it, never leaves Breakday stuck', async ({ page, context }) => {
  // Exercise the wallet-app route even on a host with a platform passkey.
  // passkey.spec.ts separately covers choosing a wallet from the passkey dialog.
  await page.addInitScript(() => {
    if (typeof PublicKeyCredential !== 'undefined') {
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false;
    }
  });
  await quiet(page);
  await context.route('https://albedo.link/**', r => r.fulfill({ contentType: 'text/html', body: '<h1>Albedo</h1>' }));
  await page.goto('/#vaults');
  const sheet = page.locator('#sheet'), use = async () => { await page.locator('#nav-wallet').click(); await sheet.getByRole('button', { name: /Albedo/ }).click(); };
  const [window1] = await Promise.all([page.waitForEvent('popup'), use()]);
  await window1.close();
  await expect(page.locator('#toast')).toContainText('wasn’t connected');
  await expect(page.locator('body')).not.toHaveClass(/busy/);
  // A blocked window gets a press of its own.
  await page.evaluate(() => { const real = window.open; let first = true; window.open = (...a) => { if (first) { first = false; return null; } return real.apply(window, a); }; });
  await use();
  await expect(sheet).toContainText('stopped Albedo’s window');
  const [window2] = await Promise.all([page.waitForEvent('popup'), sheet.getByRole('button', { name: 'Open Albedo' }).click()]);
  await window2.close();
  await expect(page.locator('body')).not.toHaveClass(/busy/);
  await page.locator('.chips').getByRole('button', { name: 'Active' }).click();
  await expect(page.locator('.chips').getByRole('button', { name: 'Active' })).toHaveAttribute('aria-pressed', 'true');
});

test('going from field to field in the profile saves each one and stays in the next', async ({ page }) => {
  await quiet(page);
  await page.goto('/#profile');
  await page.locator('[data-panel=goal] summary').click();
  await page.locator('[data-panel=edit] summary').click();
  const v = page.locator('#v-profile'), name = v.getByLabel('What should we call you?'), goal = v.getByLabel('Goal for each month, in dollars');
  await name.fill('Ada');
  await goal.click();
  await expect(v.locator('h1')).toHaveText('Ada');
  await expect(goal).toBeFocused();
  await page.keyboard.type('250');
  await page.keyboard.press('Tab');
  await expect(goal).toHaveValue('250');
  await expect(goal).not.toBeFocused();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('breakday-settings')!))).toMatchObject({ displayName: 'Ada', monthlyGoal: '2500000000' });
});
