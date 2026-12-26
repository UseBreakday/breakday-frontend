import { DAY, fromIso, iso, monthStart, plus, today, weekStart } from './dates';
import { UNIT, units } from './money';
import { before, occurrence, type Every } from './schedule';
import { deposits, sum, weekStreak, type Moment } from './stats';
import type { Kind, Vault } from './types';

/* Saving plans: they remind, and the person approves each deposit */
export interface Plan { vaultId: number; amount: bigint; step: bigint; every: Every; gap: number; starts: string; paused: boolean }
export const EVERY: [Every, string][] = [['day', 'Every day'], ['week', 'Every week'], ['2weeks', 'Every two weeks'], ['month', 'Every month, like payday'], ['days', 'Every few days']];
export const everyText = (p: Pick<Plan, 'every' | 'gap'>): string => ({ day: 'every day', week: 'every week', '2weeks': 'every two weeks', month: 'every month', days: `every ${p.gap} days` })[p.every];
const dayOf = (text: string) => fromIso(text)!;
export interface Turn { at: Date; amount: bigint; state: 'done' | 'missed' | 'waiting' }
/** Every time so far, and whether something went in before the next one was due. */
export function turns(p: Plan, moments: Moment[], now = Date.now()): Turn[] {
  const n = before(p, iso(plus(today(new Date(now)), 1))), mine = deposits(moments).filter(m => m.vaultId === p.vaultId);
  return Array.from({ length: n }, (_, i) => {
    const at = dayOf(occurrence(p, i)), end = dayOf(occurrence(p, i + 1));
    return { at, amount: p.amount + p.step * BigInt(i), state: mine.some(m => m.at >= at.getTime() && m.at < end.getTime()) ? 'done' : end.getTime() <= now ? 'missed' : 'waiting' };
  });
}
/** The next one to do: today's if it is still waiting, or the next date. */
export function nextTurn(p: Plan, moments: Moment[], now = Date.now()): Turn {
  const all = turns(p, moments, now), last = all.at(-1);
  return last?.state === 'waiting' ? last : { at: dayOf(occurrence(p, all.length)), amount: p.amount + p.step * BigInt(all.length), state: 'waiting' };
}
/** What is behind, and a small extra each time that closes it over the next few. */
export function catchUp(p: Plan, moments: Moment[], now = Date.now()): { behind: bigint; extra: bigint; times: number } | null {
  const past = turns(p, moments, now).filter(t => t.state !== 'waiting');
  if (!past.length) return null;
  const from = past[0]!.at.getTime(), paid = sum(deposits(moments).filter(m => m.vaultId === p.vaultId && m.at >= from)), due = past.reduce((a, t) => a + t.amount, 0n), behind = due - paid;
  if (behind <= 0n) return null;
  const times = Math.min(12, Math.max(4, past.filter(t => t.state === 'missed').length));
  return { behind, times, extra: up(behind, BigInt(times)) };
}
const CENT = UNIT / 100n;
/** Divides and rounds up to a cent, so the plan always reaches the goal. */
const up = (amount: bigint, by: bigint): bigint => ((amount + by - 1n) / by + CENT - 1n) / CENT * CENT;

