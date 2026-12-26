import { expect, test, type Page } from '@playwright/test';

const ME = 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN', TOKEN = 'a'.repeat(32), ID = '11111111-1111-4111-8111-111111111111', DAY = 86_400, now = () => Math.floor(Date.now() / 1000);
const day = (n: number) => new Date(Date.now() + n * DAY * 1000).toISOString().slice(0, 10);
let problems: string[] = [], calls: { path: string; body: unknown }[] = [];
type Reply = { json?: unknown } | undefined;
async function service(page: Page, reply: (path: string) => Reply) {
  const usual: Record<string, Reply> = { 'GET /me': { json: { address: ME, email: null, emailVerified: false } }, 'GET /vaults': { json: { vaults: [{ id: 0, friend: null }] } }, 'GET /me/settings': { json: { settings: null } }, 'PUT /me/settings': {}, 'GET /activity': { json: { items: [], complete: true, gap: false } }, 'GET /features': { json: { emails: true } }, 'GET /groups': { json: { groups: [] } } };
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.route('**/api/v1/**', r => {
    const path = `${r.request().method()} ${new URL(r.request().url()).pathname.replace('/api/v1', '')}`;
    calls.push({ path, body: r.request().postDataJSON() });
    const a = reply(path) ?? usual[path];
    return a ? r.fulfill(a.json === undefined ? { status: 204 } : { json: a.json }) : r.fulfill({ status: 404, json: { error: { code: 'x', message: 'Not in this test' } } });
  });
}
const real = (page: Page) => page.evaluate(address => {
  const d = 864e5;
  (window as unknown as { useStore(s: unknown): void }).useStore({ sample: false, address, state: 'ready', wallet: 500000000n, gifts: [], refresh: async () => {}, vaults: [{ id: 0, kind: 'rent', name: 'Rent', target: 9000000000n, saved: 250000000n, createdAt: Date.now() - d, openAt: Date.now() + 60 * d, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null }] });
}, ME);
const fits = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
const body = (path: string) => calls.findLast(c => c.path === path)?.body;
test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('breakday-settings', JSON.stringify({ toured: true }))); problems = []; calls = []; page.on('pageerror', e => problems.push(e.message)); });
test.afterEach(() => expect(problems).toEqual([]));

