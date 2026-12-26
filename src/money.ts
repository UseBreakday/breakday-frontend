/** USDC amounts are whole numbers of its smallest unit, so they never lose a cent. */
export const UNIT = 10_000_000n;

export const units = (dollars: number): bigint => BigInt(Math.round(dollars * 100)) * (UNIT / 100n);

/** For drawing and sliders only, never for payments. */
export const dollars = (amount: bigint): number => Number(amount / 1000n) / 10_000;

/** $1,234 or $1,234.50. Rounds down, so it never shows more than there is. */
export function usd(amount: bigint): string {
  const sign = amount < 0n ? '-' : '';
  const cents = (amount < 0n ? -amount : amount) / (UNIT / 100n);
  const whole = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const rest = cents % 100n;
  return `${sign}$${whole}${rest ? '.' + rest.toString().padStart(2, '0') : ''}`;
}

/** Reads what someone typed. Returns null unless it is a clear amount above zero. */
export function parseUsd(text: string): bigint | null {
  const clean = text.trim().replace(/^\$/, '').trim();
  if (!/^(\d{1,3}(,\d{3})+|\d{1,9})(\.\d{1,2})?$/.test(clean)) return null;
  const [whole = '0', cents = ''] = clean.replace(/,/g, '').split('.');
  const amount = (BigInt(whole) * 100n + BigInt(cents.padEnd(2, '0'))) * (UNIT / 100n);
  return amount > 0n ? amount : null;
}

/** Whole dollars a week to reach `left` in `days`, rounded up. */
export function perWeek(left: bigint, days: number): bigint {
  if (left <= 0n) return 0n;
  const weeks = BigInt(Math.max(1, Math.floor(days / 7)));
  const each = (left + weeks - 1n) / weeks;
  return ((each + UNIT - 1n) / UNIT) * UNIT;
}
