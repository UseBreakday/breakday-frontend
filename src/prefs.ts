/** What a person has chosen. Kept on this device, and copied to their account when they are signed in. */
export const CURRENCIES = { USD: 'US dollar', NGN: 'Nigerian naira', GHS: 'Ghanaian cedi', KES: 'Kenyan shilling', ZAR: 'South African rand', GBP: 'British pound', EUR: 'Euro', CAD: 'Canadian dollar', INR: 'Indian rupee' } as const;
export type Currency = keyof typeof CURRENCIES;
export const flags: Record<Currency, string> = {
  USD: '🇺🇸', NGN: '🇳🇬', GHS: '🇬🇭', KES: '🇰🇪', ZAR: '🇿🇦',
  GBP: '🇬🇧', EUR: '🇪🇺', CAD: '🇨🇦', INR: '🇮🇳',
};
export const currencyButtonLabel = (code: Currency) =>
  `<span aria-hidden="true">${flags[code]}</span> <span>${code}</span>`;
export interface Prefs {
  displayName: string; avatar: number; currency: Currency; theme: 'auto' | 'light' | 'dark'; timezone: string; hideBalance: boolean;
  monthlyGoal: string; archived: number[]; noticesSeenAt: number; toured: boolean;
  /** Badges already celebrated. Missing until the first look, so old ones aren't celebrated all at once. */
  badges?: string[];
  notify: { before: boolean; day: boolean; messages: boolean; plans: boolean; added: boolean; receipts: boolean; quiet: { from: number; to: number } | null };
}
const KEY = 'breakday-settings';
export const fresh = (): Prefs => ({
  displayName: '', avatar: 0, currency: 'USD', theme: 'auto', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', hideBalance: false,
  monthlyGoal: '', archived: [], noticesSeenAt: 0, toured: false, notify: { before: true, day: true, messages: true, plans: true, added: true, receipts: false, quiet: null },
});
/** Takes only what makes sense from something saved earlier, so an old or broken copy can't break the app. */
export function clean(raw: unknown): Prefs {
  const d = fresh(), r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Prefs>, n = (r.notify && typeof r.notify === 'object' ? r.notify : {}) as Partial<Prefs['notify']>;
  const hour = (x: unknown) => Number.isInteger(x) && Number(x) >= 0 && Number(x) < 24, yes = (x: unknown, or: boolean) => (typeof x === 'boolean' ? x : or);
  return {
    displayName: typeof r.displayName === 'string' ? r.displayName.slice(0, 40) : '',
    avatar: Number.isInteger(r.avatar) && r.avatar! >= 0 && r.avatar! < 12 ? r.avatar! : 0,
    currency: r.currency && r.currency in CURRENCIES ? r.currency : 'USD',
    theme: r.theme === 'light' || r.theme === 'dark' ? r.theme : 'auto',
    timezone: typeof r.timezone === 'string' && r.timezone ? r.timezone : d.timezone,
    hideBalance: yes(r.hideBalance, false),
    monthlyGoal: typeof r.monthlyGoal === 'string' && /^\d{1,20}$/.test(r.monthlyGoal) ? r.monthlyGoal : '',
    archived: Array.isArray(r.archived) ? r.archived.filter(x => Number.isInteger(x) && x >= 0).slice(0, 500) : [],
    noticesSeenAt: Number.isInteger(r.noticesSeenAt) ? r.noticesSeenAt! : 0,
    toured: yes(r.toured, false),
    ...(Array.isArray(r.badges) ? { badges: r.badges.filter(x => typeof x === 'string' && /^[a-z0-9-]{1,24}$/.test(x)).slice(0, 60) } : {}),
    notify: { before: yes(n.before, true), day: yes(n.day, true), messages: yes(n.messages, true), plans: yes(n.plans, true), added: yes(n.added, true), receipts: yes(n.receipts, false), quiet: n.quiet && hour(n.quiet.from) && hour(n.quiet.to) ? { from: n.quiet.from, to: n.quiet.to } : null },
  };
}
const read = (): Prefs => { try { return clean(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return fresh(); } };
export let prefs: Prefs = read();
let copy: ((p: Prefs) => void) | null = null;
/** Called after each change while someone is signed in. */
export const onChange = (f: typeof copy): void => { copy = f; };
export function applyTheme(): void {
  if (prefs.theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = prefs.theme;
}
export function setPrefs(change: Partial<Prefs>, tell = true): void {
  prefs = clean({ ...prefs, ...change });
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
  applyTheme();
  if (tell) copy?.(prefs);
}
export function forgetPrefs(): void { prefs = fresh(); try { localStorage.removeItem(KEY); } catch { /* private mode */ } applyTheme(); }
