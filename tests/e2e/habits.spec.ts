import { expect, test, type Page } from '@playwright/test';

let problems: string[] = [];
const start = (page: Page, prefs: object = {}) => page.addInitScript(p => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('breakday-settings', JSON.stringify(p)); } }, { toured: true, ...prefs });
const noSideScroll = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', e => problems.push(e.message));
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.route('**/api/v1/features', r => r.fulfill({ json: { emails: true } }));
  await page.route('**/api/v1/rates', r => r.fulfill({ json: { perUsd: { USD: 1, NGN: 1500 }, sourceAt: Math.floor(Date.now() / 1000) - 3600 } }));
});
test.afterEach(() => expect(problems).toEqual([]));

test('a saving plan is set, followed, paused and stopped', async ({ page }) => {
  // A deposit can earn a streak badge when the week changes.
  const badge = page.locator('#sheet').getByRole('button', { name: 'Lovely', exact: true });
  await page.addLocatorHandler(badge, async () => { await badge.click(); });
  await start(page);
  await page.goto('/#vault-2');
  const side = page.locator('#vault-side'), sheet = page.locator('#sheet');
  await side.getByRole('button', { name: 'Set a plan' }).click();
  await sheet.getByLabel('How much each time, in dollars?').fill('500');
  await sheet.getByLabel('How often?').selectOption('days');
  await sheet.getByLabel('How many days between?').fill('1');
  await sheet.getByRole('button', { name: 'Save the plan' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Pick between 2 and 90 days.');
  await sheet.getByLabel('How many days between?').fill('10');
  await sheet.getByRole('button', { name: 'Save the plan' }).click();
  await expect(side).toContainText('$500 every 10 days');
  await expect(side).toContainText('less than the next $500');
  await expect(side.getByRole('button', { name: 'Add $500 now' })).toBeDisabled();
  await side.getByRole('button', { name: 'Change' }).click();
  await sheet.getByLabel('How much each time, in dollars?').fill('12');
  await sheet.getByRole('button', { name: 'Save the plan' }).click();
  await expect(side).toContainText('Today: $12');
  await side.getByRole('button', { name: 'Add $12 now' }).click();
  await sheet.getByRole('button', { name: 'Add it' }).click();
  await expect(side).toContainText('Next on');
  await side.getByRole('button', { name: 'Pause' }).click();
  await expect(side).toContainText('We won’t remind you');
  await side.getByRole('button', { name: 'Stop' }).click();
  await sheet.getByRole('button', { name: 'Stop the plan' }).click();
  await expect(side.getByRole('button', { name: 'Set a plan' })).toBeVisible();
});

test('money not spent goes into a vault and is counted', async ({ page }) => {
  await start(page);
  // The sample's skips are days old and the total is per month, so stay late enough in one that they all fall in it.
  const now = new Date();
  await page.clock.setFixedTime(new Date(now.getFullYear(), now.getMonth(), 28, 12));
  await page.goto('/#vaults');
  const v = page.locator('#v-vaults'), sheet = page.locator('#sheet');
  await v.getByText('Explore',{exact:true}).click();
  await page.locator('#v-explore [data-act=skip]').click();
  await sheet.getByLabel('What did you skip?').selectOption({ label: 'Transport' });
  await sheet.getByLabel('How much, in dollars?').fill('8.50');
  await sheet.getByRole('button', { name: 'Add it' }).click();
  await page.goto('/#explore');
  await expect(page.locator('#v-explore .unspent')).toContainText('$138.50');
  await page.goto('/#vaults');
  await expect(v.locator('h1')).toHaveText('$1,518.50');
  await page.goto('/#insights');
  await expect(page.locator('#v-insights')).toContainText('Transport$8.50');
  await expect(page.locator('#v-insights .wall')).toContainText('Walked away');
  await noSideScroll(page);
});

test('the coach works it out and hands it over', async ({ page }) => {
  await start(page, { currency: 'NGN' });
  await page.goto('/#coach');
  const v = page.locator('#v-coach'), day = new Date();
  day.setDate(day.getDate() + 70);
  await v.getByLabel('How much do you need?').fill('700');
  await v.getByLabel('By when?').fill(`${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`);
  await expect(v.locator('.answer > b')).toHaveText('$70');
  await expect(v.locator('.answer')).toContainText('about ₦105,000');
  await v.getByLabel('Money in each month').fill('500');
  await v.getByLabel('Money out each month').fill('300');
  await expect(v).toContainText('That’s more than you have left each month.');
  await v.getByRole('button', { name: /\$100 a month/ }).click();
  await expect(v).toContainText('left each month');
  await noSideScroll(page);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('500');
  await v.getByLabel('How much do you need?').fill('nothing');
  await expect(v).toContainText('Almost there');
  await v.getByLabel('How much do you need?').fill('700');
  await v.getByRole('button', { name: 'Plan this vault' }).click();
  await page.locator('.goal-card[data-offset="0"]').click();
  await expect(page.getByLabel('Give it a name')).toBeVisible();
  await page.getByLabel('Give it a name').fill('Shoes');
  await page.locator('[data-do=next]').click();
  await expect(page.locator('#new-mid')).toContainText('$700');
});

test('an idea becomes a vault with its plan, and earns a badge once', async ({ page }) => {
  // A long journey with a press and hold. It draws every frame in software, which is slow on a busy machine.
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await page.goto('/#vaults');
  await page.getByRole('link', { name: 'Explore' }).click();
  await page.locator('#v-explore a[href="#ideas"]').click();
  await expect(page.locator('.ideas article')).toHaveCount(12);
  await noSideScroll(page);
  await page.locator('article', { hasText: '30-day challenge' }).getByRole('button', { name: 'Start this' }).click();
  await page.locator('.goal-card[data-offset="0"]').click();
  for (let i = 0; i < 6; i++) await page.locator('[data-do=next]').click();
  await expect(page.locator('.check')).toContainText('$1 every day, growing by $1');
  const hold = page.locator('#shut-it');
  await hold.scrollIntoViewIfNeeded();
  await hold.dispatchEvent('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0 });
  await expect(page.locator('#vault-side h1')).toHaveText('30 days');
  await expect(page.locator('#vault-side')).toContainText('$1 every day, growing by $1');
  await expect(page.locator('#vault-side')).toContainText('$2');
});

test('a plan from an idea survives leaving the page', async ({ page }) => {
  await start(page);
  await page.goto('/#ideas');
  await page.locator('article', { hasText: '52-week challenge' }).getByRole('button', { name: 'Start this' }).click();
  await page.locator('.goal-card[data-offset="0"]').click();
  await page.locator('[data-do=next]').click();
  await page.goto('/#home');
  await page.reload();
  await page.locator('#nav-go').click();
  for (let i = 0; i < 4; i++) await page.locator('[data-do=next]').click();
  await expect(page.locator('.check')).toContainText('$1 every week, growing by $1');
  await expect(page.locator('.check')).toContainText('$1,378');
});

test('after a vault opens, the next one is offered with the same settings and nothing moves by itself', async ({ page }) => {
  await start(page);
  await page.goto('/#vault-1');
  const hold = page.locator('#open-it');
  await hold.scrollIntoViewIfNeeded();
  await hold.dispatchEvent('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0 });
  await expect(page.locator('#vault-low')).toContainText('$700 is yours.');
  const sheet = page.locator('#sheet');
  await expect(sheet).toContainText('Made it', { timeout: 6000 });
  await sheet.getByRole('button', { name: 'Lovely' }).click();
  await page.getByRole('button', { name: 'Start the next one' }).click();
  await expect(page.locator('#new-mid')).toContainText('New laptop');
  await page.locator('.goal-card[data-offset="0"]').click();
  await expect(page.locator('#new-mid')).toContainText('$700');
  await page.goto('/#vaults');
  await expect(page.locator('.v:not(.add)')).toHaveCount(4);
});
