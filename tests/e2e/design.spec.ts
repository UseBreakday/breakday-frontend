import { expect, test, type Page } from '@playwright/test';

// Still pictures measure the same and leave the test computer free for the others.
test.use({ contextOptions: { reducedMotion: 'reduce' } });
/** The faults a design review found once, so they can't quietly come back. */
test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('breakday-settings', JSON.stringify({ toured: true, displayName: 'Ada', badges: ['first', 'vault-1'] }))); await page.route('**/api/v1/**', r => r.fulfill({ status: 404, json: { error: { code: 'x', message: 'x' } } })); });
const PAGES = ['vaults', 'insights', 'notices', 'profile', 'coach', 'ideas', 'friends', 'explore', 'groups', 'gifts', 'vault-0', 'vault-1', 'new'];
const go = async (page: Page, hash: string) => { await page.goto(`/#${hash}`); await page.waitForTimeout(250); };
/** Everything someone can press, and whether a finger can hit it. Links inside a sentence are allowed to be text-sized. */
const small = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('a,button,input,select')].filter(e => {
  const hit = /checkbox|radio/.test((e as HTMLInputElement).type) ? e.closest('label') ?? e : e, r = hit.getBoundingClientRect();
  return r.width > 0 && !e.closest('[hidden]') && !(e.classList.contains('txt') && e.parentElement!.matches('p,small,span')) && (r.width < 43.5 || r.height < 43.5);
}).map(e => e.outerHTML.slice(0, 90)));

for (const [name, width, height] of [['a small phone', 320, 640], ['this screen', 0, 0]] as const) {
  test(`every page fits and can be pressed on ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    if (width) await page.setViewportSize({ width, height });
    for (const hash of PAGES) {
      await go(page, hash);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${hash} is too wide`).toBeLessThanOrEqual(0);
      expect(await small(page), `${hash} has something too small to press`).toEqual([]);
    }
  });
}

test('the light never touches the words, on any screen, in any step', async ({ page }) => {
  test.setTimeout(90_000);
  for (const [width, height] of [[320, 568], [390, 664], [390, 844], [820, 1180], [1280, 720], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/#vaults');
    await page.locator('#v-vaults a[href="#new"]').first().click();
    for (let i = 0; i < 7; i++) {
      if (i === 0) {
        await expect(page.locator('#new-low [data-do=next]')).toHaveCount(0);
        await page.locator('.goal-card[data-offset="0"]').click();
        await expect(page.locator('#d-target')).toBeVisible();
        continue;
      }
      await page.waitForTimeout(150);
      const [above, below] = await page.evaluate(() => {
        const mid = document.querySelector<HTMLElement>('#new-mid')!, b = mid.getBoundingClientRect(), y = b.top + b.height / 2, r = parseFloat(mid.style.getPropertyValue('--r')) * 1.15;
        return [y - r - document.querySelector('#bar')!.getBoundingClientRect().bottom, document.querySelector('#new-low h1')!.getBoundingClientRect().top - y - r];
      });
      expect(above, `step ${i + 1} at ${width} by ${height}, under the bar`).toBeGreaterThan(0);
      expect(below, `step ${i + 1} at ${width} by ${height}, over the words`).toBeGreaterThan(0);
      if (i < 6) await page.locator('#v-new [data-do=next]').click();
    }
  }
});

test('people always know where they are and how to go back', async ({ page, isMobile }) => {
  await go(page, 'ideas');
  const nav = page.locator(isMobile || (page.viewportSize()?.width ?? 0) <= 600 ? '#tabs [data-tab=vaults]' : '#nav-vaults');
  await expect(nav).toHaveAttribute('aria-current', 'true');
  // It was once white on white.
  expect(await nav.evaluate(e => getComputedStyle(e).color)).toBe(await page.evaluate(() => getComputedStyle(document.body).color));
  await page.locator('#back').click();
  await expect(page).toHaveURL(/#vaults$/);
  await expect(page.locator('#back')).toBeHidden();
  await expect(nav).toHaveAttribute('aria-current', 'page');
});

test('a second choice doesn’t look switched off', async ({ page }) => {
  await go(page, 'vault-0');
  const button = page.locator('#vault-side .pill.soft').first();
  expect(await button.evaluate(e => getComputedStyle(e).color)).toBe(await page.evaluate(() => getComputedStyle(document.body).color));
});
