import { expect, test } from 'vitest';
import { DAY, daysUntil, fromIso, iso, nextDate, untilText } from '../src/dates';

const now = new Date(2026, 11, 26, 15, 30);

test('counts calendar days, not hours', () => {
  expect(daysUntil(new Date(2026, 11, 27, 0, 0).getTime(), now)).toBe(1);
  expect(daysUntil(new Date(2027, 7, 31).getTime(), now)).toBe(248);
  expect(daysUntil(now.getTime() - DAY, now)).toBe(0);
});
test('says hours and minutes when it is close', () => {
  const t = now.getTime();
  expect(untilText(t + 30_000, t)).toBe('in a minute');
  expect(untilText(t + 60_001, t)).toBe('in 2 minutes');
  expect(untilText(t + 5 * 3_600_000, t)).toBe('in 5 hours');
  expect(untilText(t + 2 * DAY, t)).toBe('in 2 days');
});
test('dates survive a round trip and impossible ones are refused', () => {
  expect(iso(fromIso('2028-02-29')!)).toBe('2028-02-29');
  for (const bad of ['2027-02-29', '2027-13-01', '27-1-1', '']) expect(fromIso(bad)).toBeNull();
});
test('the next rent day is never too close', () => {
  expect(iso(nextDate(7, 31, 25, now))).toBe('2027-08-31');
  expect(iso(nextDate(0, 5, 25, now))).toBe('2028-01-05');
});
