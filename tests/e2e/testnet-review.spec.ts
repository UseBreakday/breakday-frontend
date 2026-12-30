import { expect, test } from '@playwright/test';

test('live review is opt-in and a network failure never counts as a rejection', async ({page}) => {
  await page.route('https://**/*', r=>r.abort());
  await page.goto('/judge/#live');
  await expect(page.locator('#live-log li')).toHaveCount(0);
  await page.locator('#live-run').click();
  await expect(page.locator('#live-status')).toContainText('Run incomplete',{timeout:30000});
  await expect(page.locator('#live-log')).not.toContainText('Blocked');
  await expect(page.locator('#live-run')).toBeEnabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('practice invites private feedback without sending it', async ({page}) => {
  await page.goto('/judge/');
  await expect(page.locator('#feedback')).toBeHidden();
  for (const action of ['create','ask','cancel']) await page.locator(`[data-action="${action}"]`).click();
  const draft = page.getByRole('link',{name:'Draft feedback email'});
  await expect(draft).toBeVisible();
  await expect(draft).toHaveAttribute('href',/^mailto:hello@usedaybreak\.org\?subject=Breakday/);
});

if(process.env.BREAKDAY_LIVE_RUN === '1') test('optional live Stellar journey with disposable Testnet money', async ({page},info) => {
  test.skip(process.env.BREAKDAY_LIVE_RUN !== '1' || info.project.name !== 'computer','Opt-in only');
  test.setTimeout(420000);
  page.on('pageerror',error=>console.log(error.message));
  page.on('console',m=>{if(m.type()==='error') console.log(m.text().slice(0,250))});
  await page.goto('/judge/#live');
  await page.locator('#live-run').click();
  for(let i=0;i<195;i++){
    const text=await page.locator('#live-status').innerText();
    if(i%4===0)console.log(text);
    if(/incomplete|Complete/.test(text))break;
    await page.waitForTimeout(2000);
  }
  console.log(await page.locator('#live-log').innerText(),await page.locator('#live-log a').evaluateAll(links=>links.map(a=>a.getAttribute('href'))));
  await expect(page.locator('#live-status')).toContainText('Complete ·');
  await expect(page.locator('#live-log a')).toHaveCount(8);
  await expect(page.locator('#live-log li').filter({hasText:'Blocked'})).toHaveCount(4);
});
