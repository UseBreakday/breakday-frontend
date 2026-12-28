import { expect, test } from '@playwright/test';
import { nativeToScVal, Networks, TransactionBuilder, xdr } from '@stellar/stellar-sdk';
import { ledger } from '../ledger';

const account = 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN';
test('saved wallet without cache keeps vaults through a wallet read failure and retries without Horizon', async ({page}) => {
  let unavailable = true, horizonCalls = 0;
  await page.addInitScript(address => {
    localStorage.setItem('breakday-settings', JSON.stringify({toured:true}));
    localStorage.setItem('breakday-wallet', JSON.stringify({name:'albedo',address}));
  }, account);
  await page.route('**/api/v1/**', r => r.fulfill({status:503,json:{}}));
  await page.route('https://horizon-testnet.stellar.org/**', r => {
    horizonCalls++;
    return r.fulfill({status:500});
  });
  await page.route('https://soroban-testnet.stellar.org/**', async r => {
    const {id, method, params} = r.request().postDataJSON();
    const ok = (result:unknown) => r.fulfill({json:{id,jsonrpc:'2.0',result}});
    if (method === 'getLedgerEntries') {
      if (unavailable) return r.fulfill({status:500});
      const snapshot = ledger(params.keys.map((k:string)=>xdr.LedgerKey.fromXdr(k,'base64')));
      return ok({latestLedger:42, entries:snapshot.entries.map(({key,val})=>({
        key:key.toXdr('base64'),xdr:val.toXdr('base64'),lastModifiedLedgerSeq:40,
      }))});
    }
    if (method !== 'simulateTransaction') return r.abort();
    const tx = TransactionBuilder.fromXDR(params.transaction, Networks.TESTNET);
    const op = tx.operations[0]!;
    if (op.type !== 'invokeHostFunction' || op.func.type !== 'hostFunctionTypeInvokeContract') return r.abort();
    const name = op.func.value.functionName.toString();
    const vault = {id:0, kind:0, name:'Rent', target:9000000000n, balance:250000000n,
      created_at:Math.floor(Date.now()/1000)-500,open_at:Math.floor(Date.now()/1000)+86400,closed:false};
    const value = name === 'count' ? 1 : name === 'list' ? [{...vault,plan:{...vault,rule:['Wait']}}] : 0;
    return ok({latestLedger:42, minResourceFee:'100', results:[{xdr:nativeToScVal(value).toXdr('base64')}]});
  });
  await page.goto('/#vaults');
  await expect(page.locator('#v-vaults .purse b')).toHaveText('Unavailable');
  await expect(page.locator('#v-vaults')).toContainText('Rent');
  await expect(page.locator('#stale')).toBeEmpty();
  await expect(page.locator('#v-vaults [data-act=fx-withdraw]')).toBeEnabled();
  await page.locator('#nav-wallet').click();
  await expect(page.locator('#sheet')).toContainText('Balance unavailable');
  await expect(page.locator('#sheet [data-x=send]')).toHaveCount(0);
  await page.locator('#sheet [data-x=ok]').click();
  unavailable = false;
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await expect(page.locator('#v-vaults .purse b')).toContainText('$7');
  expect(horizonCalls).toBe(0);
});

test('Horizon receipt outage leaves proof controls usable',async({page})=>{
  await page.route('https://horizon-testnet.stellar.org/**',r=>r.fulfill({status:500}));
  await page.route('https://soroban-testnet.stellar.org/**',r=>r.abort());
  await page.goto('/proof.html');
  await page.locator('#verify').click();
  await expect(page.locator('ol li output').first()).toContainText('Receipt unavailable');
  await expect(page.locator('#verify')).toBeEnabled();
});
