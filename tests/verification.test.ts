import { describe, expect, it } from 'vitest';
import { applyPractice, available, DAY, freshPractice, opening, UNIT, type Action } from '../src/verification-model';

function run(actions: Action[], rule: Parameters<typeof freshPractice>[0] = 'wait') {
  return actions.reduce((s, a) => applyPractice(s, a).state, freshPractice(rule));
}
describe('local practice', () => {
  it('keeps the full deposit locked before maturity and rejects a non-owner', () => {
    const s = run(['create', 'add']);
    expect(s.saved).toBe(7n * UNIT);
    expect(available(s)).toBe(0n);
    for (const a of ['withdraw', 'other'] as const) {
      const result = applyPractice(s, a);
      expect(result.outcome).toBe('blocked');
      expect(result.state).toBe(s);
    }
  });
  it('restores the original date on cancellation and prevents a second payout', () => {
    const s = run(['create', 'add', 'ask', 'cancel', 'advance']);
    expect(opening(s)).toBe(7 * DAY);
    expect(applyPractice(s, 'withdraw').outcome).toBe('blocked');
    const closed = run(['create', 'add', 'ask', 'cancel', 'mature', 'withdraw']);
    expect(closed.saved).toBe(0n);
    expect(closed.total).toBe(7n * UNIT);
    expect(closed.closed).toBe(true);
    expect(applyPractice(closed, 'withdraw').outcome).toBe('blocked');
  });
  it('allows payout after a full grace period but never delays the original goal', () => {
    const s = run(['create', 'ask']);
    expect(opening(s)).toBe(2 * DAY);
    expect(run(['create', 'ask', 'advance', 'withdraw']).closed).toBe(true);
    expect(applyPractice(run(['create', 'ask', 'advance']), 'add').outcome).toBe('blocked');
    const late = run(['create', 'advance', 'advance', 'advance', 'ask']);
    expect(opening(late)).toBe(7 * DAY);
  });
  it('does not permit strict early access or a second emergency share', () => {
    const strict = run(['create'], 'strict');
    expect(applyPractice(strict, 'ask').outcome).toBe('blocked');
    expect(applyPractice(strict, 'withdraw').outcome).toBe('blocked');
    const emergency = run(['create', 'add', 'share'], 'emergency');
    expect(emergency.saved).toBe(52_500_000n);
    expect(applyPractice(emergency, 'share').outcome).toBe('blocked');
    expect(applyPractice(emergency, 'withdraw').outcome).toBe('blocked');
  });
  it('supports immediate flexible payout', () => {
    const s = run(['create'], 'flexible');
    expect(available(s)).toBe(5n * UNIT);
    expect(applyPractice(s, 'withdraw').state.closed).toBe(true);
  });
});
