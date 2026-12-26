import { DAY, plus, today } from './dates';
import type { Kind, Vault } from './types';

/** Something that happened to a vault, confirmed on Stellar. `at` is in milliseconds. */
export interface Moment { vaultId: number; type: string; amount: bigint | null; at: number; txHash: string }

export const deposits = (all: Moment[]): Moment[] => all.filter(m => m.type === 'deposited' && m.amount !== null);
export const sum = (all: Moment[]): bigint => all.reduce((a, m) => a + (m.amount ?? 0n), 0n);
export const between = (all: Moment[], from: number, to: number): Moment[] => all.filter(m => m.at >= from && m.at < to);
export const monthStart = (at: Date | number, back = 0): Date => { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth() - back, 1); };
/** Monday, in the person's own time. */
export const weekStart = (at: Date | number): Date => { const d = today(new Date(at)); return plus(d, -((d.getDay() + 6) % 7)); };

/** Weeks in a row with a deposit. This week still counts as open until it ends. */
export function weekStreak(all: Moment[], now = Date.now()): number {
  const weeks = new Set(deposits(all).map(m => weekStart(m.at).getTime()));
  let at = weekStart(now), n = 0;
  if (!weeks.has(at.getTime())) at = plus(at, -7);
  while (weeks.has(at.getTime())) { n++; at = plus(at, -7); }
  return n;
}

export type Pace = { state: 'reached' | 'ahead' | 'on-track' } | { state: 'behind'; by: bigint };
/** Compares a vault with saving the same amount every week. Up to a week of the plan is never called late. */
export function pace(v: Pick<Vault, 'saved' | 'target' | 'createdAt' | 'openAt'>, now = Date.now()): Pace {
  if (v.saved >= v.target) return { state: 'reached' };
  const total = Math.max(1, Math.round((v.openAt - v.createdAt) / DAY)), gone = Math.min(total, Math.max(0, Math.floor((now - v.createdAt) / DAY)));
  const at = (days: number) => v.target * BigInt(Math.max(0, Math.min(total, days))) / BigInt(total);
  const needed = at(now >= v.openAt ? total : gone - 7);
  if (v.saved < needed) return { state: 'behind', by: needed - v.saved };
  return { state: v.saved > at(gone + 7) ? 'ahead' : 'on-track' };
}
/** The day it reaches the goal at the speed so far. Needs a week of saving before it guesses. */
export function finish(v: Pick<Vault, 'saved' | 'target' | 'createdAt'>, now = Date.now()): Date | null {
  const days = (now - v.createdAt) / DAY;
  if (v.saved >= v.target || v.saved <= 0n || days < 7) return null;
  const left = Number(v.target - v.saved) / (Number(v.saved) / days);
  return left > 3650 ? null : plus(today(new Date(now)), Math.ceil(left));
}

export interface Bucket { from: number; label: string; amount: bigint }
/** Deposits by day, week or month, whichever keeps the chart readable. Empty ones are included. */
export function buckets(all: Moment[], from: number, to: number): Bucket[] {
  const days = Math.max(1, Math.round((to - from) / DAY)), size = days <= 31 ? 'day' : days <= 190 ? 'week' : 'month';
  let at = size === 'day' ? today(new Date(from)) : size === 'week' ? weekStart(from) : monthStart(from);
  const list: Bucket[] = [], paid = deposits(all).filter(m => m.at >= from && m.at < to);
  while (at.getTime() < to) {
    const next = size === 'day' ? plus(at, 1) : size === 'week' ? plus(at, 7) : monthStart(at, -1);
    const label = size === 'month' ? at.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }) : (size === 'week' ? 'Week of ' : '') + at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    list.push({ from: at.getTime(), label, amount: sum(between(paid, at.getTime(), next.getTime())) });
    at = next;
  }
  return list;
}
/** Everything put in up to each deposit, starting from what was there before `from`. */
export function growth(all: Moment[], from: number, to: number): { at: number; total: bigint }[] {
  const paid = deposits(all).toSorted((a, b) => a.at - b.at);
  let total = sum(paid.filter(m => m.at < from));
  const points = [{ at: from, total }];
  for (const m of paid) if (m.at >= from && m.at < to) points.push({ at: m.at, total: (total += m.amount!) });
  points.push({ at: to, total });
  return points;
}
/** Out of 100: how many of the last twelve weeks had a deposit, counting only weeks since the first one. */
export function consistency(all: Moment[], now = Date.now()): number | null {
  const paid = deposits(all);
  if (!paid.length) return null;
  const first = weekStart(Math.min(...paid.map(m => m.at))).getTime(), weeks = new Set(paid.map(m => weekStart(m.at).getTime()));
  let n = 0, hit = 0;
  for (let at = weekStart(now); n < 12 && at.getTime() >= first; at = plus(at, -7)) { if (weeks.has(at.getTime())) hit++; else if (!n) continue; n++; }
  return n ? Math.round(hit / n * 100) : 0;
}

export type Filter = 'all' | 'active' | 'ready' | 'early' | 'completed' | 'archived';
export type Sort = 'opens' | 'balance' | 'created' | 'progress';
export const opensAt = (v: Vault): number => Math.min(v.openAt, v.earlyAt ?? Infinity);
export function pick(vaults: Vault[], filter: Filter, sort: Sort, archived: number[], ready: (v: Vault) => boolean): Vault[] {
  const away = new Set(archived), hidden = (v: Vault) => v.closed && away.has(v.id);
  const keep: Record<Filter, (v: Vault) => boolean> = {
    all: v => !hidden(v), active: v => !v.closed && !ready(v), ready: v => !v.closed && ready(v), early: v => !v.closed && v.earlyAt !== null && !ready(v), completed: v => v.closed && !hidden(v), archived: hidden,
  };
  const share = (v: Vault) => Number(v.saved * 10_000n / (v.target || 1n)), big = (a: bigint, b: bigint) => (a < b ? 1 : a > b ? -1 : 0);
  const order: Record<Sort, (a: Vault, b: Vault) => number> = { opens: (a, b) => opensAt(a) - opensAt(b), balance: (a, b) => big(a.saved, b.saved), created: (a, b) => b.createdAt - a.createdAt, progress: (a, b) => share(b) - share(a) };
  return vaults.filter(keep[filter]).toSorted((a, b) => Number(a.closed) - Number(b.closed) || order[sort](a, b));
}

export interface Notice { id: string; at: number; text: string; vaultId: number; kind: Kind }
