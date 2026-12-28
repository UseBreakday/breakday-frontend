import { rateFor } from './currency';
import { UNIT } from './money';
import { takeable } from './rules';
import type { Vault } from './types';

export const methods = {
  NGN: ['Bank transfer'],
  USD: ['Dollar account', 'USDC wallet'],
  GHS: ['Mobile Money', 'Bank transfer'],
} as const;
export type Code = keyof typeof methods;
export type Direction = 'deposit' | 'withdraw';
export const codes = Object.keys(methods) as Code[];
const practice = { USD: 1, NGN: 1500, GHS: 15 };
const scale = 1_000_000n;

// Snapshot the displayed rate once per drawer. All amount arithmetic uses integer units.
export function snapshot(code: Code) {
  const value = rateFor(code);
  const fallback = !value || !Number.isFinite(value) || value < .000001 || value > 1e7;
  const rate = BigInt(Math.round((fallback ? practice[code] : value) * Number(scale)));
  return { code, fallback, rate, label: (Number(rate) / Number(scale)).toLocaleString('en', { maximumFractionDigits: 6 }) };
}
export type Quote = ReturnType<typeof snapshot>;
export function readMinor(text: string): bigint | null {
  const clean = text.trim();
  if (!/^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{1,2})?$/.test(clean)) return null;
  const [whole, fraction = ''] = clean.replaceAll(',', '').split('.');
  const result = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
  return result > 0n ? result : null;
}
export const converted = (minor: bigint, q: Quote) => minor * UNIT * scale / (100n * q.rate);
export const equivalent = (sum: bigint, q: Quote) => (sum * q.rate * 100n + UNIT * scale / 2n) / (UNIT * scale);
export function decimal(n: bigint, places = 2): string {
  const base = 10n ** BigInt(places);
  const fraction = (n % base).toString().padStart(places, '0').replace(/0+$/, '').padEnd(2, '0');
  return (n / base).toLocaleString('en-US') + '.' + fraction;
}
export const usdc = (sum: bigint) => decimal(sum, 7) + ' USDC';

export function access(v: Vault, direction: Direction, wallet: bigint | null, ready: boolean) {
  if (v.closed) return { kind: 'closed', max: 0n } as const;
  if (direction === 'deposit') return { kind: 'deposit', max: wallet === null || ready || v.earlyAt !== null ? 0n : wallet } as const;
  if (ready) return { kind: 'open', max: v.saved } as const;
  return { kind: 'take', max: takeable(v) } as const;
}
