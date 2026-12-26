import { expect, test } from 'vitest';
import { iso } from '../src/dates';
import { advise, again, badges, catchUp, dayStreak, IDEAS, nextTurn, records, turns, type Plan } from '../src/habits';
import { units, usd } from '../src/money';
import { before, occurrence } from '../src/schedule';
import type { Moment } from '../src/stats';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime(), now = at(2026, 12, 26);
const put = (when: number, dollars: number, vaultId = 0): Moment => ({ vaultId, type: 'deposited', amount: units(dollars), at: when, txHash: '' });
const plan = (more: Partial<Plan> = {}): Plan => ({ vaultId: 0, amount: units(10), step: 0n, every: 'week', gap: 1, starts: '2026-12-05', paused: false, ...more });

test('a plan knows what was done, missed and is still waiting', () => {
  const all = [put(at(2026, 12, 7), 10), put(at(2026, 12, 14), 10, 9)];
  expect(turns(plan(), all, now).map(t => t.state)).toEqual(['done', 'missed', 'missed', 'waiting']);
  expect(iso(nextTurn(plan(), all, now).at)).toBe('2026-12-26');
  expect(iso(nextTurn(plan(), [...all, put(now, 1)], now).at)).toBe('2027-01-02');
  expect(iso(nextTurn(plan({ starts: '2027-02-01' }), [], now).at)).toBe('2027-02-01');
  expect(nextTurn(plan({ step: units(1) }), [], now).amount).toBe(units(13));
});
test('catching up is spread out, and never when nothing is owed', () => {
  expect(catchUp(plan(), [put(at(2026, 12, 7), 10)], now)).toEqual({ behind: units(20), times: 4, extra: units(5) });
  expect(catchUp(plan(), [put(at(2026, 12, 7), 30)], now)).toBeNull();
  expect(catchUp(plan({ starts: '2026-12-26' }), [], now)).toBeNull();
});
test('the coach’s amounts always reach the goal by the day', () => {
  for (const [target, days] of [[900, 100], [1000, 7], [33.33, 1], [5000, 700]] as const) {
    const a = advise({ income: null, costs: null, target: units(target), have: 0n, by: new Date(2026, 11, 26 + days) }, new Date(now));
    expect(a.daily * BigInt(days) >= a.left).toBe(true);
    expect(a.weekly * BigInt(Math.max(1, Math.floor(days / 7))) >= a.left).toBe(true);
    expect(a.daily % 100_000n).toBe(0n);
  }
});
test('the coach says plainly whether it fits', () => {
  const ask = (income: number, costs: number, target = 600, have = 0) => advise({ income: units(income), costs: units(costs), target: units(target), have: units(have), by: new Date(2027, 5, 26) }, new Date(now));
  expect([ask(3000, 500), ask(1000, 600), ask(500, 350), ask(500, 450), ask(500, 600), ask(500, 100, 600, 600)].map(a => a.verdict)).toEqual(['easy', 'fits', 'tight', 'too-much', 'too-much', 'done']);
  const tight = ask(500, 450);
  expect(tight.others.map(o => o.monthly)).toEqual([units(15), units(25)]);
  expect(ask(500, 600).others).toEqual([]);
});
test('streaks, records and badges', () => {
  const week = [20, 21, 22, 23, 24, 25, 26].map(d => put(at(2026, 12, d), 20));
  expect(dayStreak(week, now)).toBe(7);
  expect(dayStreak(week.slice(0, 6), now)).toBe(6);
  expect(dayStreak(week.slice(0, 5), now)).toBe(0);
  const r = records([...week, put(at(2026, 11, 30), 500), put(at(2026, 12, 7), 1), put(at(2026, 12, 14), 1)]);
  expect([r.days, r.weeks, r.biggest!.amount, usd(r.month!.amount)]).toEqual([7, 4, units(500), '$500']);
  const got = badges(week, [], []).filter(b => b.got).map(b => b.id);
  expect(got).toEqual(['first-deposit', 'saved-100', 'days-7']);
});
test('every idea reaches its goal on its own plan', () => {
  for (const i of IDEAS.filter(x => x.days)) {
    const p = { every: i.every, gap: i.id === 'hundred' ? 3 : 1, starts: '2026-12-26' }, end = new Date(2026, 11, 26 + i.days), n = before(p, iso(end));
    const total = Array.from({ length: n }, (_, k) => i.amount + (i.step ?? 0) * k).reduce((a, b) => a + b, 0);
    expect(occurrence(p, n - 1) < iso(end), i.id).toBe(true);
    expect(total, i.id).toBeGreaterThanOrEqual(i.target);
    expect(new TextEncoder().encode(i.vault).length).toBeLessThanOrEqual(20);
  }
});
test('the next vault keeps the same rhythm', () => {
  const v = (from: number, to: number) => ({ createdAt: from, openAt: to });
  expect(iso(again(v(at(2025, 12, 1), at(2026, 12, 15)), new Date(now)))).toBe('2027-12-15');
  expect(iso(again(v(at(2025, 1, 1), at(2025, 12, 28)), new Date(now)))).toBe('2027-12-28');
  expect(iso(again(v(at(2026, 11, 26), at(2026, 12, 26)), new Date(2027, 0, 31)))).toBe('2027-02-28');
  expect(iso(again(v(at(2026, 9, 26), at(2026, 12, 25)), new Date(now)))).toBe('2027-03-26');
});
