import { nativeToScVal, type xdr } from '@stellar/stellar-sdk';
import { afterEach, expect, test, vi } from 'vitest';
import { ChainStore } from '../src/chain';
import { ledger } from './ledger';

const address = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const sign = vi.fn(async () => { throw Error('Unexpected signature'); });
const exact = 9007199254740993n;
function setup(read: (...keys: xdr.LedgerKey[]) => unknown) {
  const plan = { kind: 0, name: 'Rent', target: 100n, open_at: 2000000000, rule: ['Wait'] };
  const base = { id: 0, created_at: 1, plan };
  const results = [0, 1, 1, [{ ...base, balance: 42n }], [{ ...base, recipient: address, amount: 3n, state: ['Waiting'] }]];
  const server = {
    getLedgerEntries: async (...keys: xdr.LedgerKey[]) => read(...keys),
    simulateTransaction: async () => ({ latestLedger: 42, result: { retval: nativeToScVal(results.shift()) } }),
  };
  return new ChainStore({address, sign}, server as never, async () => {});
}
afterEach(() => vi.unstubAllGlobals());

test('Horizon 500 cannot hide vaults, gifts or a balance above Number.MAX_SAFE_INTEGER', async () => {
  const fetch = vi.fn(async () => new Response(null, {status:500}));
  vi.stubGlobal('fetch', fetch);
  const store = setup((...keys) => ledger(keys, exact));
  await store.refresh();
  expect(fetch).not.toHaveBeenCalled();
  expect(store).toMatchObject({state:'ready', wallet:exact, vaults:[{saved:42n}], gifts:[{amount:3n}]});
});
test('successful account absence differs from missing trustline and an empty line', async () => {
  const missing = setup(() => ledger([]));
  await missing.refreshBalance();
  expect(missing).toMatchObject({state:'needs-account', wallet:0n});
  const noLine = setup((...keys) => ledger(keys, null));
  await noLine.refreshBalance();
  expect(noLine).toMatchObject({state:'needs-usdc', wallet:0n});
  const empty = setup((...keys) => ledger(keys, 0n));
  await empty.refreshBalance();
  expect(empty).toMatchObject({state:'ready', wallet:0n});
});
test('RPC failure leaves vaults and gifts live, refuses recipient checks and recovers independently', async () => {
  let down = true;
  const store = setup((...keys) => {
    if (down) throw Error('RPC 500');
    return ledger(keys, exact);
  });
  await store.refresh();
  expect(store).toMatchObject({state:'unavailable', wallet:null, vaults:[{saved:42n}], gifts:[{amount:3n}]});
  await expect(store.payee(address)).rejects.toThrow('Nothing was sent');
  await expect(store.canHold(address)).rejects.toThrow('Nothing was sent');
  expect(sign).not.toHaveBeenCalled();
  down = false;
  await store.refreshBalance();
  expect(store.wallet).toBe(exact);
  down = true;
  await store.refreshBalance();
  expect(store.wallet).toBeNull();
});
test('SEP-29 data and full authorization are checked independently of entry order', async () => {
  const store = setup((...keys) => ledger(keys, exact, 1, true));
  expect(await store.payee(address)).toEqual({usdc:true, needsMemo:true});
  const restricted = setup((...keys) => ledger(keys, exact, 2));
  expect(await restricted.canHold(address)).toBe(false);
  expect(await restricted.payee(address)).toEqual({usdc:false, needsMemo:false});
  await expect(setup(() => ({})).payee(address)).rejects.toThrow('Nothing was sent');
});

test('payment cannot reach signing if recipient verification fails or the memo is missing', async () => {
  await expect(setup(() => {throw Error('Offline')}).pay(address, 1n)).rejects.toThrow('Nothing was sent');
  await expect(setup((...keys) => ledger(keys, exact, 1, true)).pay(address, 1n)).rejects.toThrow('requires a memo');
  await expect(setup((...keys) => ledger(keys, exact, 2)).pay(address, 1n)).rejects.toThrow('cannot receive');
  expect(sign).not.toHaveBeenCalled();
});
