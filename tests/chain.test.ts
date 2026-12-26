import { StrKey } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { explain, toVault } from '../src/chain';
import { config } from '../src/config';
import { KIND_ORDER } from '../src/types';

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
  expect(toVault(raw)).toEqual({ id: 2, name: 'Rent', kind: 'rent', target: 9_000_000_000n, saved: 50n, createdAt: 100_000, openAt: 200_000, earlyAt: null, closed: false });
  expect(toVault({ ...raw, balance: 0n, closed: true, early_at: 150n })).toMatchObject({ saved: 70n, earlyAt: 150_000, closed: true });
  expect(toVault({ ...raw, kind: 77 }).kind).toBe('other');
});
test('the saved order of icons never changes', () => {
  expect(KIND_ORDER.slice(0, 5)).toEqual(['rent', 'school', 'december', 'laptop', 'other']);
});
