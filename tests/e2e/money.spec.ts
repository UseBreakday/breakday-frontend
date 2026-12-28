import { expect, test, type Page } from '@playwright/test';

const ME = 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN', YOU = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
interface W { did: unknown[]; grow: bigint; payee: { usdc: boolean; needsMemo: boolean }; useStore(s: object, sign: () => Promise<string>): void }
const real = (page: Page, more: { wallet?: string; usdc?: boolean; needsMemo?: boolean } = {}) => page.evaluate(([me, m]) => {
  const w = window as unknown as W;
  w.did = []; w.grow = 0n; w.payee = { usdc: m.usdc ?? true, needsMemo: m.needsMemo ?? false };
  const s = { sample: false, address: me, state: 'ready', wallet: BigInt(m.wallet ?? '500000000'), vaults: [], gifts: [], refresh: async () => { s.wallet += w.grow; w.grow = 0n; }, payee: async (a: string) => { w.did.push(['payee', a]); return w.payee; },
    pay: async (to: string, amount: bigint, memo?: object) => { w.did.push(['pay', to, String(amount), memo ?? null]); s.wallet -= amount; return 'ab'.repeat(32); } };
  w.useStore(s, async () => 'x');
}, [ME, more] as const);
const did = (page: Page) => page.evaluate(() => (window as unknown as W).did);
test.use({ contextOptions: { reducedMotion: 'reduce' } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('breakday-settings', JSON.stringify({ toured: true })));
  await page.route('**/api/v1/**', r => r.fulfill({ status: 404, json: { error: { code: 'x', message: 'x' } } }));
  await page.goto('/#vaults');
});

test('receiving shows the address, and says when money arrives', async ({ page }) => {
  await real(page);
  await expect(page.locator('.purse')).toContainText('$50');
  await page.locator('[data-act=transfer-menu]').click();
  await page.locator('#sheet').getByRole('button', { name: 'Receive' }).click();
  const sheet = page.locator('#sheet');
  expect((await sheet.locator('.secret').textContent())!.replace(/\s/g, '')).toBe(ME);
  await expect(sheet.locator('.qr svg')).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Send my link on WhatsApp' })).toHaveAttribute('href', new RegExp(`pay-${ME}`));
  await expect(sheet).toContainText('Don’t send real money here');
  await page.evaluate(() => { (window as unknown as W).grow = 70_000_000n; });
  // On the sheet itself, because anything behind it can't be seen.
  await expect(sheet.getByRole('status')).toHaveText('$7 is here', { timeout: 20_000 });
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.purse')).toContainText('$57');
});

test('sending checks everything, shows the whole address, and needs a clear yes', async ({ page }) => {
  await real(page);
  await page.locator('[data-act=transfer-menu]').click();
  await page.locator('#sheet').getByRole('button', { name: 'Send' }).click();
  const sheet = page.locator('#sheet'), next = sheet.getByRole('button', { name: 'Next' }), says = sheet.getByRole('alert');
  await next.click(); await expect(says).toContainText('Paste their whole address');
  await sheet.locator('[name=to]').fill(ME); await next.click(); await expect(says).toContainText('your own address');
  await sheet.locator('[name=to]').fill(`https://usedaybreak.org/#pay-${YOU}`); await next.click(); await expect(says).toContainText('Type an amount');
  await sheet.locator('[name=amount]').fill('51'); await next.click(); await expect(says).toContainText('You have $50');
  await sheet.locator('[name=amount]').fill('12.50');
  await expect(sheet.locator('[data-memo-kind]')).toBeHidden();
  await sheet.locator('[name=memo]').fill('123456');
  await expect(sheet.locator('[data-memo-kind]')).toBeVisible();
  await next.click();
  await expect(sheet).toContainText('Send $12.50?');
  await expect(sheet).toContainText('Memo ID');
  expect((await sheet.locator('.secret').textContent())!.replace(/\s/g, '')).toBe(YOU);
  await sheet.getByRole('button', { name: 'Not now' }).click();
  expect(await did(page)).toEqual([['payee', YOU]]);

  // A link someone shared fills in their address, and nothing else.
  await page.evaluate(a => { location.hash = `pay-${a}`; }, YOU);
  await expect(sheet.locator('[name=to]')).toHaveValue(YOU);
  await sheet.locator('[name=amount]').fill('5');
  await next.click();
  await sheet.getByRole('button', { name: 'Send it' }).click();
  await expect(sheet).toContainText('You have $45 left');
  expect((await did(page)).at(-1)).toEqual(['pay', YOU, '50000000', null]);
  await expect(sheet.getByRole('link', { name: 'See it on Stellar' })).toHaveAttribute('href', /testnet/);
});

test('money never goes where it would be lost', async ({ page }) => {
  const send = async () => {
    await page.locator('[data-act=transfer-menu]').click();
  await page.locator('#sheet').getByRole('button', { name: 'Send' }).click();
    await page.locator('#sheet [name=to]').fill(YOU);
    await page.locator('#sheet [name=amount]').fill('5');
    await page.locator('#sheet').getByRole('button', { name: 'Next' }).click();
  };
  await real(page, { usdc: false });
  await send();
  await expect(page.locator('#toast')).toContainText('isn’t set up for USDC');
  await real(page, { needsMemo: true });
  await send();
  await expect(page.locator('#toast')).toContainText('needs a memo');
  expect((await did(page)).filter(x => (x as string[])[0] === 'pay')).toEqual([]);
  await real(page, { wallet: '0' });
  await page.locator('[data-act=transfer-menu]').click();
  await page.locator('#sheet').getByRole('button', { name: 'Send' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Receive money' }).click();
  await expect(page.locator('#sheet')).toContainText('Only USDC');
});
