import { describe, expect, it } from 'vitest';
import { addressIn, goodId, memoBytes, spaced } from '../src/pay';

const A = `G${'A'.repeat(55)}`;
describe('sending', () => {
  it('finds an address on its own, in a link, or copied with spaces', () => {
    expect([A, `  ${A}\n`, `https://usedaybreak.org/#pay-${A}`, spaced(A)].map(addressIn)).toEqual([A, A, A, A]);
    expect(['', 'hello', A.slice(1), `${A}B`, `X${A}`].map(addressIn)).toEqual(['', '', '', '', '']);
  });
  it('refuses a memo ID Stellar couldn’t hold', () => {
    expect(['0', '18446744073709551615'].map(goodId)).toEqual([true, true]);
    expect(['', '-1', '1.5', '18446744073709551616', '999999999999999999999'].map(goodId)).toEqual([false, false, false, false, false]);
  });
  it('counts a memo the way Stellar does', () => { expect(memoBytes('é€')).toBe(5); });
});
