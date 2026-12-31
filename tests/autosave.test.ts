import { Account, Address, Keypair, nativeToScVal, Operation, StrKey, TransactionBuilder, xdr } from '@stellar/stellar-sdk';
import { expect, test, vi } from 'vitest';
import { autoProblem, DAY_SECONDS } from '../src/autosave';
import type { Vault } from '../src/types';

const now = Date.parse('2027-01-01T00:00:00Z'), v = { openAt: now + 40 * DAY_SECONDS * 1000 } as Vault, usd = (n: number) => BigInt(n) * 10_000_000n;

test('takes a schedule that ends before the vault opens', () => {
  expect(autoProblem(v, usd(1), DAY_SECONDS, 30, now)).toBeNull();
  expect(autoProblem(v, usd(5), 7 * DAY_SECONDS, 6, now)).toBeNull();
});
test('explains what is wrong with one that the contract or the vault would refuse', () => {
  expect(autoProblem(v, 9_999_999n, DAY_SECONDS, 30, now)).toContain('$1');
  expect(autoProblem(v, usd(1), DAY_SECONDS, 0, now)).toContain('How many');
  expect(autoProblem(v, usd(1), 7 * DAY_SECONDS, 30, now)).toContain('Up to 25');
  expect(autoProblem(v, usd(1), DAY_SECONDS, 60, now)).toContain('opens');
});

test('a passkey is shown what starting auto-save approves, and nothing else gets through', async () => {
  const autoId = StrKey.encodeContract(Buffer.alloc(32, 7));
  vi.stubEnv('VITE_AUTO_CONTRACT_ID', autoId);
  vi.resetModules();
  const { understand } = await import('../src/request');
  const { config } = await import('../src/config');
  const me = Keypair.random().publicKey();
  const fn = (contract: string, name: string, args: xdr.ScVal[]) => new xdr.InvokeContractArgs({ contractAddress: new Address(contract).toScAddress(), functionName: name, args });
  const n = (v: number | bigint, type: 'u32' | 'u64' | 'i128') => nativeToScVal(v, { type }), who = (a: string) => new Address(a).toScVal();
  const envelope = (spender: string, approved: bigint) => {
    const call = fn(autoId, 'start', [who(me), n(0, 'u32'), n(usd(1), 'i128'), n(86_400n, 'u64'), n(30, 'u32'), n(3_000_000, 'u32')]);
    const invoke = (c: xdr.InvokeContractArgs, subInvocations: xdr.SorobanAuthorizedInvocation[] = []) => new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(c), subInvocations });
    const auth = new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: invoke(call, [invoke(fn(config.usdcId, 'approve', [who(me), who(spender), n(approved, 'i128'), n(3_000_000, 'u32')]))]) });
    return new TransactionBuilder(new Account(me, '1'), { fee: '1000', networkPassphrase: config.passphrase })
      .addOperation(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(call), auth: [auth] })).setTimeout(120).build().toXDR();
  };
  const shown = understand(envelope(autoId, usd(30)), me);
  expect(shown.title).toBe('Start auto-save');
  expect(Object.fromEntries(shown.facts)).toMatchObject({ 'Each time': '$1', Times: '30', 'Approved for auto-save, in all': '$30' });
  expect(() => understand(envelope(config.vaultsId, usd(30)), me)).toThrow();
  expect(() => understand(envelope(autoId, usd(29)), me)).toThrow();
  vi.unstubAllEnvs();
});
