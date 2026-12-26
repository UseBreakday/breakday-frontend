import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, WebAuth } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { harmless } from '../src/signin';

const server = Keypair.random(), me = Keypair.random().publicKey();
const real = () => WebAuth.buildChallengeTx(server, me, 'breakday.example', 300, Networks.TESTNET, 'api.breakday.example');
const forged = (sequence: string, ...ops: ReturnType<typeof Operation.payment>[]) => {
  const b = new TransactionBuilder(new Account(server.publicKey(), sequence), { fee: '100', networkPassphrase: Networks.TESTNET });
  for (const o of ops) b.addOperation(o);
  return b.setTimeout(300).build().toXDR();
};
const note = Operation.manageData({ name: 'breakday.example auth', value: 'x', source: me }) as never;
const pay = Operation.payment({ destination: server.publicKey(), asset: Asset.native(), amount: '1', source: me });

test('a real sign-in request is fine', () => expect(harmless(real(), me)).toBe(true));
test('anything Stellar could carry out is refused', () => {
  expect(harmless(forged('-1', note), me)).toBe(true);
  expect(harmless(forged('7', note), me)).toBe(false);
  expect(harmless(forged('-1', note, pay), me)).toBe(false);
  expect(harmless(forged('-1', pay), me)).toBe(false);
  expect(harmless(real(), Keypair.random().publicKey())).toBe(false);
  expect(harmless('nonsense', me)).toBe(false);
});
