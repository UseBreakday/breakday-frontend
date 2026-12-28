import { count, daysUntil, full, nextDate, plus, short, today } from './dates';
import { $, clamp, phone } from './dom';
import { BASE, lead, lens, type Look } from './light';
import { units, usd } from './money';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);

/** The scroll film: how far down the page, and what the light looks like there. */
function film(): [number, Partial<Look>][] {
  const s = phone(), R = s ? 0.32 : 0.187, cy = s ? 0.3 : 0.122, hero = s ? { R: 0.66, cy: 0.2 } : { R: 0.47, cy: -0.02 }, big = R * 1.2;
  return [
    [0, { ...hero }], [0.07, { ...hero }],
    [0.16, { R, cy, glow: 0.4, spread: 0.3, ticks: 1, lit: 0.02 }],
    [0.28, { R, cy, glow: 0.4, spread: 0.3, ticks: 1, lit: 0.683 }],
    [0.34, { R, cy, glow: 0.25, spread: 0.3, ticks: 0.5, lit: 0.683, stream: 1 }],
    [0.45, { R, cy, glow: 1.1, spread: s ? 0.7 : 0.95, lit: 0.683, stream: 1 }],
    [0.51, { R: big, cy, glow: 0.2, spread: 0.02, blade: 1, iris: 0.3 }],
    [0.555, { R: big, cy, glow: 0.14, spread: 0, blade: 1 }],
    [0.63, { R: big, cy, glow: 0.14, spread: 0, blade: 1, ticks: 0.9, lit: 0.3 }],
    [0.69, { R, cy, glow: 0.45, spread: 0.35, blade: 0.5, lit: 0.5, moon: 1 }],
    [0.78, { R, cy, glow: 0.45, spread: 0.35, blade: 0.5, lit: 0.5, moon: 1 }],
    [0.83, { R, cy, glow: 0.6, spread: 0.4, ticks: 1, lit: 0.8 }],
    [0.89, { R, cy, glow: 0.9, spread: 0.6, ticks: 1, lit: 1, flare: 1 }],
    [0.935, { R: R * 1.25, cy: cy * 0.8, glow: 1.3, spread: 1, blade: 1, iris: 0.5, flare: 0.7 }],
    [1, { R: s ? 0.8 : 0.62, cy: 0, glow: 2, spread: 1.4, blade: 1, iris: 1, flood: 1 }],
  ];
}
/** When each headline is on screen. */
const SPANS: [number, number][] = [[-1, 0.075], [0.15, 0.295], [0.33, 0.465], [0.51, 0.645], [0.685, 0.795], [0.83, 0.925]];

export function scrub(): void {
  if ($('#v-home').hidden) return;
  const box = $('#film').getBoundingClientRect(), p = clamp(-box.top / (box.height - innerHeight)), keys = film();
  let i = 0;
  while (i < keys.length - 2 && p > keys[i + 1]![0]) i++;
  const [a, from] = keys[i]!, [b, to] = keys[i + 1]!, t = ease(clamp((p - a) / (b - a))), look = {} as Look;
  for (const k of Object.keys(BASE) as (keyof Look)[]) look[k] = mix(from[k] ?? BASE[k], to[k] ?? BASE[k], t);
  lead(look, 11);

  document.querySelectorAll<HTMLElement>('.act').forEach((el, n) => {
    const [start, end] = SPANS[n]!, shown = clamp(Math.min((p - start) / 0.022, (end - p) / 0.022)), middle = (Math.max(0, start) + end) / 2;
    el.style.opacity = String(shown);
    el.style.visibility = shown > 0 ? 'visible' : 'hidden';
    el.style.transform = n ? `translateY(${(middle - p) * 260}px)` : `scale(${1 + p * 2.2})`;
  });

  const core = $('#core'), day = nextDate(7, 31), days = daysUntil(day.getTime());
  const show = (text: string, under: string, start: number, end: number) => {
    core.style.opacity = String(clamp(Math.min((p - start) / 0.02, (end - p) / 0.02)));
    core.children[0]!.textContent = text;
    core.children[1]!.textContent = under;
  };
  core.style.top = 50 - (keys[3]![1].cy ?? 0) * 100 * Math.min(innerWidth, innerHeight) / innerHeight + '%';
  if (p < 0.31) {
    const n = Math.max(1, Math.round(ease(clamp((p - 0.16) / 0.12)) * days));
    show(short(plus(today(), n)), count(n, 'day') + ' away', 0.15, 0.31);
  } else if (p < 0.49) show(usd(units(Math.round(ease(clamp((p - 0.34) / 0.11)) * 180) * 5)), 'for rent', 0.32, 0.485);
  else if (p < 0.8) show('', '', 2, 2);
  else {
    const n = Math.round(mix(60, 0, clamp((p - 0.825) / 0.06)));
    show(n ? String(n) : 'Today', n ? (n === 1 ? 'day to go' : 'days to go') : short(day), 0.825, 0.915);
  }
  const tape = $('#tape');
  tape.style.setProperty('--p', String(clamp((innerHeight * 0.86 - tape.getBoundingClientRect().top) / (innerHeight * 0.62))));
}

const week = () => $<HTMLInputElement>('#p-week'), length = () => $<HTMLInputElement>('#p-days');
/** What the planner's sliders add up to. */
export const planned = () => {
  const days = Number(length().value), weeks = Math.floor(days / 7);
  return { days, weeks, total: Number(week().value) * weeks };
};
function plan(): void {
  const { days, weeks, total } = planned(), w = Number(week().value), size = Math.sqrt(total / 5200);
  $('#p-week-out').textContent = `$${w}`;
  $('#p-days-out').textContent = full(plus(today(), days));
  $('#p-sum').textContent = usd(units(total));
  $('#p-weeks').textContent = `after ${count(weeks, 'week')}`;
  week().style.setProperty('--f', (w - 5) / 0.95 + '%');
  length().style.setProperty('--f', (days - 30) / 3.35 + '%');
  lens($('#plan-sky'), { R: 0.29, glow: 0.22 + size, spread: 0.12 + 0.72 * size, ticks: 1, lit: days / 365 });
}

// Follow the scroll gesture. Clamp Safari bounce at both ends.
let lastY = 0, travel = 0;
function followScroll(reset = false): void {
  const bar = $('#bar');
  const end = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  const y = Math.max(0, Math.min(scrollY, end));
  const delta = y - lastY;
  lastY = y;
  if (reset || y < 72 || end - y < 8) {
    travel = 0;
    bar.classList.remove('tucked');
    return;
  }
  if (delta * travel < 0) travel = 0;
  travel += delta;
  if (travel > 36) bar.classList.add('tucked');
  if (travel < -10) bar.classList.remove('tucked');
}

export function showHome(): void {
  followScroll(true);
  plan();
  lens($('#end-sky'), { R: phone() ? 0.62 : 0.44, cy: 0.03 });
  scrub();
}
export function startHome(): void {
  addEventListener("scroll", () => { if (document.body.dataset.view === "home") followScroll(); }, { passive: true });
  addEventListener('scroll', scrub, { passive: true });
  week().addEventListener('input', plan);
  length().addEventListener('input', plan);
}
