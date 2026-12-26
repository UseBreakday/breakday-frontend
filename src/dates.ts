export const DAY = 86_400_000;

export const today = (now = new Date()): Date => new Date(now.getFullYear(), now.getMonth(), now.getDate());

export const plus = (date: Date | number, days: number): Date => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

/** Calendar days between today and a moment. Rounding absorbs clock changes. */
export const daysUntil = (at: number, now = new Date()): number =>
  Math.max(0, Math.round((today(new Date(at)).getTime() - today(now).getTime()) / DAY));

export const count = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`;

/** "in 12 days", or hours and minutes when it is close. */
export function untilText(at: number, now = Date.now()): string {
  const left = at - now;
  if (left <= 60_000) return 'in a minute';
  if (left < 90 * 60_000) return `in ${count(Math.ceil(left / 60_000), 'minute')}`;
  if (left < 36 * 3_600_000) return `in ${count(Math.ceil(left / 3_600_000), 'hour')}`;
  return `in ${count(daysUntil(at, new Date(now)), 'day')}`;
}

export const full = (at: number | Date): string =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const short = (at: number | Date): string =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const withTime = (at: number): string =>
  `${full(at)}, ${new Date(at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })}`;

export const iso = (at: number | Date): string => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const fromIso = (text: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return iso(d) === text ? d : null;
};

/** The next time a day of the year comes round, at least `gap` days away. */
export function nextDate(month: number, day: number, gap = 25, now = new Date()): Date {
  const t = today(now);
  let year = t.getFullYear();
  while (new Date(year, month, day).getTime() - t.getTime() < gap * DAY) year++;
  return new Date(year, month, day);
}

export const monthStart = (at: Date | number, back = 0): Date => { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth() - back, 1); };
/** Monday, in the person's own time. */
export const weekStart = (at: Date | number): Date => { const d = today(new Date(at)); return plus(d, -((d.getDay() + 6) % 7)); };
