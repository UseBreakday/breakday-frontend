/** Calendar days as text, such as 2026-12-26, so time zones can't move them. The backend has the same file. */
export type Every = 'day' | 'week' | '2weeks' | 'month' | 'days';
export interface Schedule { every: Every; gap: number; starts: string }

const DAY = 86_400_000;
const parts = (day: string) => day.split('-').map(Number) as [number, number, number];
const utc = (day: string) => { const [y, m, d] = parts(day); return Date.UTC(y, m - 1, d); };
const text = (at: number) => new Date(at).toISOString().slice(0, 10);
const gapOf = (s: Schedule) => ({ day: 1, week: 7, '2weeks': 14, days: s.gap, month: 0 })[s.every];

/** The date of time number `n`, counting from 0. The 31st becomes the last day of a shorter month. */
export function occurrence(s: Schedule, n: number): string {
  if (s.every !== 'month') return text(utc(s.starts) + n * gapOf(s) * DAY);
  const [y, m, d] = parts(s.starts), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return text(Date.UTC(y, m - 1 + n, Math.min(d, last)));
}
/** How many times came before `day`. */
export function before(s: Schedule, day: string): number {
  if (day <= s.starts) return 0;
  if (s.every !== 'month') return Math.ceil((utc(day) - utc(s.starts)) / DAY / gapOf(s));
  const [y, m] = parts(s.starts), [y2, m2] = parts(day), n = (y2 - y) * 12 + m2 - m;
  return occurrence(s, n) < day ? n + 1 : n;
}
export const isDue = (s: Schedule, day: string): boolean => day >= s.starts && occurrence(s, before(s, day)) === day;
/** Today where someone is. */
export const dayIn = (timezone: string, at: number): string => new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