test('a friend is invited with a link, and the owner chooses what they see', async ({ page }) => {
  let friend: object | null = null;
  await service(page, path => {
    if (path === 'GET /vaults') return { json: { vaults: [{ id: 0, friend }] } };
    if (path === 'GET /vaults/0/messages') return { json: { messages: [] } };
    if (path === 'GET /vaults/0/history') return { json: { items: [], nextCursor: null } };
    if (path === 'POST /vaults/0/friend/link') { friend = { firstName: 'Tobi', status: 'invited', shareProgress: false, shareAmount: false, alerts: false, link: TOKEN }; return { json: { link: TOKEN } }; }
    if (path === 'PUT /vaults/0/friend/share') return {};
  });
  await page.goto('/#vault-0');
  await real(page);
  await page.getByRole('button', { name: 'Choose a friend' }).click();
  await page.getByRole('button', { name: 'Send a link on WhatsApp' }).click();
  await page.getByLabel('Their first name').fill('Tobi');
  await page.getByLabel(/^Your first name/).fill('Ada');
  await page.getByRole('button', { name: 'Make the link' }).click();
  const wa = new URL((await page.getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href'))!);
  expect(wa.origin).toBe('https://wa.me');
  expect(wa.searchParams.get('text')).toContain(`/#friend-${TOKEN}`);
  await expect(page.getByRole('img', { name: 'QR code with the link' })).toBeVisible();
  await fits(page);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#vault-side')).toContainText('Send Tobi your link.');
  await page.locator('[data-share=progress]').check();
  await expect.poll(() => body('PUT /vaults/0/friend/share')).toEqual({ progress: true, amount: false });
  await expect(page.locator('[data-share=amount]')).not.toBeChecked();
});

test('a friend with a link sees only what was shared, and can ask for emails', async ({ page }) => {
  await service(page, path => {
    if (path === `GET /friend/${TOKEN}`) return { json: { status: 'accepted', friendFirstName: 'Tobi', alerts: false, vault: { name: 'Rent', openAt: now() + 60 * DAY, earlyAt: null, state: 'shut', progress: 40, amount: null } } };
    if (path === `POST /friend/${TOKEN}/email`) return {};
  });
  await page.goto(`/#friend-${TOKEN}`);
  await expect(page.locator('#friend-low')).toContainText('40% of the way');
  await expect(page.locator('#friend-low')).not.toContainText('$');
  await page.getByRole('button', { name: 'Email me if they ask to open early' }).click();
  await page.getByLabel('Your email').fill('nope');
  await page.getByRole('button', { name: 'Send me the link' }).click();
  await expect(page.getByRole('alert')).toHaveText('Check your email address.');
  await page.getByLabel('Your email').fill('tobi@example.com');
  await page.getByRole('button', { name: 'Send me the link' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check your inbox.');
  expect(body(`POST /friend/${TOKEN}/email`)).toEqual({ email: 'tobi@example.com' });
});

test('starting a group, cheering and leaving', async ({ page }) => {
  let groups: object[] = [];
  const group = () => ({ id: ID, name: 'Trip <b>', cover: 4, target: '10000000000', deadline: day(90), mine: true, saved: '3000000000', link: TOKEN, members: [{ id: 'm1', name: 'Ada', me: true, saved: '250000000', vaultId: 0, showAmount: false }, { id: 'm2', name: 'Kemi', me: false, saved: null, vaultId: null, showAmount: false }, { id: 'm3', name: 'Tobi', me: false, saved: '750000000', vaultId: null, showAmount: true }], reactions: [], milestones: [{ percent: 25, at: now() }] });
  await service(page, path => {
    if (path === 'GET /groups') return { json: { groups } };
    if (path === 'POST /groups') { groups = [group()]; return { json: { id: ID } }; }
    if (path === `POST /groups/${ID}/react`) return {};
    if (path === `DELETE /groups/${ID}/me`) { groups = []; return {}; }
  });
  await page.goto('/#groups');
  await real(page);
  await expect(page.locator('#v-groups')).toContainText('Better together.');
  await page.getByRole('button', { name: 'Start a group' }).click();
  await page.getByRole('button', { name: 'Start it' }).click();
  await expect(page.getByRole('alert')).toHaveText('Give the group a name.');
  await page.getByLabel('What’s it for?').fill('Trip <b>');
  await page.getByRole('radio', { name: 'Colour 5' }).check();
  await page.getByLabel('By when?').fill(day(90));
  await page.getByLabel('Your name in the group').fill('Ada');
  await fits(page);
  await page.getByRole('button', { name: 'Start it' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trip <b>');
  expect(body('POST /groups')).toEqual({ name: 'Trip <b>', cover: 4, target: '10000000000', deadline: day(90), displayName: 'Ada', vaultId: 0, showAmount: false });
  await expect(page.locator('#v-group')).toContainText('Keeps their amount private');
  await expect(page.locator('#v-group')).toContainText('only you see this');
  await fits(page);
  await page.getByRole('group', { name: 'Cheer Kemi on' }).getByRole('button', { name: 'Send fire' }).click();
  await expect.poll(() => body(`POST /groups/${ID}/react`)).toEqual({ to: 'm2', kind: 'fire' });
  await page.getByRole('button', { name: 'Invite people' }).click();
  expect(new URL((await page.getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href'))!).searchParams.get('text')).toContain(`/#join-${TOKEN}`);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave the group' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.locator('#v-groups')).toContainText('Better together.');
});

test('joining a group needs a press, and a dead link says so', async ({ page }) => {
  let joined = false;
  await service(page, path => {
    if (path === `GET /groups/join/${TOKEN}`) return { json: { name: 'Trip', cover: 1, target: '10000000000', deadline: day(90), people: 2 } };
    if (path === `POST /groups/join/${TOKEN}`) { joined = true; return { json: { id: ID } }; }
  });
  await page.goto(`/#join-${TOKEN}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Join “Trip”?');
  await expect(page.locator('#friend-low')).toContainText('2 people are saving $1,000');
  await expect(page.getByRole('button', { name: 'Connect a wallet' })).toBeVisible();
  await real(page);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  expect(joined).toBe(false);
  await page.getByLabel('Your name in the group').fill('Ada');
  await page.locator('#sheet').getByRole('button', { name: 'Join' }).click();
  await expect.poll(() => body(`POST /groups/join/${TOKEN}`)).toEqual({ displayName: 'Ada', vaultId: 0, showAmount: false });
  await expect(page.locator('#v-groups')).toContainText('Better together.');
  await page.goto(`/#join-${'b'.repeat(32)}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Not in this test');
});

test('the sample has a group and a year to look back on, and can hide amounts', async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#groups');
  await page.getByRole('link', { name: /Family December/ }).click();
  await page.getByRole('group', { name: 'Cheer Tobi on' }).getByRole('button', { name: 'Send clap' }).click();
  await expect(page.locator('#toast')).toContainText('sent');
  await page.goto(`/#group-${ID}`);
  await expect(page.locator('#v-group')).toContainText('Connect the wallet you joined with');
  await page.goto('/#wrapped');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('#wrap-mid')).toContainText('$');
  await page.getByRole('button', { name: 'Hide amounts' }).click();
  await expect(page.locator('#wrap-mid')).not.toContainText('$');
  const saved = page.waitForEvent('download');
  await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: () => false }); });
  await page.getByRole('button', { name: 'Share this card' }).click();
  expect((await saved).suggestedFilename()).toBe('Breakday wrapped.png');
  await fits(page);
});
