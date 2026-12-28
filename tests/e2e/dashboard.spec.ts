import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const ME = 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN', now = Date.now(), DAY = 86_400_000;
let problems: string[] = [], saved: Record<string, unknown>[] = [];
const start = (page: Page, prefs: object = {}) => page.addInitScript(p => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('breakday-settings', JSON.stringify(p)); } }, { toured: true, ...prefs });
const noSideScroll = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
test.beforeEach(async ({ page }) => {
  problems = []; saved = [];
  page.on('pageerror', e => problems.push(e.message));
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.route('**/api/v1/features', r => r.fulfill({ json: { emails: true } }));
  await page.route('**/api/v1/rates', r => r.fulfill({ json: { perUsd: { USD: 1, NGN: 1500 }, sourceAt: Math.floor(now / 1000) - 3600 } }));
});
test.afterEach(() => expect(problems).toEqual([]));

test('someone new gets a short tour once, and can try locking one', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Explore demo' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet).toContainText('Pick something worth waiting for');
  for (let i = 0; i < 3; i++) await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByRole('button', { name: 'Back' }).click();
  await expect(sheet).toContainText('Choose a withdrawal rule');
  await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByRole('button', { name: 'Try locking one' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What’s it for?');
  await page.goto('/#vaults');
  await page.waitForTimeout(1300);
  await expect(sheet).not.toBeVisible();
});

test('the dashboard adds up, filters, sorts and hides amounts', async ({ page }) => {
  await start(page, { displayName: 'Ada', currency: 'NGN' });
  await page.goto('/#vaults');
  const v = page.locator('#v-vaults');
  await expect(v).toContainText('Ada');
  await expect(v.locator('h1')).toHaveText('₦2,265,000');
  await expect(v.locator('.summary-panel small').first()).toContainText('$1,510 in test USDC');
  await expect(v.locator('.strip')).toContainText('Available now₦1,128,750');
  await expect(v).toContainText('Rates By Exchange Rate API');
  await noSideScroll(page);
  await v.getByRole('button', { name: 'Ready to open' }).click();
  await expect(v.locator('.v:not(.add)')).toHaveCount(1);
  await v.getByRole('button', { name: 'Finished' }).click();
  await expect(v).toContainText('No vaults match this.');
  await v.getByRole('button', { name: 'All', exact: true }).click();
  await v.getByLabel('Sort by').selectOption('balance');
  await expect(v.locator('.v h2')).toHaveText(['New laptop', 'Rent', 'School fees', 'December']);
  await v.getByRole('button', { name: 'Hide amounts' }).click();
  await expect(v).not.toContainText(/[$₦]\d/);
  for (const page2 of ['vault-0', 'notices', 'insights']) { await page.goto(`/#${page2}`); await expect(page.locator('main > section:not([hidden])')).not.toContainText(/(went into|says|growing by|Today: |: )\$\d/); }
  await page.goto('/#vaults');
  await page.reload();
  await expect(v.locator('h1')).toHaveText('••••');
});

test('adding money from the dashboard', async ({ page }) => {
  await start(page, { currency: 'NGN' });
  await page.goto('/#vaults');
  await page.locator('#v-vaults').getByRole('button', { name: 'Add money' }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByText('Save from my wallet').click();
  await sheet.getByLabel('How much, in dollars?').fill('9999');
  await expect(sheet).toContainText('About ₦14,998,500');
  await sheet.getByRole('button', { name: 'Add it' }).click();
  await expect(sheet.getByRole('alert')).toContainText('There isn’t enough');
  await sheet.getByLabel('Which vault?').selectOption({ label: await sheet.locator('option', { hasText: 'Rent' }).innerText() });
  await sheet.getByLabel('How much, in dollars?').fill('7.25');
  await sheet.getByRole('button', { name: 'Add it' }).click();
  await expect(page.locator('#toast')).toContainText('$7.25 is in “Rent”');
  await expect(page.locator('#v-vaults h1')).toHaveText('₦2,275,875');
});

test('insights change with the dates and can be saved', async ({ page }) => {
  await start(page);
  await page.goto('/#insights');
  const v = page.locator('#v-insights');
  await expect(v.locator('.strip')).toContainText('Put in$1,510');
  await noSideScroll(page);
  await v.getByRole('button', { name: '7 days' }).click();
  await expect(v.locator('.strip')).toContainText('Put in$125');
  await v.locator('[data-plot=growth]').hover();
  await expect(v.locator('.tip').first()).toBeVisible();
  await v.getByRole('button', { name: 'Choose dates' }).click();
  await expect(v.getByLabel('From', { exact: true })).toBeVisible();
  await v.getByRole('button', { name: 'All time' }).click();
  await v.getByRole('button',{name:'Activity',exact:true}).click();
  const file = page.waitForEvent('download');
  await v.getByRole('button', { name: 'Save as CSV' }).click();
  const text = readFileSync(await (await file).path(), 'utf8');
  expect(text.trim().split('\r\n')).toHaveLength(24);
  const doc = page.waitForEvent('download');
  await v.getByRole('button', { name: 'Statement PDF' }).click();
  expect(readFileSync(await (await doc).path(), 'latin1').startsWith('%PDF-1.4')).toBe(true);
});

test('sample alerts highlight ready vaults without a fake unread badge', async ({ page }) => {
  await start(page);
  await page.goto('/#vaults');
  const dot = page.locator('.bell i').filter({ visible: true });
  await expect(dot).toHaveCount(0);
  await page.goto('/#notices');
  await expect(page.locator('#v-notices')).toContainText('“New laptop” is ready to open.');
  await expect(page.locator('#v-notices')).toContainText('Needs attention');
  await page.goto('/#vaults');
  await expect(dot).toHaveCount(0);
});

test('settings stick, and dark mode is readable', async ({ page }) => {
  await start(page);
  await page.goto('/#profile');
  await page.locator('[data-panel=edit] summary').click();
  await page.locator('[data-panel=display] summary').click();
  await page.locator('[data-panel=goal] summary').click();
  await page.locator('[data-panel=alerts] summary').click();
  const v = page.locator('#v-profile');
  await v.getByLabel('What should we call you?').fill('<b>Ada</b>');
  await v.getByLabel('Light or dark').selectOption('dark');
  await expect(v.locator('h1')).toHaveText('<b>Ada</b>');
  await v.getByLabel('Goal for each month, in dollars').fill('lots');
  await v.getByLabel('Goal for each month, in dollars').blur();
  await expect(page.locator('#toast')).toContainText('Type an amount like 200.');
  await v.getByLabel('Goal for each month, in dollars').fill('200');
  await v.getByText('Quiet hours').click();
  await expect(v.getByRole('combobox', { name: 'Until' })).toBeVisible();
  await noSideScroll(page);
  await page.reload();
  await expect(v.getByLabel('Goal for each month, in dollars')).toHaveValue('200');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');
  await page.locator('[data-panel=privacy] summary').click();
  await v.getByRole('button', { name: 'Clear settings on this device' }).click();
  await expect(v.locator('h1')).toHaveText('You');
});

test('real history needs a sign-in, and then fills the dashboard from the service', async ({ page }) => {
  await start(page, { displayName: 'Device' });
  let inside = false;
  await page.route('**/api/v1/**', r => {
    const path = `${r.request().method()} ${new URL(r.request().url()).pathname.replace('/api/v1', '')}`, t = (days: number) => Math.floor((now - days * DAY) / 1000);
    if (path === 'GET /features') return r.fulfill({ json: { emails: false } });
    if (path === 'GET /rates') return r.fulfill({ status: 503, json: { error: { message: 'x' } } });
    if (!inside) return r.fulfill({ status: 401, json: { error: { message: 'Please sign in' } } });
    if (path === 'PUT /me/settings') { saved.push(r.request().postDataJSON()); return r.fulfill({ status: 204 }); }
    const json = { 'GET /me': { address: ME, email: null, emailVerified: false }, 'GET /vaults': { vaults: [] }, 'GET /me/settings': { settings: { toured: true, displayName: 'Account', currency: 'USD' } },
      'GET /vaults/0/messages': { messages: [] }, 'GET /vaults/0/history': { nextCursor: null, items: [{ type: 'deposited', amount: '250000000', at: t(9), txHash: 'bb' }] },
      'GET /activity': { complete: true, gap: true, items: [{ id: '1', vaultId: 0, type: 'created', amount: null, at: t(9), txHash: 'aa' }, { id: '2', vaultId: 0, type: 'deposited', amount: '250000000', at: t(9), txHash: 'bb' }] } }[path];
    return json ? r.fulfill({ json }) : r.fulfill({ status: 404, json: { error: { message: 'x' } } });
  });
  const open = () => page.evaluate(address => {
    const day = 864e5;
    (window as unknown as { useStore(s: unknown): void }).useStore({ sample: false, address, state: 'ready', wallet: 500000000n, gifts: [], refresh: async () => {}, vaults: [{ id: 0, kind: 'rent', name: 'Rent', target: 9000000000n, saved: 250000000n, createdAt: Date.now() - 9 * day, openAt: Date.now() + 60 * day, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null }] });
  }, ME);
  await page.goto('/#vaults');
  await open();
  await expect(page.locator('#v-vaults')).toContainText('See how your savings grow');
  await expect(page.locator('#v-vaults')).not.toContainText('Put in this month');
  inside = true;
  await open();
  await expect(page.locator('#v-vaults')).toContainText('Account');
  await expect(page.locator('#v-vaults .log')).toContainText('Put in $25');
  await page.goto('/#vault-0');
  await expect(page.locator('#vault-side')).toContainText('What happened');
  await expect(page.locator('#vault-side')).not.toContainText('friend');
  await page.goto('/#insights');
  await expect(page.locator('#v-insights')).toContainText('Some older history may be missing');
  await expect(page.locator('#v-insights .log a').first()).toHaveAttribute('href', /stellar\.expert\/explorer\/testnet\/tx\/bb/);
  await page.goto('/#profile');
  await page.locator('[data-panel=edit] summary').click();
  await page.getByLabel('What should we call you?').fill('New');
  await page.getByLabel('What should we call you?').blur();
  await expect.poll(() => saved.at(-1)?.displayName).toBe('New');
});

test('receipts are off until asked for, and the profile says what they need', async ({ page }) => {
  await start(page);
  await page.goto('/#profile');
  await page.locator('[data-panel=alerts] summary').click();
  const receipts = page.locator('[data-pref=receipts]');
  await expect(receipts).not.toBeChecked();
  await expect(page.locator('#v-profile')).toContainText('Email only. It shows the amount');
  await receipts.click();
  await expect(receipts).toBeChecked();
  await page.reload();
  await expect(receipts).toBeChecked();
});

test('switching balance currency updates vaults and persists across reload', async ({page}) => {
  await start(page);
  await page.goto('/#profile');
  await page.locator('[data-panel=display] summary').click();
  await page.locator('[data-pref=currency]').selectOption('NGN');
  await page.goto('/#vaults');
  await page.reload();
  await expect(page.locator('#v-vaults h1')).toHaveText('₦2,265,000');
  await expect(page.locator('.v .c b').first()).toContainText('₦');
  await expect(page.locator('#v-vaults .purse b')).toHaveText('₦468,000');
  await noSideScroll(page);
  await page.goto('/#profile');
  await page.locator('[data-panel=display] summary').click();
  await page.locator('[data-pref=currency]').selectOption('USD');
  await page.goto('/#vaults');
  await expect(page.locator('#v-vaults h1')).toHaveText('$1,510');
});

test('deposit chart updates its period, currency and keyboard readout', async ({page}) => {
  await start(page,{currency:'NGN'});
  await page.goto('/#vaults');
  const trend=page.locator('[data-trend]');
  await trend.getByRole('button',{name:'7 days'}).click();
  await expect(trend.locator('.trend-total')).toHaveText('₦187,500');
  await trend.locator('.plot').press('ArrowLeft');
  await expect(trend.locator('.tip')).toContainText('₦');
  await trend.getByRole('button',{name:'All time'}).click();
  await expect(trend.locator('.trend-total')).toHaveText('₦2,265,000');
  await noSideScroll(page);
  await page.getByRole('button',{name:'Hide amounts'}).first().click();
  await expect(trend).not.toContainText(/[$₦]\d/);
});

test('a ready vault is visible before charts and cancellation leaves it intact', async ({page}) => {
  await start(page);
  await page.goto('/#vaults');
  await expect(page.locator('#v-vaults .grid > *').first()).toBeInViewport();
  await page.locator('.unlock-link').click();
  const open = page.locator('#open-it');
  await open.press('Enter');
  await expect(page.locator('#sheet')).toContainText('Confirm opening');
  await page.locator('#sheet [data-x=no]').click();
  await expect(open).toBeVisible();
  await open.click();
  await expect(page.locator('#sheet')).toContainText('Confirm opening');
  await page.keyboard.press('Escape');
  await expect(open).toBeVisible();
});

test('mobile shortcuts, friends and secondary pages stay reachable', async ({page}) => {
  await page.setViewportSize({width: 360, height: 760});
  await start(page);
  await page.goto('/#vaults');
  await page.locator('#tabs [data-tab=friends]').click();
  await expect(page.locator('#v-friends')).toContainText('Accountability friends');
  await page.locator('#tabs [data-act=actions]').click();
  await page.locator('#sheet [data-x=explore]').click();
  for (const id of ['explore','notices']) {
    await page.goto('/#'+id);
    const heading = page.locator('#v-'+id+' h1');
    await expect(heading).toBeVisible();
    await expect.poll(() => heading.evaluate(el => el.getBoundingClientRect().top - document.querySelector('.back:not([hidden])')!.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
  }
});
