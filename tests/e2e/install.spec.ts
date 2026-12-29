import { expect, test, type Page } from '@playwright/test';

const ME = 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN', KEY = `B${'A'.repeat(86)}`, DAY = 864e5;
let problems: string[] = [], calls: { path: string; body: unknown }[] = [];
async function service(page: Page) {
  const usual: Record<string, unknown> = { 'GET /me': { address: ME, email: null, emailVerified: false }, 'GET /vaults': { vaults: [] }, 'GET /me/settings': { settings: null }, 'GET /activity': { items: [], complete: true, gap: false }, 'GET /features': { emails: true, push: KEY }, 'GET /pots': { pots: [] }, 'GET /added': { items: [] }, 'GET /cards': { cards: [] }, 'GET /plans': { plans: [] }, 'GET /skips': { items: [] } };
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.route('**/api/v1/**', r => {
    const path = `${r.request().method()} ${new URL(r.request().url()).pathname.replace('/api/v1', '')}`;
    calls.push({ path, body: r.request().postDataJSON() });
    return usual[path] ? r.fulfill({ json: usual[path] }) : r.fulfill({ status: /DELETE|PUT|forget/.test(path) ? 204 : 404 });
  });
}
const real = (page: Page) => page.evaluate(me => {
  (window as unknown as { useStore(s: unknown, sign: unknown): void }).useStore({ sample: false, address: me, state: 'ready', wallet: 500000000n, gifts: [], vaults: [], refresh: async () => {} }, async () => 'x');
}, ME);
/** A stand-in for the browser's own notifications, which need a real push service. */
const pushes = (page: Page, answer = 'granted') => page.addInitScript(([reply]) => {
  let sub: object | null = null;
  const N = Object.assign(function () {}, { permission: 'default', requestPermission: async () => { N.permission = reply!; return reply; } });
  Object.defineProperty(window, 'Notification', { value: N, configurable: true });
  Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
  const pushManager = {
    getSubscription: async () => sub,
    subscribe: async (o: { applicationServerKey: Uint8Array; userVisibleOnly: boolean }) => (sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/one', options: { applicationServerKey: o.applicationServerKey.buffer }, toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/one', keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } }), unsubscribe: async () => { sub = null; return true; } }),
  };
  Object.defineProperty(navigator, 'serviceWorker', { value: { controller: null, addEventListener() {}, register: async () => ({ pushManager, waiting: null, addEventListener() {}, update: async () => {} }) }, configurable: true });
}, [answer]);
const body = (path: string) => calls.findLast(c => c.path === path)?.body;
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!localStorage.getItem('breakday-settings')) localStorage.setItem('breakday-settings', JSON.stringify({ toured: true })); }); problems = []; calls = []; page.on('pageerror', e => problems.push(e.message)); });
test.afterEach(() => expect(problems).toEqual([]));

test('the browser is offered an app with every icon it needs', async ({ page, request }) => {
  await page.goto('/');
  const favicon = await page.locator('link[rel=icon]').getAttribute('href');
  await expect(page.locator('.logo img')).toHaveAttribute('src', favicon!);
  await expect.poll(() => page.locator('.logo img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect((await request.get(favicon!)).headers()['content-type']).toContain('image/svg+xml');
  const m = await (await request.get((await page.locator('link[rel=manifest]').getAttribute('href'))!)).json();
  expect(m).toMatchObject({ display: 'standalone', start_url: '/#vaults', id: '/' });
  for (const i of [...m.icons.map((x: { src: string }) => x.src), await page.locator('link[rel=apple-touch-icon]').getAttribute('href'), '/icons/badge.png?v=2']) expect((await request.get(i)).headers()['content-type'], i).toBe('image/png');
});

test.describe('with the offline worker', () => {
  test.use({ serviceWorkers: 'allow' });
  test('opens without internet, and never keeps private answers', async ({ page, context }) => {
    await page.goto('/#vaults');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const kept = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname)))).flat());
    expect(kept).toContain('/');
    expect(kept.filter(p => p.startsWith('/api'))).toEqual([]);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#v-vaults')).toBeVisible();
    await page.goto('/#gifts');
    await expect(page.locator('#v-gifts h1')).toHaveText('Gifts');
    await context.setOffline(false);
  });

  test('a push from outside becomes a notification, even a broken one', async ({ page, context, baseURL }) => {
    await context.grantPermissions(['notifications']);
    await page.goto('/#vaults');
    const cdp = await context.newCDPSession(page), ids = new Set<string>();
    cdp.on('ServiceWorker.workerRegistrationUpdated', e => { for (const r of e.registrations) if (r.isDeleted) ids.delete(r.registrationId); else ids.add(r.registrationId); });
    await cdp.send('ServiceWorker.enable');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated');
    const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => [n.title, n.body, n.data as string]));
    // The browser can still list a worker from the test before, so every one it knows gets the push.
    const push = async (data: string) => { for (const registrationId of ids) await cdp.send('ServiceWorker.deliverPushMessage', { origin: baseURL!, registrationId, data }).catch(() => {}); };
    // Ours can turn up a moment after an old one, so it is sent until it lands. The tag keeps it to one notification.
    const lands = (data: string, seen: string[][]) => expect(async () => { await push(data); await expect.poll(shown, { timeout: 1500 }).toEqual(seen); }).toPass({ timeout: 30_000 });
    await lands(JSON.stringify({ title: 'Today is the day', body: '“Rent” is ready to open.', to: '#vault-3', tag: 'today-3' }), [['Today is the day', '“Rent” is ready to open.', '#vault-3']]);
    await lands(JSON.stringify({ title: 'Hi', body: 'x', to: 'https://evil.example', tag: 'today-3' }), [['Hi', 'x', '#notices']]);
    // Delivery of a CDP push can lag or be dropped while a worker restarts.
    // Retry the delivery, just as above; still require the actual fallback notification.
    await expect(async () => {
      await push('not json');
      await expect.poll(shown, { timeout: 1500 }).toContainEqual(['Breakday', 'Something new is waiting for you.', '#notices']);
    }).toPass({ timeout: 30_000 });
  });

  test('a notification opens the right page, and nothing outside the app', async ({ page }) => {
    await page.goto('/#vaults');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const send = (to: unknown) => page.evaluate(x => { navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { to: x } })); }, to);
    for (const bad of ['https://evil.example', '//evil.example', 'javascript:alert(1)', '#a b', 7, null]) await send(bad);
    expect(new URL(page.url()).hash).toBe('#vaults');
    await send('#notices');
    await expect(page.locator('#v-notices')).toBeVisible();
  });
});

