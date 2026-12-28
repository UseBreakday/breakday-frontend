import { dollars, units, usd } from './money';
import { prefs, type Currency } from './prefs';

/** Exchange rates only change what is shown. Savings are always USDC. */
export interface Rates { perUsd: Partial<Record<Currency, number>>; sourceAt: number }
const DAY = 86_400, OLD = 3 * DAY, TOO_OLD = 14 * DAY;
let rates: Rates | null = null;
export const setRates = (r: Rates | null): void => { rates = r; };
const age = (now: number) => (rates ? now / 1000 - rates.sourceAt : Infinity);
export const rateFor = (c: Currency = prefs.currency, now = Date.now()): number | null => (c === 'USD' ? 1 : age(now) < TOO_OLD ? rates?.perUsd[c] ?? null : null);

/** "₦37,500", or nothing when the person uses dollars or there is no recent rate. */
export function local(amount: bigint, now = Date.now()): string {
  const rate = rateFor(prefs.currency, now);
  if (prefs.currency === 'USD' || !rate) return '';
  const value = dollars(amount) * rate;
  return new Intl.NumberFormat('en', { style: 'currency', currency: prefs.currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: value < 100 ? 2 : 0 }).format(value);
}
/** Turns an amount in the person's currency into dollars, to the cent. */
export const toUsd = (value: number, rate: number): bigint => units(Math.round(value / rate * 100) / 100);
export const rateNote = (now = Date.now()): string => {
  const rate = rateFor(prefs.currency, now);
  if (prefs.currency === 'USD') return '';
  if (!rate) return `We can’t get today’s ${prefs.currency} rate, so amounts are in dollars.`;
  const when = new Date(rates!.sourceAt * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${age(now) > OLD ? 'These rates are a few days old. ' : ''}You save in USDC. ${prefs.currency} amounts are estimates from ${when}, and the rate can change.`;
};
export const HIDDEN = '••••';
/** An amount on screen, unless the person has hidden them. */
export const shown = (amount: bigint): string => (prefs.hideBalance ? HIDDEN : usd(amount));
export const about = (amount: bigint): string => { const l = prefs.hideBalance ? '' : local(amount); return l && `about ${l}`; };

/** Display only. Never use the converted estimate to construct a payment. */
export function balance(amount: bigint): string {
  if (prefs.hideBalance) return HIDDEN;
  const estimate = local(amount);
  if (!estimate) return usd(amount);
  return prefs.currency === 'CAD' ? 'CA' + estimate : estimate;
}
export const referenceAmount = (amount: bigint): string =>
  prefs.hideBalance || !local(amount) ? '' : usd(amount);
