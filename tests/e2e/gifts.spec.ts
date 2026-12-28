import { expect, test, type Page } from '@playwright/test';

// These check rules and words, not movement. Drawing the light without a graphics card can use up a test's whole minute.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const ME = 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN', YOU = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5', TOKEN = 'a'.repeat(32), HASH = 'c'.repeat(64), ID = 1_000_000_000, now = () => Math.floor(Date.now() / 1000), DAY = 86_400;
let problems: string[] = [], calls: { path: string; body: unknown }[] = [];
type Reply = { json?: unknown } | undefined;
async function service(page: Page, reply: (path: string) => Reply = () => undefined) {
  const usual: Record<string, Reply> = { 'GET /me': { json: { address: ME, email: null, emailVerified: false } }, 'GET /vaults': { json: { vaults: [] } }, 'GET /me/settings': { json: { settings: null } }, 'PUT /me/settings': {}, 'GET /activity': { json: { items: [], complete: true, gap: false } }, 'GET /features': { json: { emails: true } }, 'GET /pots': { json: { pots: [] } }, 'GET /added': { json: { items: [] } }, 'GET /cards': { json: { cards: [] } }, 'GET /plans': { json: { plans: [] } }, 'GET /skips': { json: { items: [] } } };
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.route('**/api/v1/**', async r => {
    const path = `${r.request().method()} ${new URL(r.request().url()).pathname.replace('/api/v1', '')}`;
    calls.push({ path, body: r.request().postDataJSON() });
    if (path === 'GET /me') await new Promise(done => { setTimeout(done, 700); });
    const a = reply(path) ?? usual[path];
    return a ? r.fulfill(a.json === undefined ? { status: 204 } : { json: a.json }) : r.fulfill({ status: 404, json: { error: { code: 'x', message: 'This link doesn’t work any more.' } } });
  });
}
/** A stand-in for the contract that writes down what it was asked to do. */
const real = (page: Page, vault: object | null = {}, gifts: object[] = []) => page.evaluate(([me, id, more, given, hash]) => {
  const d = 864e5, w = window as unknown as { did: unknown[]; useStore(s: unknown, sign?: unknown): void };
  w.did = [];
  const s = {
    sample: false, address: me, state: 'ready', wallet: 500000000n, gifts: (given as { amount: number }[]).map(g => ({ ...g, amount: BigInt(g.amount) })), refresh: async () => {},
    vaults: more ? [{ id, kind: 'rent', name: 'Rent', target: 9000000000n, saved: 1000000000n, createdAt: Date.now() - d, openAt: Date.now() + 60 * d, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null, ...(more as object) }] : [] as Record<string, unknown>[],
    async take(i: number, n: bigint) { w.did.push(['take', i, String(n)]); Object.assign(s.vaults[0]!, { saved: 750000000n, shareUsed: true }); },
    async setAccepting(i: number, on: boolean) { w.did.push(['accepting', i, on]); Object.assign(s.vaults[0]!, { accepting: on }); },
    async contribute(o: string, i: number, n: bigint) { w.did.push(['contribute', o, i, String(n)]); return hash; },
    async canHold(a: string) { w.did.push(['canHold', a]); return true; },
    async give(g: { amount: bigint }) { w.did.push(['give', { ...g, amount: String(g.amount) }]); return 0; },
    async takeBack(g: number) { w.did.push(['takeBack', g]); (s.gifts as { state?: string }[])[0]!.state = 'taken-back'; },
    async accept(from: string, g: number) { w.did.push(['accept', from, g]); s.vaults.push({ id, kind: 'other', name: 'Birthday', target: 500000000n, saved: 500000000n, createdAt: Date.now(), openAt: Date.now() + 40 * d, earlyAt: null, closed: false, rule: 'strict', percent: 0, shareUsed: false, accepting: false, giver: from }); return id; },
  };
  w.useStore(s, async () => 'x');
}, [ME, ID, vault, gifts, HASH] as const);
const did = (page: Page) => page.evaluate(() => (window as unknown as { did: unknown[] }).did);
const fits = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
const clear = (page: Page) => expect.poll(() => page.evaluate(() => document.querySelector('#new-low h1')!.getBoundingClientRect().top - (() => { const m = document.querySelector<HTMLElement>('#new-mid')!, b = m.getBoundingClientRect(); return b.top + b.height / 2 + parseFloat(m.style.getPropertyValue('--r')) * 1.15; })())).toBeGreaterThan(0);
const body = (path: string) => calls.findLast(c => c.path === path)?.body;
const open = async (page: Page, vault: object) => { await page.goto('/#vaults'); await real(page, vault); await page.evaluate(id => { location.hash = `#vault-${id}`; }, ID); };
test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('breakday-settings', JSON.stringify({ toured: true }))); problems = []; calls = []; page.on('pageerror', e => problems.push(e.message)); });
test.afterEach(() => expect(problems).toEqual([]));

