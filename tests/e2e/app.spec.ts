import { expect, test, type Page } from '@playwright/test';

let problems: string[] = [];
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('breakday-settings')) localStorage.setItem('breakday-settings', JSON.stringify({ toured: true })); });
  problems = [];
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  // These tests never touch the network. The live journey has its own test.
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.route('**/api/v1/features', r => r.fulfill({ json: { emails: true } }));
  await page.route('**/api/v1/rates', r => r.fulfill({ json: { perUsd: { USD: 1, NGN: 1500 }, sourceAt: Math.floor(Date.now() / 1000) - 3600 } }));
});
test.afterEach(() => expect(problems).toEqual([]));

async function holdDown(page: Page, id: string) {
  const button = page.locator(id);
  await button.scrollIntoViewIfNeeded();
  await button.dispatchEvent('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0 });
}
const noSideScroll = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('the first page tells the story and plans', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Save today\.\s*Unlock on your day\./);
  await noSideScroll(page);
  await page.goto('/#plan');
  await expect(page.locator('#p-sum')).toHaveText('$875');
  await page.locator('#p-week').fill('50');
  await expect(page.locator('#p-sum')).toHaveText('$1,750');
});

test('anyone can look around the sample vaults', async ({ page }) => {
  await page.goto('/#vaults');
  await expect(page.locator('#chip')).toHaveText('Sample');
  await expect(page.locator('#v-vaults h1')).toHaveText('$1,510');
  await expect(page.locator('#v-vaults .v')).toHaveCount(5);
  await noSideScroll(page);
  await page.getByRole('link', { name: 'Rent' }).click();
  await expect(page.locator('#vault-mid b')).toHaveText('$540');
  await page.getByRole('button', { name: 'Add $5', exact: true }).click();
  await expect(page.locator('#vault-mid b')).toHaveText('$545');
  await noSideScroll(page);
});

test('typed amounts are checked', async ({ page }) => {
  await page.goto('/#vault-0');
  const field = page.getByLabel('Or type an amount in dollars'), add = page.locator('[data-do=add]');
  await field.fill('12.50');
  await expect(add).toHaveText('Add $12.50');
  await field.fill('abc');
  await expect(add).toBeDisabled();
  await field.fill('9999');
  await expect(add).toHaveText('Not enough in your wallet');
  await expect(add).toBeDisabled();
});

test('asking early, changing your mind, then opening early', async ({ page }) => {
  await page.goto('/#vault-2');
  await page.getByRole('button', { name: 'Ask to open it early' }).click();
  await page.getByRole('button', { name: 'Ask to open it', exact: true }).click();
  await expect(page.locator('#vault-side')).toContainText('Opens early');
  await page.getByRole('button', { name: 'Keep it shut' }).click();
  await expect(page.locator('#vault-side')).not.toContainText('Opens early');
  await page.getByRole('button', { name: 'Ask to open it early' }).click();
  await page.getByRole('button', { name: 'Ask to open it', exact: true }).click();
  await page.getByRole('button', { name: 'skip the two days' }).click();
  await holdDown(page, '#open-it');
  await expect(page.locator('#vault-low')).toContainText('$210 is yours.');
});

test('letting go too soon keeps it shut', async ({ page }) => {
  await page.goto('/#vault-1');
  await holdDown(page, '#open-it');
  await page.waitForTimeout(300);
  await page.locator('#open-it').dispatchEvent('pointerup');
  await page.waitForTimeout(1500);
  await expect(page.locator('#open-it')).toBeVisible();
});

test('starting a vault, with a name that tries to be code', async ({ page }) => {
  // The animated multi-step wizard can exceed a minute under software rendering on CI.
  test.setTimeout(120_000);
  await page.goto('/#vaults');
  await page.locator('a.v.add').click();
  await page.getByLabel('Previous goal', { exact: true }).click();
  await page.getByRole('button', { name: 'Something else' }).click();
  const next = page.locator('[data-do=next]');
  await expect(next).toBeDisabled();
  await page.getByLabel('Give it a name').fill('<img src=x>');
  await next.click();
  await next.click();
  await page.getByRole('button', { name: '3 months' }).click();
  await expect(page.locator('#new-mid')).toContainText('91 days away');
  await next.click();
  await expect(page.getByRole('radio', { name: /Two-day wait/ })).toBeChecked();
  await next.click();
  await next.click();
  await page.getByRole('button', { name: '$25' }).click();
  await expect(page.locator('#new-mid')).toHaveText('$25');
  await page.getByLabel('Or type the amount in dollars').fill('abc');
  await expect(next).toBeDisabled();
  await page.getByLabel('Or type the amount in dollars').fill('12.50');
  await next.click();
  await expect(page.locator('.check')).toContainText('Goes in now$12.50');
  await noSideScroll(page);
  await holdDown(page, '#shut-it');
  await expect(page.locator('#vault-side h1')).toHaveText('<img src=x>');
  await expect(page.locator('#v-vault img')).toHaveCount(0);
  await expect(page.locator('#nav-wallet')).toHaveText('Join');
});