test('vaults stay on screen without Stellar, marked as old, and nothing can be changed', async ({ page }) => {
  await service(page);
  await page.addInitScript(([me, d]) => {
    if (sessionStorage.getItem('once')) return;
    sessionStorage.setItem('once', '1');
    const n = (x: number) => ({ $n: String(x) });
    localStorage.setItem('breakday-wallet', JSON.stringify({ name: 'albedo', address: me }));
    localStorage.setItem('breakday-seen', JSON.stringify({ address: me, at: Date.now() - 3600_000, wallet: n(5e8), state: 'ready', gifts: [], vaults: [{ id: 1e9, kind: 'rent', name: 'Rent', target: n(9e9), saved: n(25e8), createdAt: Date.now() - d, openAt: Date.now() + 60 * d, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null }] }));
  }, [ME, DAY] as const);
  await page.goto('/#vaults');
  await expect(page.locator('#stale')).toContainText('This is from', { timeout: 40_000 });
  await expect(page.locator('#v-vaults')).toContainText('$250');
  await page.evaluate(() => { location.hash = '#vault-1000000000'; });
  await page.getByRole('button', { name: 'Ask to open it early' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Ask to open it' }).click();
  await expect(page.locator('#toast')).toContainText('you can’t change anything until we reach Stellar');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // Disconnecting takes the copy with it.
  await page.evaluate(() => { location.hash = '#profile'; });
  await expect(page.locator('#stale')).toHaveCSS('position','static');
  await page.locator('[data-panel=wallet] summary').click();
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.locator('#stale')).toBeEmpty();
  expect(await page.evaluate(() => localStorage.getItem('breakday-seen'))).toBeNull();
});

test('installing is offered when the browser can', async ({ page }) => {
  await page.goto('/#profile');
  await expect(page.getByText('Put Breakday on your phone')).toHaveCount(0);
  await page.evaluate(() => { dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { (window as unknown as { asked: boolean }).asked = true; }, userChoice: Promise.resolve({ outcome: 'accepted' }) })); });
  await page.getByRole('button', { name: 'Add it' }).click();
  await expect(page.locator('#toast')).toContainText('on your device');
  expect(await page.evaluate(() => (window as unknown as { asked: boolean }).asked)).toBe(true);
  await expect(page.getByText('Put Breakday on your phone')).toHaveCount(0);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1' });
  test('the steps are explained', async ({ page }) => {
    await page.goto('/#profile');
    await page.getByRole('button', { name: 'Add it' }).click();
    await expect(page.locator('#sheet')).toContainText('Add to Home Screen');
  });
});

test('notifications are turned on by a press, and off again', async ({ page }) => {
  await pushes(page);
  await service(page);
  await page.goto('/#profile');
  await expect(page.locator('#v-profile')).toContainText('They work with real vaults');
  await real(page);
  await page.locator('[data-panel=alerts] summary').click();
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.locator('#v-profile')).toContainText('On for this device');
  expect(body('PUT /devices')).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/one', keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } });
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.locator('#v-profile')).toContainText('Off for this device');
  expect(body('POST /devices/forget')).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/one' });
});

test('a device that says no is told how to change its mind', async ({ page }) => {
  await pushes(page, 'denied');
  await service(page);
  await page.goto('/#profile');
  await real(page);
  await page.locator('[data-panel=alerts] summary').click();
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.locator('#v-profile')).toContainText('You’ve blocked them');
  expect(body('PUT /devices')).toBeUndefined();
});
