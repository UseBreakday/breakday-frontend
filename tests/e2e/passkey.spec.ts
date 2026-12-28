import { expect, test, type Page } from '@playwright/test';
import { Account, Asset, Contract, Keypair, nativeToScVal, Address, Operation, TransactionBuilder } from '@stellar/stellar-sdk';

const NET = 'Test SDF Network ; September 2015', VAULTS = 'CCILSO3W3TLQHSCKO23IOR75WZUMI7ALKVVWF55ZIRI7PXABMOZHVT5G';
/** A phone with a passkey keeper that answers by itself. `able` is whether it can give us a key at all. */
async function phone(page: Page, able = true) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: able, automaticPresenceSimulation: true, defaultBackupEligibility: true, defaultBackupState: true } });
  return { cdp, authenticatorId };
}
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('breakday-wallet') ?? 'null') as { name: string; address: string; credential: string; backed: boolean } | null);
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('breakday-settings', JSON.stringify({ toured: true })));
  // No Stellar here: a new address that nobody has used yet.
  await page.route(/^https:\/\/horizon-testnet/, r => r.fulfill({ status: 404, json: {} }));
  await page.route(/^https:\/\/soroban-testnet/, async r => {
    const { id, method, params } = r.request().postDataJSON() as { id: number; method: string; params: { transaction?: string } };
    if (method === 'getLedgerEntries') return r.fulfill({ json: { jsonrpc: '2.0', id, result: { latestLedger: 9, entries: [] } } });
    if (method !== 'simulateTransaction') return r.fulfill({ json: { jsonrpc: '2.0', id, error: { code: 1, message: 'no' } } });
    const tx = TransactionBuilder.fromXDR(params.transaction!, NET), list = JSON.stringify(tx.toXDR()).length > 0 && Buffer.from(params.transaction!, 'base64').includes('list');
    await r.fulfill({ json: { jsonrpc: '2.0', id, result: { latestLedger: 9, minResourceFee: '1', transactionData: '', results: [{ auth: [], xdr: (list ? nativeToScVal([]) : nativeToScVal(0, { type: 'u32' })).toXDR('base64') }] } } });
  });
});
async function join(page: Page) {
  await page.goto('/#vaults');
  await page.locator('#nav-wallet').click();
  await page.locator('#sheet').getByRole('button', { name: 'Continue with a passkey', exact: true }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Unlock it' }).click();
  await expect(page.locator('#v-vaults')).toContainText('Nothing locked yet.');
}

test('joining makes the same wallet every time, and nothing secret is kept', async ({ page }) => {
  await phone(page);
  await join(page);
  const first = await saved(page);
  expect(first).toMatchObject({ name: 'passkey', backed: false });
  expect(first!.address).toMatch(/^G[A-Z2-7]{55}$/);
  expect(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + document.cookie + document.documentElement.outerHTML)).not.toMatch(/\bS[A-Z2-7]{55}\b/);

  // Leaving, then coming back the way someone on a new phone would.
  await page.goto('/#profile');
  await page.locator('[data-panel=wallet] summary').click();
  await page.getByRole('button', { name: 'Leave this device' }).click();
  await expect(page.locator('#sheet')).toContainText('Don’t delete the Breakday passkey');
  await page.locator('#sheet').getByRole('button', { name: 'Leave' }).click();
  expect(await saved(page)).toBeNull();
  await page.goto('/#vaults');
  await page.locator('#nav-wallet').click();
  await page.locator('#sheet').getByRole('button', { name: 'I’ve joined before' }).click();
  await expect.poll(async () => (await saved(page))?.address).toBe(first!.address);
  await page.reload();
  await expect(page.locator('#nav-wallet')).toHaveText('Practice funds$0');
});

test('the key is shown only to its owner, and really is the key', async ({ page }) => {
  const { cdp, authenticatorId } = await phone(page);
  await join(page);
  await page.goto('/#profile');
  await page.locator('[data-panel=security] summary').click();
  await page.getByRole('button', { name: 'Keep a copy of my key' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet).toContainText('Anyone who has the copy can take your money');
  await sheet.getByRole('button', { name: 'Show my key' }).click();
  const secret = (await page.locator('.secret').textContent())!.replace(/\s/g, '');
  expect(Keypair.fromSecret(secret).publicKey()).toBe((await saved(page))!.address);
  await sheet.getByRole('button', { name: 'I’ve saved it' }).click();
  await expect(page.locator('.secret')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'See my key again' })).toBeVisible();
  expect((await saved(page))!.backed).toBe(true);
  // Someone else holding the phone can't unlock it.
  await page.getByRole('button', { name: 'See my key again' }).click();
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
  await sheet.getByRole('button', { name: 'Show my key' }).click();
  await expect(page.locator('#toast')).toContainText('cancelled', { timeout: 20_000 });
  await expect(page.locator('.secret')).toHaveCount(0);
});

test('every approval says what it is first, and “Not now” signs nothing', async ({ page }) => {
  await phone(page);
  await join(page);
  const { address } = (await saved(page))!;
  const ask = (method: string, ...more: ReturnType<typeof nativeToScVal>[]) => new TransactionBuilder(new Account(address, '1'), { fee: '100', networkPassphrase: NET }).addOperation(new Contract(VAULTS).call(method, new Address(address).toScVal(), ...more)).setTimeout(60).build();
  const sign = (xdr: string) => page.evaluate(async x => { const w = (window as unknown as { theWallet: () => { sign(x: string): Promise<string> } }).theWallet(); try { return await w.sign(x); } catch (e) { return `no: ${(e as Error).message}`; } }, xdr);
  const sheet = page.locator('#sheet'), tx = ask('open', nativeToScVal(0, { type: 'u32' }));
  const no = sign(tx.toXDR());
  await expect(sheet).toContainText('The money goes to');
  await sheet.getByRole('button', { name: 'Not now' }).click();
  expect(await no).toContain('didn’t approve');
  const yes = sign(tx.toXDR());
  await sheet.getByRole('button', { name: 'Open it' }).click();
  const signed = TransactionBuilder.fromXDR(await yes, NET);
  expect(Keypair.fromPublicKey(address).verify(tx.hash(), signed.signatures[0]!.signature)).toBe(true);
  expect(await sign(ask('steal').toXDR())).toContain('wasn’t one of ours');

  // A payment shows the whole address, with nothing on top of it.
  const pay = new TransactionBuilder(new Account(address, '1'), { fee: '100', networkPassphrase: NET }).addOperation(Operation.payment({ destination: Keypair.random().publicKey(), asset: new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'), amount: '5' })).setTimeout(60).build(), stopped = sign(pay.toXDR());
  await expect(sheet).toContainText('Goes to');
  expect(await sheet.locator('.facts div').evaluateAll(rows => rows.every(r => { const [t, d] = [...r.children].map(e => { const x = document.createRange(); x.selectNodeContents(e); return x.getBoundingClientRect(); }); return t!.right < d!.left; }))).toBe(true);
  await sheet.getByRole('button', { name: 'Not now' }).click();
  await stopped;
});

test('a phone that can’t do it says so, and still offers the other ways', async ({ page }) => {
  await phone(page, false);
  await page.goto('/#vaults');
  await page.locator('#nav-wallet').click();
  await page.locator('#sheet').getByRole('button', { name: 'Continue with a passkey', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('can’t keep this kind of key yet');
  expect(await saved(page)).toBeNull();
  await page.locator('#nav-wallet').click();
  await page.locator('#sheet').getByRole('button', { name: 'Use a wallet app' }).click();
  await expect(page.locator('#sheet')).toContainText('Albedo');
});
