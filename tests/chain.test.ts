import { StrKey } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { explain, toGift, toVault } from '../src/chain';
import { config } from '../src/config';
import { takeable } from '../src/rules';
import { KIND_ORDER, SECOND } from '../src/types';

test('the addresses are real addresses', () => {
  expect(StrKey.isValidContract(config.contractId)).toBe(true);
  expect(StrKey.isValidContract(config.usdcId)).toBe(true);
  expect(StrKey.isValidEd25519PublicKey(config.usdcIssuer)).toBe(true);
});
test('contract errors become plain sentences', () => {
  expect(explain('HostError: Error(Contract, #5)')).toMatch(/still shut/);
  expect(explain('HostError: Error(Contract, #10) balance is not sufficient to spend')).toMatch(/enough USDC/);
  expect(explain('something odd')).toMatch(/Nothing was taken/);
  expect(explain('Error(Contract, #999)')).not.toContain('999');
});
test('reads a vault from the contract', () => {
  const raw = { id: 2, name: 'Rent', kind: 0, target: 9_000_000_000n, balance: 50n, total_saved: 70n, created_at: 100n, open_at: 200n, early_at: undefined, closed: false };
  expect(toVault(raw)).toEqual({ id: 2, name: 'Rent', kind: 'rent', target: 9_000_000_000n, saved: 50n, createdAt: 100_000, openAt: 200_000, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null });
  expect(toVault({ ...raw, balance: 0n, closed: true, early_at: 150n })).toMatchObject({ saved: 70n, earlyAt: 150_000, closed: true });
  expect(toVault({ ...raw, kind: 77 }).kind).toBe('other');
});
test('reads a vault and a gift from the second contract, which counts its own ids', () => {
  const plan = { name: 'Trip', kind: 1, rule: ['Emergency', 25], target: 9n, open_at: 200n };
  expect(toVault({ id: 2, plan, balance: 8n, total_saved: 8n, created_at: 100n, early_at: undefined, share_used: true, accepting: true, giver: 'GA', closed: false }, true)).toMatchObject({ id: SECOND + 2, name: 'Trip', kind: 'school', rule: 'emergency', percent: 25, shareUsed: true, accepting: true, giver: 'GA', openAt: 200_000 });
  expect(toGift({ id: 1, recipient: 'GB', plan: { ...plan, rule: ['Strict'] }, amount: 5n, created_at: 1n, state: ['TakenBack'] })).toMatchObject({ id: 1, rule: 'strict', amount: 5n, state: 'taken-back' });
  // A rule we don't know could have consequences we wouldn't mention, so it is never guessed.
  expect(() => toVault({ id: 0, plan: { ...plan, rule: ['Other'] }, balance: 1n, total_saved: 1n, closed: false }, true)).toThrow();
});
test('what can be taken follows the rule', () => {
  const v = { rule: 'emergency' as const, percent: 25, shareUsed: false, saved: 199n, closed: false };
  expect(takeable(v)).toBe(49n);
  expect(takeable({ ...v, shareUsed: true })).toBe(0n);
  expect(takeable({ ...v, rule: 'flexible' })).toBe(199n);
  for (const rule of ['wait', 'strict'] as const) expect(takeable({ ...v, rule })).toBe(0n);
});
test('the saved order of icons never changes', () => {
  expect(KIND_ORDER.slice(0, 5)).toEqual(['rent', 'school', 'december', 'laptop', 'other']);
});
