import { expect, test } from 'vitest';
import { clean, fresh } from '../src/prefs';
import { csv, pdf } from '../src/export';
import { monthStart } from '../src/dates';
import { units } from '../src/money';
import { between, buckets, consistency, finish, growth, pace, pick, sum, weekStreak, type Moment } from '../src/stats';
import type { Vault } from '../src/types';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime(), now = at(2026, 12, 26);
const put = (when: number, dollars: number, vaultId = 0): Moment => ({ vaultId, type: 'deposited', amount: units(dollars), at: when, txHash: 'ab' });
const vault = (more: Partial<Vault>): Vault => ({ id: 0, kind: 'rent', name: 'Rent', target: units(100), saved: 0n, createdAt: at(2026, 9, 17), openAt: at(2026, 12, 26), earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null, ...more });

test('weeks in a row, with this week still open', () => {
  expect(weekStreak([], now)).toBe(0);
  expect(weekStreak([put(at(2026, 12, 21), 5), put(at(2026, 12, 20), 5), put(at(2026, 12, 8), 5)], now)).toBe(3);
  expect(weekStreak([put(at(2026, 12, 16), 5), put(at(2026, 12, 8), 5)], now)).toBe(2);
  expect(weekStreak([put(at(2026, 12, 8), 5)], now)).toBe(0);
});
test('a plan is only behind after a whole week of it is missed', () => {
  const half = at(2026, 11, 6), v = vault({ saved: units(43) });
  expect(pace(v, half)).toEqual({ state: 'on-track' });
  expect(pace({ ...v, saved: units(42.99) }, half)).toEqual({ state: 'behind', by: units(0.01) });
  expect(pace({ ...v, saved: units(58) }, half)).toEqual({ state: 'ahead' });
  expect(pace({ ...v, saved: units(100) }, half)).toEqual({ state: 'reached' });
  expect(pace(vault({ createdAt: now - 1000, openAt: at(2027, 3, 1) }), now)).toEqual({ state: 'on-track' });
  expect(pace(v, at(2027, 1, 5))).toEqual({ state: 'behind', by: units(57) });
});
test('the finish date uses the real speed, and waits for a week of it', () => {
  expect(finish(vault({ saved: units(50) }), at(2026, 11, 6))!.getTime()).toBe(at(2026, 12, 26, 0));
  expect(finish(vault({ saved: units(50) }), at(2026, 9, 20))).toBeNull();
  expect(finish(vault({ saved: 1n }), now)).toBeNull();
});
test('buckets cover every deposit exactly once, over a year end too', () => {
  const all = [put(at(2025, 12, 31, 23), 1), put(at(2026, 1, 1, 0), 2), put(at(2026, 2, 28), 4), put(at(2026, 12, 26, 1), 8)];
  for (const from of [at(2025, 12, 1, 0), at(2026, 1, 1, 0), at(2026, 12, 1, 0), at(2026, 9, 1, 0)]) {
    expect(buckets(all, from, now).reduce((a, b) => a + b.amount, 0n)).toBe(sum(between(all, from, now)));
  }
  expect(buckets(all, at(2026, 12, 20, 0), now)).toHaveLength(7);
});
test('growth starts from what was already there', () => {
  const g = growth([put(at(2026, 1, 1), 10), put(at(2026, 12, 20), 5)], monthStart(now).getTime(), now);
  expect(g.map(p => p.total)).toEqual([units(10), units(15), units(15)]);
});
test('consistency ignores weeks before someone started', () => {
  expect(consistency([], now)).toBeNull();
  expect(consistency([put(at(2026, 12, 22), 1)], now)).toBe(100);
  expect(consistency([put(at(2026, 12, 22), 1), put(at(2026, 12, 1), 1)], now)).toBe(50);
});
test('filters and sorting', () => {
  const list = [vault({ id: 1, saved: units(9), openAt: at(2027, 5, 1) }), vault({ id: 2, saved: units(50), openAt: at(2027, 2, 1), earlyAt: at(2026, 12, 27) }), vault({ id: 3, openAt: at(2026, 1, 1), saved: units(3) }), vault({ id: 4, closed: true }), vault({ id: 5, closed: true })];
  const ids = (f: Parameters<typeof pick>[1], s: Parameters<typeof pick>[2] = 'opens') => pick(list, f, s, [5, 1], v => v.openAt < now).map(v => v.id);
  expect(ids('all')).toEqual([3, 2, 1, 4]);
  expect([ids('active'), ids('ready'), ids('early'), ids('completed'), ids('archived')]).toEqual([[2, 1], [3], [2], [4], [5]]);
  expect(ids('all', 'balance')).toEqual([2, 1, 3, 4]);
});
test('a spreadsheet never runs a vault’s name, and amounts are exact', () => {
  const text = csv([{ ...put(now, 5), amount: 12_345_678n }, { ...put(now, 5), amount: 50_000_000n }], () => '=HYPERLINK("x")');
  expect(text).toContain(`"'=HYPERLINK(""x"")"`);
  expect(text).toContain('"1.2345678"');
  expect(text).toContain('"5.00"');
});
test('the PDF is well formed, with odd names and many rows', () => {
  const out = Buffer.from(pdf(Array.from({ length: 100 }, () => put(now, 5)), () => 'Mum’s (fees) \\ 🎄é', 'History', 'x')).toString('latin1');
  expect(out.match(/\/Type\/Page\//g)).toHaveLength(5);
  expect(out.match(/Statement of account/g)).toHaveLength(5);
  expect(out.match(/BREAKDAY/g)).toHaveLength(5);
  expect(out).toContain("Page 5 of 5");
  expect(out).toContain("Mum's \\(fees\\) \\\\ ??e");
  const start = Number(/startxref\n(\d+)/.exec(out)![1]);
  expect(out.slice(start, start + 4)).toBe('xref');
  for (const [i, m] of [...out.matchAll(/^(\d{10}) 00000 n /gm)].entries()) expect(out.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)).toBe(true);
});
test('broken saved settings fall back to sensible ones', () => {
  expect(clean('nonsense')).toEqual(fresh());
  expect(clean({ currency: 'XXX', avatar: -1, monthlyGoal: '1e9', archived: ['a', 2], notify: { quiet: { from: 30, to: 1 }, day: false } })).toMatchObject({ currency: 'USD', avatar: 0, monthlyGoal: '', archived: [2], notify: { quiet: null, day: false, before: true } });
});

test('weekly commitment ignores duplicate deposits and early requests', () => {
  const first = put(at(2026, 12, 1), 1);
  const last = put(at(2026, 12, 22), 1);
  expect(consistency([first, first, last, { ...first, at: at(2026, 12, 9), type: 'early_asked' }], now)).toBe(50);
});

test('weeks missed since the last deposit lower the weekly score, and only this week is let off', () => {
  const ago = (weeks: number) => put(now - weeks * 7 * 86_400_000, 1);
  expect(consistency([ago(1), ago(2), ago(3)], now)).toBe(100);
  expect(consistency([ago(2), ago(3)], now)).toBe(67);
  expect(consistency([ago(8), ago(9), ago(10), ago(11)], now)).toBe(36);
  expect(consistency([ago(30)], now)).toBe(0);
});
