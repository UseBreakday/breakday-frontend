import { test, expect } from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('breakday-settings', JSON.stringify({toured:true})));
  await page.route(/^https?:\/\/(?!localhost)/,r=>r.abort());
  await page.route('**/api/v1/**',r=>r.fulfill({json:r.request().url().endsWith('/rates') ? {sourceAt:Math.floor(Date.now()/1000),perUsd:{NGN:1500,GHS:15}} : {emails:false}}));
  await page.goto('/#vaults');
});
test('naira deposit, edit, review and apply only once', async ({page},info) => {
  const dialog=page.locator('#sheet');
  await page.locator('#v-vaults [data-act=add-menu]').click();
  await page.locator('#sheet [data-x=deposit]').click();
  await expect(dialog.locator('#fx-value')).toBeEmpty();
  await dialog.getByText('NGN',{exact:true}).click();
  await dialog.locator('#fx-amount').fill('900000');
  await expect(dialog.locator('[data-x=review]')).toBeDisabled();
  await dialog.locator('#fx-amount').fill('15,000');
  await expect(dialog.locator('#fx-value')).toHaveText('10.00 USDC');
  await page.screenshot({animations:'disabled',path: info.outputPath('deposit.png')});
  await dialog.getByText('Review deposit').click();
  await dialog.getByText('Edit',{exact:true}).click();
  await dialog.getByText('Review deposit').click();
  await dialog.getByText('Confirm deposit').click();
  await expect(dialog).toContainText('Deposit complete');
  await dialog.getByText('Done').click();
  await expect(page.locator('#v-vaults h1')).toHaveText('$1,520');
});
test('withdrawal enforces wait, one-time cedi emergency limit, and full USD opening',async({page},info)=>{
  const dialog=page.locator('#sheet'), open=page.locator('#v-vaults [data-act=fx-withdraw]');
  await open.click();
  await expect(dialog).toContainText('request early opening');
  await expect(dialog.locator('#fx-amount')).toHaveCount(0);
  await dialog.locator('#fx-vault').selectOption('2');
  await dialog.getByText('GHS',{exact:true}).click();
  await expect(dialog.locator('#fx-method')).toHaveValue('Mobile Money');
  await dialog.locator('#fx-amount').fill('826');
  await expect(dialog.locator('[data-x=review]')).toBeDisabled();
  await dialog.getByText('Max',{exact:true}).click();
  await expect(dialog.locator('#fx-value')).toHaveText('52.50 USDC');
  await page.screenshot({animations:'disabled',path:info.outputPath('withdraw.png')});
  await dialog.getByText('Review withdrawal').click();
  await expect(dialog).toContainText('GHS 787.50');
  await dialog.getByText('Confirm withdrawal').click();
  await expect(dialog).toContainText('Withdrawal complete');
  await dialog.getByText('Done').click();
  await expect(page.locator('#v-vaults h1')).toHaveText('$1,457.50');
  await open.click();
  await dialog.locator('#fx-vault').selectOption('2');
  await expect(dialog).toContainText('Emergency share used');
  await dialog.locator('#fx-vault').selectOption('1');
  await expect(dialog.locator('#fx-amount')).toHaveAttribute('readonly','');
  await dialog.getByText('Review withdrawal').click();
  await dialog.getByText('Confirm and close vault').click();
  await expect(dialog).toContainText('700.00 USDC returned');
});
test('first deposit can be entered in cedis',async({page})=>{
  await page.locator('#v-vaults .go a[href="#new"]').click();
  await page.locator('.goal-card[data-offset="0"]').click();
  for(let i=0;i<4;i++) await page.locator('#new-low [data-do=next]').click();
  await page.locator('#first-code').selectOption('GHS');
  await page.locator('#d-first').fill('150');
  await page.locator('#new-low [data-do=next]').click();
  await expect(page.locator('#new-low')).toContainText('$10 ≈ GHS 150.00');
});

test('an expired or changed wallet quote cannot execute',async({page})=>{
  await page.evaluate(() => {
    const vault = {id:4,kind:'rent',name:'Bills',target:200000000n,saved:100000000n,createdAt:Date.now()-86400000,openAt:Date.now()+86400000,earlyAt:null,closed:false,rule:'flexible',percent:0,shareUsed:false,accepting:false,giver:null};
    (window as unknown as {useStore(s:unknown):void}).useStore({sample:false,address:'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN',wallet:100000000n,state:'ready',vaults:[vault],gifts:[],
      refresh:async()=>{vault.saved=10000000n;},take:async()=>{throw Error('unexpected withdrawal');}});
  });
  await page.locator('#v-vaults [data-act=fx-withdraw]').click();
  await page.locator('#fx-amount').fill('5');
  await page.getByText('Review withdrawal',{exact:true}).click();
  await page.getByText('Confirm withdrawal',{exact:true}).click();
  await expect(page.locator('#toast')).toContainText('balance or lock changed');
});

test('currency selection and primary actions follow the site theme', async ({ page }, info) => {
  const dialog = page.locator('#sheet');
  await page.locator('#v-vaults [data-act=add-menu]').click();
  await page.locator('#sheet [data-x=deposit]').click();
  await expect(dialog.locator('#fx-value')).toBeEmpty();
  await dialog.locator('#fx-amount').fill('10');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const ink = colorScheme === 'light' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)';
    const bg = colorScheme === 'light' ? 'rgb(242, 242, 247)' : 'rgb(0, 0, 0)';
    // The chosen currency follows the theme. The main action is Breakday's blue in both.
    const selected = dialog.locator('.fx-codes [aria-pressed=true]');
    await expect(selected).toHaveCSS('background-color', ink);
    await expect(selected).toHaveCSS('color', bg);
    await expect(dialog.locator('.pill.dark')).toHaveCSS('background-color', 'rgb(18, 86, 232)');
    await expect(dialog.locator('.pill.dark')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await dialog.getByText('Review deposit').click();
    await expect(dialog.getByText('Confirm deposit')).toHaveCSS('background-color', 'rgb(18, 86, 232)');
    await page.screenshot({ animations: 'disabled', path: info.outputPath(colorScheme + '.png') });
    await dialog.getByText('Edit', { exact: true }).click();
  }
});
