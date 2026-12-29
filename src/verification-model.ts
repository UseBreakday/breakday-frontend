import { canAsk, takeable } from './rules';
import type { Rule } from './types';

export const DAY = 86_400;
export const UNIT = 10_000_000n;
export type Practice = {
  now: number; goal: number; requested: number | null; saved: bigint; total: bigint;
  closed: boolean; created: boolean; shareUsed: boolean; rule: Rule; percent: number;
};
export type Action = 'create' | 'add' | 'withdraw' | 'ask' | 'cancel' | 'advance' | 'mature' | 'other' | 'share';
export const freshPractice = (rule: Rule = 'wait'): Practice => ({
  now: 0, goal: 7 * DAY, requested: null, saved: 0n, total: 0n, closed: false,
  created: false, shareUsed: false, rule, percent: 25,
});
export const opening = (s: Practice) => s.requested === null ? s.goal : Math.min(s.goal, s.requested + 2 * DAY);
export const available = (s: Practice): bigint => !s.created || s.closed ? 0n
  : s.now >= opening(s) ? s.saved : takeable(s);

export function applyPractice(s: Practice, action: Action): { state: Practice; message: string; outcome: 'success' | 'blocked' | 'clock' } {
  const blocked = (message: string) => ({ state: s, message, outcome: 'blocked' as const });
  const success = (patch: Partial<Practice>, message: string) => ({ state: { ...s, ...patch }, message, outcome: 'success' as const });
  if (action === 'create') return s.created ? blocked('A vault already exists in this practice session.')
    : success({ created: true, saved: 5n * UNIT, total: 5n * UNIT }, 'Vault created with 5 test USDC.');
  if (!s.created) return blocked('Create a practice vault first.');
  if (action === 'other') return blocked('Blocked: only the owner can withdraw.');
  if (s.closed) return blocked('Blocked: this vault is already closed.');
  if (action === 'add') return s.now >= opening(s) ? blocked('Blocked: the vault is ready to open and no longer accepts deposits.')
    : success({ saved: s.saved + 2n * UNIT, total: s.total + 2n * UNIT }, 'Added 2 test USDC.');
  if (action === 'ask') {
    if (!canAsk(s)) return blocked('Blocked: this vault rule does not allow an early request.');
    if (s.requested !== null) return blocked('An early request is already pending.');
    if (s.now >= s.goal) return blocked('The goal date has arrived. Withdraw instead.');
    return success({ requested: s.now }, 'Early request recorded. The earlier of the goal date and 48 hours now applies.');
  }
  if (action === 'cancel') {
    if (s.requested === null || s.now >= opening(s)) return blocked('There is no cancellable early request.');
    return success({ requested: null }, 'Request cancelled. The original goal date is restored.');
  }
  if (action === 'advance' || action === 'mature') {
    return { state: { ...s, now: action === 'advance' ? s.now + 2 * DAY : Math.max(s.now, s.goal) },
      message: 'Practice clock advanced. No blockchain time changed.', outcome: 'clock' };
  }
  if (action === 'share') {
    const share = takeable(s);
    if (s.rule !== 'emergency' || s.now >= opening(s) || share <= 0n) return blocked('Blocked: no emergency share is available.');
    return success({ shareUsed: true, saved: s.saved - share }, 'One-time emergency share withdrawn.');
  }
  if (available(s) < s.saved) return blocked('Blocked: the full balance is still locked.');
  return success({ closed: true, saved: 0n }, 'Payout complete. Vault closed; zero remaining.');
}
