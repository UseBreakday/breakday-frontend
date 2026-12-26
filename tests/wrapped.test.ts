import { beforeEach, expect, test, vi } from 'vitest';
import { units } from '../src/money';
import type { Scene } from '../src/screens';
import type { Moment } from '../src/stats';
import { bigOf, stories, yearOf } from '../src/wrapped';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 26)); });
const put = (y: number, m: number, d: number, dollars: number, vaultId = 0): Moment => ({ vaultId, type: 'deposited', amount: units(dollars), at: new Date(y, m - 1, d, 12).getTime(), txHash: '' });
const scene = (moments: Moment[]) => ({ moments, plans: [], skips: [], store: { sample: false, vaults: [{ id: 0, name: 'Rent', target: units(100), saved: units(40), closed: false }, { id: 1, name: 'Trip', target: units(20), saved: units(20), closed: false }] } }) as unknown as Scene;

test('the year only counts deposits made in it', () => {
  const s = scene([put(2025, 12, 30, 500), put(2026, 3, 2, 10), put(2026, 3, 20, 10, 1), put(2026, 5, 1, 5)]), all = stories(s, [], 2026);
  expect(yearOf(s)).toBe(2026);
  expect(all.find(x => x.small === 'You put away')!.big).toBe('$25');
  expect(all.find(x => x.small === 'Your steadiest month')).toMatchObject({ big: 'March', under: '2 deposits' });
  expect(all.find(x => x.small === 'You reached your goal for')!.big).toBe('Trip');
});
test('hidden amounts never show a dollar sign', () => {
  const all = stories(scene([put(2026, 3, 2, 10)]), [{ vaultId: 0, what: 'food', amount: units(4), at: new Date(2026, 2, 2, 13).getTime() }] as never, 2026);
  expect(all.length).toBeGreaterThan(4);
  for (const x of all) expect(x.small + bigOf(x, true) + x.under).not.toContain('$');
});
test('an empty year has nothing to show, and early January looks back', () => {
  expect(stories(scene([]), [], 2026)).toEqual([]);
  vi.setSystemTime(new Date(2027, 0, 3));
  expect(yearOf(scene([put(2026, 11, 2, 5)]))).toBe(2026);
});