/* The coach: plain sums, done on this device and never sent anywhere */
export interface Hopes { income: bigint | null; costs: bigint | null; target: bigint; have: bigint; by: Date }
export interface Advice {
  left: bigint; days: number; daily: bigint; weekly: bigint; monthly: bigint; spare: bigint | null;
  verdict: 'done' | 'easy' | 'fits' | 'tight' | 'too-much' | 'unknown'; others: { share: number; monthly: bigint; by: Date }[];
}
export function advise(h: Hopes, now = new Date()): Advice {
  const left = h.target > h.have ? h.target - h.have : 0n, days = Math.max(1, Math.round((today(h.by).getTime() - today(now).getTime()) / DAY));
  const months = Math.max(1, Math.floor(days / 30.44)), weeks = Math.max(1, Math.floor(days / 7));
  const daily = up(left, BigInt(days)), weekly = up(left, BigInt(weeks)), monthly = up(left, BigInt(months)), spare = h.income === null || h.costs === null ? null : h.income - h.costs;
  const share = spare === null || spare <= 0n ? null : Number(monthly * 1000n / spare) / 1000;
  const verdict = !left ? 'done' : spare === null ? 'unknown' : share === null || share > 1 ? 'too-much' : share > 0.5 ? 'tight' : share > 0.2 ? 'fits' : 'easy';
  const others = left && spare !== null && spare > 0n ? [15, 30, 50].map(n => { const each = spare * BigInt(n) / 100n / CENT * CENT; return each > 0n ? { share: n, monthly: each, by: plus(today(now), Math.ceil(Number(left * 1000n / each) / 1000 * 30.44)) } : null; }).filter(o => o !== null && o.by.getTime() - now.getTime() < 5 * 365 * DAY) as Advice['others'] : [];
  return { left, days, daily, weekly, monthly, spare, verdict, others };
}

/* Badges */
export type Skip = { category: Category; vaultId: number; amount: bigint; at: number };
export type Category = 'food' | 'shopping' | 'transport' | 'fun' | 'subscriptions' | 'other';
export const CATEGORIES: Record<Category, string> = { food: 'Food', shopping: 'Shopping', transport: 'Transport', fun: 'Fun', subscriptions: 'Subscriptions', other: 'Something else' };
export function dayStreak(all: Moment[], now = Date.now()): number {
  const days = new Set(deposits(all).map(m => iso(m.at)));
  let at = today(new Date(now)), n = 0;
  if (!days.has(iso(at))) at = plus(at, -1);
  while (days.has(iso(at))) { n++; at = plus(at, -1); }
  return n;
}
function longest(keys: Set<string>, next: (d: Date) => Date): number {
  let best = 0, run = 0, last = '';
  for (const k of [...keys].toSorted()) { run = last && iso(next(fromIso(last)!)) === k ? run + 1 : 1; last = k; best = Math.max(best, run); }
  return best;
}
export interface Records { days: number; weeks: number; biggest: Moment | null; month: { at: Date; amount: bigint } | null }
export function records(all: Moment[]): Records {
  const paid = deposits(all), months = new Map<number, bigint>();
  for (const m of paid) { const k = monthStart(m.at).getTime(); months.set(k, (months.get(k) ?? 0n) + m.amount!); }
  const top = [...months].toSorted((a, b) => (a[1] < b[1] ? 1 : -1))[0];
  return {
    days: longest(new Set(paid.map(m => iso(m.at))), d => plus(d, 1)), weeks: longest(new Set(paid.map(m => iso(weekStart(m.at)))), d => plus(d, 7)),
    biggest: paid.toSorted((a, b) => (a.amount! < b.amount! ? 1 : -1))[0] ?? null, month: top ? { at: new Date(top[0]), amount: top[1] } : null,
  };
}
export interface Badge { id: string; name: string; how: string; got: boolean }
export function badges(all: Moment[], vaults: Vault[], skips: Skip[]): Badge[] {
  const total = sum(deposits(all)), r = records(all), done = vaults.filter(v => v.closed && v.saved >= v.target).length, opened = vaults.filter(v => v.closed).length;
  const b = (id: string, name: string, how: string, got: boolean): Badge => ({ id, name, how, got });
  return [
    b('first-vault', 'First vault', 'Lock your first vault', vaults.length > 0), b('first-deposit', 'First top-up', 'Add to a vault after you start it', deposits(all).length > vaults.length),
    b('saved-100', '$100 away', 'Put in $100 in total', total >= units(100)), b('saved-500', '$500 away', 'Put in $500 in total', total >= units(500)), b('saved-1000', '$1,000 away', 'Put in $1,000 in total', total >= units(1000)),
    b('days-7', 'Seven days', 'Save seven days in a row', r.days >= 7), b('days-30', 'Thirty days', 'Save thirty days in a row', r.days >= 30), b('weeks-8', 'Steady hand', 'Save eight weeks in a row', r.weeks >= 8),
    b('goal-1', 'Made it', 'Reach a goal and open the vault', done >= 1), b('opened-5', 'Five opened', 'Open five vaults', opened >= 5), b('skip-1', 'Walked away', 'Save something you didn’t spend', skips.length >= 1), b('streak-now', 'On a roll', 'Four weeks in a row, right now', weekStreak(all) >= 4),
  ];
}

