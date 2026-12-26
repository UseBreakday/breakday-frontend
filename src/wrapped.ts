import { shown } from './currency';
import { count, monthStart, short } from './dates';
import type { Look } from './light';
import { earned } from './habit-screens';
import { records, type Skip } from './habits';
import { usd } from './money';
import { firstName, type Scene } from './screens';
import { between, deposits, sum } from './stats';

/** One card of the year. `quiet` is what it says when amounts are hidden. */
export interface Story { small: string; big: string; quiet?: string; under: string; look: Partial<Look> }
export function yearOf(s: Scene, now = new Date()): number {
  const last = Math.max(0, ...deposits(s.moments ?? []).map(m => m.at));
  return last ? Math.min(now.getFullYear(), new Date(last).getFullYear()) : now.getFullYear();
}
export function stories(s: Scene, skips: Skip[], year: number): Story[] {
  const from = new Date(year, 0, 1).getTime(), to = new Date(year + 1, 0, 1).getTime(), all = between(s.moments ?? [], from, to), paid = deposits(all), total = sum(paid), r = records(all);
  if (!paid.length) return [];
  const kept = skips.filter(x => x.at >= from && x.at < to), opened = all.filter(m => m.type === 'opened').length, got = earned(s, skips).filter(b => b.got).length;
  const by = s.store.vaults.map(v => ({ v, n: sum(paid.filter(m => m.vaultId === v.id)) })).toSorted((a, b) => (a.n < b.n ? 1 : -1))[0]!, reached = s.store.vaults.filter(v => v.saved >= v.target && paid.some(m => m.vaultId === v.id));
  // The month with a deposit in the most different weeks, then the most deposits.
  const months = Array.from({ length: 12 }, (_, i) => paid.filter(m => monthStart(m.at).getMonth() === i)), steady = months.map((m, i) => ({ i, n: m.length })).toSorted((a, b) => b.n - a.n)[0]!, name = firstName();
  const first = paid[0]!, list: (Story | null)[] = [
    { small: name ? `${name}’s ${year}` : 'Your year', big: String(year), under: 'in savings', look: { R: 0.3, glow: 0.5, spread: 0.4, hueA: 0, hueB: 1 } },
    { small: 'You put away', big: usd(total), quiet: count(paid.length, 'deposit'), under: `${count(paid.length, 'time')}, starting on ${short(first.at)}`, look: { R: 0.3, glow: 1.1, spread: 0.7, hueA: 0, hueB: 0.4 } },
    reached.length ? { small: 'You reached your goal for', big: reached[0]!.name, under: reached.length > 1 ? `and ${count(reached.length - 1, 'more goal')}` : 'every last bit of it', look: { R: 0.3, glow: 1, spread: 0.6, flare: 1, hueA: 0.5, hueB: 0.9 } }
      : { small: 'You saved most for', big: by.v.name, under: `${Math.min(100, Number(by.v.saved * 100n / by.v.target))}% of the way there`, look: { R: 0.3, glow: 0.8, spread: 0.5, ticks: 1, lit: Number(by.v.saved * 100n / by.v.target) / 100, hueA: 0.5, hueB: 0.9 } },
    { small: 'Your steadiest month', big: new Date(year, steady.i, 1).toLocaleDateString('en-GB', { month: 'long' }), under: count(steady.n, 'deposit'), look: { R: 0.3, glow: 0.6, spread: 0.35, ticks: 1, lit: (steady.i + 1) / 12, hueA: 0.2, hueB: 0.6 } },
    r.weeks > 1 ? { small: 'You kept going for', big: count(r.weeks, 'week'), under: 'without missing one', look: { R: 0.3, glow: 0.9, spread: 0.8, stream: 1, hueA: 0, hueB: 0.7 } } : null,
    kept.length ? { small: 'You walked away from', big: usd(kept.reduce((a, x) => a + x.amount, 0n)), quiet: count(kept.length, 'temptation'), under: 'and saved it instead', look: { R: 0.3, glow: 0.7, spread: 0.4, moon: 1, hueA: 0.3, hueB: 0.8 } } : null,
    opened ? { small: 'You waited, and opened', big: count(opened, 'vault'), under: 'on your own terms', look: { R: 0.3, glow: 1.4, spread: 1, blade: 1, iris: 0.5, flare: 0.7, hueA: 0, hueB: 1 } } : null,
    { small: 'And you earned', big: count(got, 'badge'), under: `Here’s to ${year + 1}`, look: { R: 0.3, glow: 1.2, spread: 0.9, flare: 0.6, hueA: 0, hueB: 1 } },
  ];
  return list.filter(x => x !== null);
}
export const bigOf = (s: Story, hide: boolean): string => (hide && s.quiet ? s.quiet : s.big);

/** A picture for a story or status: 1080 by 1920, drawn here and never uploaded. */
export function picture(s: Story, hide: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, W = 1080, H = 1920, x = W / 2, y = 820, R = 350, face = '-apple-system,"SF Pro Display","Inter Variable",sans-serif';
  c.width = W; c.height = H;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const light = g.createConicGradient(2.6, x, y);
  ['#2f7bff', '#8a4bff', '#f0436a', '#ff9a3c', '#ffd9a0', '#ff9a3c', '#f0436a', '#8a4bff', '#2f7bff'].forEach((h, i, a) => light.addColorStop(i / (a.length - 1), h));
  g.strokeStyle = light;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    for (let k = 0; k <= 360; k++) { const a = k * Math.PI / 180, q = R + 46 + 40 * Math.sin(a * 9 + i * 0.62) * Math.cos(i * 0.41) + i * 2.2; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.globalAlpha = 0.2; g.lineWidth = 1.6; g.stroke();
  }
  for (const [w, a, blur] of [[60, 0.1, 40], [22, 0.35, 16], [7, 1, 0]] as const) { g.filter = blur ? `blur(${blur}px)` : 'none'; g.globalAlpha = a; g.lineWidth = w; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke(); }
  g.filter = 'none'; g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.textAlign = 'center';
  const write = (t: string, size: number, at: number, colour: string, weight: number, most: number) => { let n = size; do { g.font = `${weight} ${n}px ${face}`; n -= 4; } while (g.measureText(t).width > most && n > 24); g.fillStyle = colour; g.fillText(t, x, at); };
  write(s.small, 46, y - 74, '#d6d6db', 500, 520); write(bigOf(s, hide), 132, y + 56, '#fff', 700, 600); write(s.under, 38, y + 128, '#a9a9b1', 400, 540);
  write('Breakday', 66, 1560, '#fff', 700, 900); write('Locked until the day.', 38, 1622, '#a9a9b1', 400, 900); write('usedaybreak.org', 34, 1760, '#a9a9b1', 500, 900); write('Test money on Stellar’s test network', 26, 1806, '#77777f', 400, 900);
  return c;
}
export function wrappedCard(s: Scene): string {
  const n = sum(deposits(s.moments ?? []));
  return n > 0n ? `<a href="#wrapped"><b>Your ${yearOf(s)}, wrapped</b><span>${shown(n)} in a few cards</span></a>` : '';
}