test('a strict vault needs a clear yes, and never more than a year', async ({ page }) => {
  await service(page);
  await page.goto('/#vaults');
  await page.locator('a.v.add').click();
  const next = page.locator('[data-do=next]');
  await page.locator('.goal-card[data-offset="0"]').click();
  await next.click();
  await page.getByLabel('Or type the date').fill(new Date(Date.now() + 500 * DAY * 1000).toISOString().slice(0, 10));
  await next.click();
  await expect(page.getByRole('radio', { name: /Strict/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: '1 month' }).click();
  await next.click();
  await page.getByRole('radio', { name: /Emergency/ }).click();
  await clear(page);
  await page.getByRole('radio', { name: /Strict/ }).click();
  await expect(page.locator('#new-low')).toContainText('Nobody can help you open it, including us.');
  await next.click();
  await next.click();
  await next.click();
  await expect(page.locator('.check')).toContainText('Need it sooner?Not possible');
  await expect(page.locator('#shut-it')).toBeDisabled();
  await clear(page);
  await page.getByRole('checkbox').check();
  await expect(page.locator('#shut-it')).toBeEnabled();
  await page.locator('#shut-it').scrollIntoViewIfNeeded();
  await page.locator('#shut-it').dispatchEvent('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0 });
  await expect(page.locator('#vault-side')).toContainText('This one stays shut');
  await expect(page.getByRole('button', { name: 'Ask to open it early' })).toHaveCount(0);
  await fits(page);
});

test('the emergency share comes out once, and says so first', async ({ page }) => {
  await service(page);
  await open(page, { rule: 'emergency', percent: 25 });
  await expect(page.locator('#vault-side')).toContainText('up to 25% straight away. That’s $25 now.');
  await page.getByRole('button', { name: 'Take money out' }).click();
  await expect(page.locator('#sheet')).toContainText('uses up your one time');
  await page.getByLabel(/^How much, in dollars/).fill('25.01');
  await page.getByRole('button', { name: 'Take it out' }).click();
  await expect(page.getByRole('alert')).toHaveText('The most you can take is $25.');
  await page.getByLabel(/^How much, in dollars/).fill('25');
  await page.getByRole('button', { name: 'Take it out' }).click();
  await expect(page.locator('#vault-side')).toContainText('You’ve used your one time.');
  expect(await did(page)).toEqual([['take', ID, '250000000']]);
  await expect(page.getByRole('button', { name: 'Ask to open it early' })).toBeVisible();
});

test('an older vault keeps its own rules, with nothing new offered', async ({ page }) => {
  await service(page);
  await page.goto('/#vaults');
  await real(page, { id: 0 });
  await page.evaluate(() => { location.hash = '#vault-0'; });
  await expect(page.getByRole('button', { name: 'Ask to open it early' })).toBeVisible();
  await expect(page.locator('#vault-side')).not.toContainText('Let others add money');
});

test('letting others add money, with a link that can be stopped', async ({ page }) => {
  let on = false;
  await service(page, path => {
    if (path === `PUT /vaults/${ID}/pot`) { on = true; return { json: { link: TOKEN } }; }
    if (path === `DELETE /vaults/${ID}/pot`) { on = false; return {}; }
    if (path === 'GET /pots') return { json: { pots: on ? [{ vaultId: ID, link: TOKEN, ownerName: 'Ada', showProgress: true }] : [] } };
    if (path === 'GET /added') return { json: { items: [{ vaultId: ID, from: YOU, amount: '100000000', at: now(), txHash: HASH, name: 'Uncle T', text: '<b>Proud</b>' }] } };
  });
  await open(page, {});
  await expect(page.locator('#vault-side')).toContainText('Uncle T added $10');
  await expect(page.locator('#vault-side')).toContainText('<b>Proud</b>');
  await page.getByRole('button', { name: 'Turn it on' }).click();
  await expect(page.locator('#sheet')).toContainText('They can never open your vault');
  await page.locator('#sheet').getByRole('button', { name: 'Turn it on' }).click();
  await page.getByLabel(/^Your name/).fill('Ada');
  await page.getByRole('checkbox', { name: /Show my progress/ }).check();
  await page.getByRole('button', { name: 'Make the link' }).click();
  expect(new URL((await page.getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href'))!).searchParams.get('text')).toContain(`/#add-${TOKEN}`);
  expect(body(`PUT /vaults/${ID}/pot`)).toEqual({ ownerName: 'Ada', showProgress: true });
  expect(await did(page)).toEqual([['accepting', ID, true]]);
  await page.getByRole('button', { name: 'Stop this link' }).click();
  await expect(page.locator('#toast')).toContainText('stopped working');
});

test('adding to someone’s vault says it can’t be undone, then leaves a message', async ({ page }) => {
  let accepting = true;
  await service(page, path => {
    if (path === `GET /pot/${TOKEN}`) return { json: { owner: YOU, vaultId: ID, ownerName: 'Ada', name: 'School fees', openAt: now() + 60 * DAY, rule: { tag: 'Flexible', percent: null }, accepting, progress: 62 } };
    if (path === 'POST /notes') return {};
  });
  await page.goto(`/#add-${TOKEN}`);
  await expect(page.locator('#friend-low')).toContainText('you can’t take it back');
  await expect(page.locator('#friend-low')).toContainText('Ada can take it out at any time.');
  await expect(page.locator('#friend-mid')).toHaveText('62%of the way there');
  await expect(page.getByRole('button', { name: 'Join to add' })).toBeVisible();
  await fits(page);
  await real(page, null);
  await page.getByRole('button', { name: '$10' }).click();
  await page.getByLabel(/^Or type an amount/).fill('0.99');
  await page.getByRole('button', { name: 'Add it' }).click();
  await expect(page.locator('#toast')).toContainText('$1 or more');
  await page.getByLabel(/^Or type an amount/).fill('12.50');
  await page.getByLabel(/^Your name/).fill('Uncle T');
  await page.getByLabel('A message').fill('Keep going');
  await page.getByRole('button', { name: 'Add it' }).click();
  await expect(page.locator('#sheet')).toContainText('you can’t get it back');
  expect(await did(page)).toEqual([]);
  await page.locator('#sheet').getByRole('button', { name: 'Add $12.50' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Thank you.');
  expect(await did(page)).toEqual([['contribute', YOU, ID, '125000000']]);
  await expect.poll(() => body('POST /notes')).toEqual({ txHash: HASH, name: 'Uncle T', text: 'Keep going' });
  accepting = false;
  await page.goto('/#home');
  await page.reload();
  await page.goto(`/#add-${TOKEN}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ada isn’t taking money for this right now.');
});

test('a gift is checked twice before it is locked, and can be taken back', async ({ page }) => {
  await service(page, path => (path === 'POST /cards' ? { json: { link: TOKEN } } : undefined));
  await page.goto('/#vaults');
  await real(page, null, [{ id: 3, recipient: YOU, name: 'Wedding', kind: 'other', amount: 200000000, openAt: Date.now() + 9 * DAY * 1000, rule: 'wait', state: 'waiting', createdAt: 1 }]);
  await page.goto(`/#give-${YOU}`);
  const sheet = page.locator('#sheet');
  await expect(sheet.getByLabel(/^Who is it for/)).toHaveValue(YOU);
  await sheet.getByLabel(/^Who is it for/).fill('tobi');
  await sheet.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('alert')).toContainText('isn’t a wallet address');
  await sheet.getByLabel(/^Who is it for/).fill(ME);
  await sheet.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('alert')).toContainText('your own wallet');
  await sheet.getByLabel(/^Who is it for/).fill(YOU);
  await sheet.getByLabel('From').fill('Ada');
  await sheet.getByLabel(/^A message/).fill('Enjoy');
  await sheet.getByLabel(/^What if they need/).selectOption('strict');
  await sheet.getByRole('button', { name: 'Next' }).click();
  await expect(sheet).toContainText(YOU);
  await expect(sheet).toContainText('They can’t open it before then.');
  expect(await did(page)).toEqual([['canHold', YOU]]);
  await sheet.getByRole('button', { name: 'Lock the gift' }).click();
  await expect(sheet).toContainText('Send them the card');
  expect((await did(page) as unknown[][])[1]).toMatchObject(['give', { recipient: YOU, amount: '100000000', rule: 'strict', name: 'Birthday' }]);
  expect(body('POST /cards')).toEqual({ giftId: 0, fromName: 'Ada', text: 'Enjoy', occasion: 'birthday' });
  await sheet.getByRole('button', { name: 'Done' }).click();
  await fits(page);
  await page.getByRole('button', { name: 'Take it back' }).click();
  await sheet.getByRole('button', { name: 'Take it back' }).click();
  await expect(page.locator('#v-gifts')).toContainText('You took it back');
});

test('only the right wallet can accept a gift, and then it is a vault', async ({ page }) => {
  let recipient = YOU;
  await service(page, path => (path === `GET /card/${TOKEN}` ? { json: { giver: YOU, giftId: 2, recipient, name: 'Birthday', amount: '500000000', openAt: now() + 40 * DAY, rule: { tag: 'Strict', percent: null }, state: 'Waiting', fromName: 'Ada', text: '<i>Enjoy</i>', occasion: 'birthday' } } : undefined));
  await page.goto(`/#gift-${TOKEN}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Happy birthday');
  await expect(page.locator('#friend-low')).toContainText('<i>Enjoy</i>');
  await fits(page);
  await real(page, null);
  await expect(page.locator('#friend-low')).toContainText('This gift is for the wallet GBBD…FLA5');
  await expect(page.getByRole('button', { name: 'Accept it' })).toBeDisabled();
  recipient = ME;
  await page.goto('/#home');
  await page.reload();
  await page.goto(`/#gift-${TOKEN}`);
  await real(page, null);
  await page.getByRole('button', { name: 'Accept it' }).click();
  await expect(page.locator('#vault-side h1')).toHaveText('Birthday');
  await expect(page.locator('#vault-side')).toContainText('A gift fromGBBD…FLA5');
  expect(await did(page)).toEqual([['accept', YOU, 2]]);
});