/* Ideas to start from */
export interface Idea { id: string; name: string; kind: Kind; vault: string; target: number; days: number; amount: number; step?: number; every: Every; note: string }
export const IDEAS: Idea[] = [
  { id: 'thirty', name: '30-day challenge', kind: 'other', vault: '30 days', target: 465, days: 30, amount: 1, step: 1, every: 'day', note: '$1 on the first day, $2 on the second, and so on.' },
  { id: 'fifty-two', name: '52-week challenge', kind: 'other', vault: '52 weeks', target: 1378, days: 364, amount: 1, step: 1, every: 'week', note: '$1 in the first week, $2 in the second, up to $52.' },
  { id: 'hundred', name: '$100 in 30 days', kind: 'other', vault: '$100 in 30 days', target: 100, days: 30, amount: 10, every: 'days', note: 'Ten small steps, three days apart.' },
  { id: 'emergency', name: 'Emergency fund', kind: 'other', vault: 'Emergency fund', target: 600, days: 182, amount: 25, every: 'week', note: 'Real emergencies can’t wait two days, so keep some money outside a vault too.' },
  { id: 'rent', name: 'Rent', kind: 'rent', vault: '', target: 900, days: 364, amount: 75, every: 'month', note: 'A twelfth of it each month.' },
  { id: 'school', name: 'School fees', kind: 'school', vault: '', target: 600, days: 182, amount: 25, every: 'week', note: 'Ready before the new term.' },
  { id: 'phone', name: 'New phone', kind: 'other', vault: 'New phone', target: 360, days: 126, amount: 20, every: 'week', note: 'Paid for before you buy it.' },
  { id: 'laptop', name: 'New laptop', kind: 'laptop', vault: '', target: 700, days: 182, amount: 27, every: 'week', note: 'Six months, one week at a time.' },
  { id: 'travel', name: 'Travel', kind: 'other', vault: 'Travel', target: 800, days: 273, amount: 45, every: '2weeks', note: 'Tickets first, then the rest.' },
  { id: 'christmas', name: 'Christmas', kind: 'december', vault: '', target: 400, days: 0, amount: 34, every: 'month', note: 'Opens on 15 December.' },
  { id: 'wedding', name: 'Wedding', kind: 'other', vault: 'Wedding', target: 3000, days: 540, amount: 170, every: 'month', note: 'A year and a half of calm.' },
];
/** The same kind of wait again: a month for monthly things, a year for yearly ones. */
export function again(v: Pick<Vault, 'createdAt' | 'openAt'>, now = new Date()): Date {
  const days = Math.max(1, Math.round((v.openAt - v.createdAt) / DAY)), old = new Date(v.openAt);
  if (days >= 200) { const next = new Date(old.getFullYear() + 1, old.getMonth(), old.getDate()); while (next <= plus(today(now), 30)) next.setFullYear(next.getFullYear() + 1); return next; }
  if (days >= 25 && days <= 35) { const t = today(now), last = new Date(t.getFullYear(), t.getMonth() + 2, 0).getDate(); return new Date(t.getFullYear(), t.getMonth() + 1, Math.min(t.getDate(), last)); }
  return plus(today(now), days);
}
