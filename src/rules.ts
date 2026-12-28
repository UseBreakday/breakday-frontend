import type { Rule, Vault } from './types';

export const PERCENTS = [10, 25, 50] as const;
/** A strict vault has no way out, so the contract keeps it to a year. */
export const STRICT_DAYS = 365;
export const MIN_GIFT = 10_000_000n;
export const RULES: Record<Rule, { name: string; short: string; long: (percent?: number) => string }> = {
  wait: { name: 'Two-day wait', short: 'Wait 48 hours, then withdraw all', long: () => 'If you need it sooner, you ask, wait two days, and then take everything out.' },
  emergency: { name: 'Emergency access', short: 'Withdraw a portion once', long: p => `One time, you can take up to ${p ?? 25}% straight away. For the rest, you ask and wait two days.` },
  flexible: { name: 'Flexible', short: 'Take out any amount, any time', long: () => 'You can take out any amount, any time. The date is only a goal.' },
  strict: { name: 'Strict lock', short: 'Nothing comes out before the day', long: () => 'Nothing comes out before the day, for any reason. Nobody can help you open it, including us.' },
};
export const canAsk = (v: Pick<Vault, 'rule'>): boolean => v.rule === 'wait' || v.rule === 'emergency';
/** The most that can come out before the date without a wait. The contract has the last word. */
export function takeable(v: Pick<Vault, 'rule' | 'percent' | 'shareUsed' | 'saved' | 'closed'>): bigint {
  if (v.closed) return 0n;
  return v.rule === 'flexible' ? v.saved : v.rule === 'emergency' && !v.shareUsed ? v.saved * BigInt(v.percent) / 100n : 0n;
}
