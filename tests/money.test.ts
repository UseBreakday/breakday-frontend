import { expect, test } from 'vitest';
import { dollars, parseUsd, perWeek, units, usd } from '../src/money';

test('shows dollars, and cents only when there are some', () => {
  expect(usd(0n)).toBe('$0');
  expect(usd(units(1234))).toBe('$1,234');
  expect(usd(units(1234567.5))).toBe('$1,234,567.50');
  expect(usd(units(0.05))).toBe('$0.05');
});
test('never shows more than there is', () => {
  expect(usd(19_999_999n)).toBe('$1.99');
  expect(usd(99_999n)).toBe('$0');
});
test('handles amounts too big for ordinary numbers', () => {
  expect(usd(90_071_992_547_409_930_000_000n)).toBe('$9,007,199,254,740,993');
});
test('reads clear amounts exactly', () => {
  expect(parseUsd('12.5')).toBe(125_000_000n);
  expect(parseUsd(' $1,250.05 ')).toBe(12_500_500_000n);
  expect(parseUsd('0.29')).toBe(2_900_000n);
});
test.each(['', '0', '0.00', '-5', '1e3', '1.234', '12,50', '1,00', 'ten', '5 5', 'NaN', '1.2.3', '9999999999'])('refuses %j', text => {
  expect(parseUsd(text)).toBeNull();
});
test('the weekly amount always gets there', () => {
  for (const [need, days] of [[360, 249], [100, 3], [899, 364], [1, 30], [2000, 7]] as const) {
    const weeks = Math.max(1, Math.floor(days / 7));
    expect(dollars(perWeek(units(need), days)) * weeks).toBeGreaterThanOrEqual(need);
  }
  expect(perWeek(0n, 10)).toBe(0n);
});
