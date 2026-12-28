import { test, expect } from '@playwright/test';

test('Founding 100 enrolment, referral, feedback, milestone and seven-day plan', async ({page}, info) => {
  const address = 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN';
  const referral = 'a'.repeat(32), code = 'b'.repeat(32);
  let enrolled = false, feedback: unknown, signup: unknown;
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.route('**/api/v1/**', r => {
    const request = r.request(), path = new URL(request.url()).pathname.slice(7);
    if (path === '/me') return r.fulfill({json: {address}});
    if (path === '/vaults') return r.fulfill({json:{vaults:[]}});
    if (path === '/founding') return r.fulfill({json:{active:27, enrolled:34, repeat:2, topped:6, asked:2, cancelled:1, finished:1, invited:0, referred:3, responses:4, rating:null, synced: Math.floor(Date.now()/1000), gap:false}});
    if (path === '/me/founding') {
      if (request.method() === 'POST') { signup = request.postDataJSON(); enrolled = true; }
      return r.fulfill({json:{address, member: enrolled ? {code, vaults:1, referrals:2, finished:false, answered:false} : null}});
    }
    if (path === '/me/founding/feedback') { feedback=request.postDataJSON(); return r.fulfill({status:204}); }
    return r.fulfill({status:404});
  });
  await page.goto('/#founding-' + referral);
  await expect(page.locator('#fd-total')).toHaveText('27');
  await expect(page).toHaveURL(/#founding$/);
  await expect(page.locator('#fd-share')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('landing.png')});
  await page.evaluate(address => {
    (window as unknown as {useStore(s:unknown):void}).useStore({address, sample:false, wallet:500000000n, state:'ready', vaults:[], gifts:[]});
  }, address);
  await page.locator('#fd-join').click();
  await expect(page.locator('#fd-referred')).toContainText('2 referred');
  expect(signup).toEqual({address, referral});
  await expect(page.getByLabel('Your referral link')).toHaveValue(new RegExp('#founding-'+code));
  await page.locator('#fd-form select').selectOption('4');
  await page.locator('#fd-form textarea').fill('More reminders');
  await page.getByRole('button',{name:'Send feedback'}).click();
  await expect(page.locator('#fd-sent')).toContainText('Feedback saved');
  expect(feedback).toEqual({address, rating:4, comment:'More reminders'});
  await page.evaluate(() => Object.defineProperty(navigator,'canShare',{value:()=>false}));
  const download = page.waitForEvent('download');
  await page.locator('#fd-share').click();
  expect((await download).suggestedFilename()).toBe('breakday-milestone.png');
  await page.locator('#fd-start').click();
  await expect(page).toHaveURL(/#new$/);
  await page.locator('.goal-card[data-offset="0"]').click();
  await page.locator('#new-low [data-do=next]').click();
  expect(await page.locator('#d-open').inputValue()).toBe(await page.evaluate(() => {
    const d = new Date(); d.setDate(d.getDate()+7); return d.toLocaleDateString('sv-SE');
  }));
});

test('home opens the campaign and an outage never displays invented totals', async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.route('**/api/v1/**', r => r.fulfill({status:503}));
  await page.goto('/');
  await page.locator('.hero a[href="#founding"]').click();
  await expect(page.locator('#fd-sync')).toContainText('Live totals unavailable');
  await expect(page.locator('#fd-total')).toHaveText('—');
  await page.locator('#fd-join').click();
  await expect(page.locator('#sheet')).toBeVisible();
});
