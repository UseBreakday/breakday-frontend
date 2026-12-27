/** Runs the app's own code against the real contract on Testnet: npm run test:live */
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { ChainStore } from '../src/chain';
import { config } from '../src/config';
import { units } from '../src/money';

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

test('a full journey on Testnet', { timeout: 240_000 }, async () => {
  const key = Keypair.random();
  const store = new ChainStore({
    address: key.publicKey(),
    async sign(xdr) { const tx = TransactionBuilder.fromXDR(xdr, config.passphrase); tx.sign(key); return tx.toXDR(); },
  });
  await store.refresh();
  expect(store).toMatchObject({ state: 'needs-account', wallet: 0n, vaults: [] });
  await store.getTestMoney();
  expect(store).toMatchObject({ state: 'ready', wallet: units(50) });

  const openAt = Date.now() + 55_000;
  const id = await store.create({ kind: 'december', name: 'December 🎄', target: units(40), openAt, first: units(10), rule: 'wait', percent: 0 });
  expect(store.vaults).toHaveLength(1);
  expect(store.vaults[0]).toMatchObject({ id, kind: 'december', name: 'December 🎄', saved: units(10), closed: false });
  await store.deposit(id, units(2.5));
  expect(store.vaults[0]!.saved).toBe(units(12.5));
  expect(store.wallet).toBe(units(37.5));
  await expect(store.deposit(id, units(500))).rejects.toThrow(/enough USDC/);
  await store.askEarly(id);
  expect(store.vaults[0]!.earlyAt).not.toBeNull();
  await store.cancelEarly(id);
  expect(store.vaults[0]!.earlyAt).toBeNull();
  if (Date.now() < openAt - 8000) await expect(store.open(id)).rejects.toThrow(/still shut/);

  await pause(Math.max(0, openAt + 8000 - Date.now()));
  expect(await store.open(id)).toBe(units(12.5));
  expect(store.wallet).toBe(units(50));
  expect(store.vaults[0]).toMatchObject({ closed: true, saved: units(12.5) });
});

test('a wallet that changes the request is refused', { timeout: 60_000 }, async () => {
  const a = Keypair.random();
  const store = new ChainStore({ address: a.publicKey(), async sign(xdr) {
    const tx = TransactionBuilder.fromXDR(xdr, config.passphrase);
    const other = TransactionBuilder.cloneFrom(tx as never, { fee: '9999999' }).build();
    other.sign(a);
    return other.toXDR();
  } });
  await store.refresh();
  await expect(store.getTestMoney()).rejects.toThrow(/changed the request/);
});

test('Testnet vault settles simulated NGN, GHS and USD in test USDC', { timeout: 210_000 }, async () => {
  const { converted, readMinor, snapshot } = await import('../src/exchange');
  const key = Keypair.random();
  const store = new ChainStore({
    address: key.publicKey(),
    async sign(xdr) { const tx = TransactionBuilder.fromXDR(xdr, config.passphrase); tx.sign(key); return tx.toXDR(); },
  });
  await store.refresh();
  await store.getTestMoney();
  const id = await store.create({ kind: 'rent', name: 'Currency test', target: units(20), openAt: Date.now()+86400000,
    first: converted(readMinor('5')!,snapshot('USD')), rule:'flexible', percent:0 });
  await store.deposit(id, converted(readMinor('15000')!,snapshot('NGN')));
  expect(store.vaults[0]?.saved).toBe(units(15));
  await store.take(id, converted(readMinor('30')!,snapshot('GHS')));
  expect(store.vaults[0]?.saved).toBe(units(13));
  expect(await store.open(id)).toBe(units(13));
  expect(store.wallet).toBe(units(50));
});