test('a plan comes before the wallet, and survives leaving the page', async ({ page }) => {
  // Exercise the wallet-app route even on a host with a platform passkey.
  // passkey.spec.ts separately covers choosing a wallet from the passkey dialog.
  await page.addInitScript(() => {
    if (typeof PublicKeyCredential !== 'undefined') {
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false;
    }
  });
  await page.goto('/');
  await page.locator('#nav-go').click();
  await expect(page.locator('#chip')).toBeHidden();
  const next = page.locator('[data-do=next]');
  await page.getByLabel('Previous goal', { exact: true }).click();
  await page.getByLabel('Previous goal', { exact: true }).click();
  await page.getByRole('button', { name: 'New laptop' }).click();
  await page.getByLabel('Or type the amount in dollars').fill('1,234.56');
  await expect(page.locator('#new-mid')).toHaveText('$1,234.56');
  await next.click();
  await page.getByRole('button', { name: '6 months' }).click();
  await next.click();
  await page.getByRole('radio', { name: /Emergency/ }).click();
  await page.getByRole('button', { name: '50%' }).click();
  await next.click();
  await page.goto('/#home');
  await page.reload();
  await page.locator('#nav-go').click();
  await expect(page.getByRole('heading', { level: 1, name: 'How much goes in first?' })).toBeVisible();
  await next.click();
  await expect(page.locator('.check')).toContainText('$1,234.56');
  await expect(page.locator('.check')).toContainText('50% once, or wait two days');
  await expect(page.locator('#shut-it')).toHaveCount(0);
  await page.locator('#new-low').getByRole('button', { name: 'Join to lock it' }).click();
  await expect(page.locator('#sheet')).toContainText('Never use a wallet that holds real money');
  await page.getByRole('button', { name: 'Just look around' }).click();
  await expect(page.locator('#v-vaults h1')).toBeVisible();
});

test('a refused payment is explained and changes nothing', async ({ page }) => {
  await page.goto('/#vault-0');
  await page.evaluate(() => {
    const day = 864e5;
    (window as unknown as { useStore(s: unknown): void }).useStore({
      sample: false, address: 'G' + 'A'.repeat(55), state: 'ready', wallet: 500000000n, gifts: [], refresh: async () => {},
      vaults: [{ id: 0, kind: 'rent', name: 'Rent', target: 9000000000n, saved: 250000000n, createdAt: Date.now() - day, openAt: Date.now() + 60 * day, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null }],
      deposit: async () => { throw new Error('down'); },
    });
  });
  problems = [];
  await expect(page.locator('#vault-side')).toContainText('Started');
  await page.locator('[data-do=add]').click();
  await expect(page.locator('#toast')).toContainText('couldn’t reach Stellar');
  await expect(page.locator('#vault-mid b')).toHaveText('$25');
  // The backend isn't running in these tests, and the vault has to work without it.
  problems = problems.filter(p => !p.includes('down') && !p.includes('Failed to load resource'));
});

test('a remembered wallet with no connection offers another try', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('breakday-wallet', JSON.stringify({ name: 'albedo', address: 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN' })));
  await page.goto('/#vaults');
  await expect(page.locator('#v-vaults')).toContainText('They’re safe on Stellar.');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  // The blocked requests are the point of this test. Anything else is a real problem.
  problems = problems.filter(p => !/Failed to load|Network|fetch|ERR_FAILED/i.test(p));
});

test('waiting vault walkthrough separates sample and ledger evidence', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Testnet receipts' }).click();
  await expect(page.locator('main')).toContainText('unsigned simulation');
  await expect(page.locator('ol a')).toHaveCount(5);
  await expect(page.locator('main')).toContainText('Withdraw 7 at maturity');
  await page.route('https://horizon-testnet.stellar.org/**', r => r.fulfill({ json: { successful: true, hash: 'wrong' } }));
  await page.route('https://soroban-testnet.stellar.org/**', r => r.fulfill({ json: { jsonrpc: '2.0', error: {code:-1,message:'unavailable'} } }));
  await page.locator('#verify').click();
  await expect(page.locator('ol output')).toHaveText(Array(5).fill('Mismatch'));
  await expect(page.locator('#status')).toContainText('0 of 5');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
