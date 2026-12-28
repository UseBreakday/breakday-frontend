import { full } from './dates';
import { esc } from './dom';
import { prefs } from './prefs';
import { rateFor } from './currency';
import { dollars } from './money';

const H = 190, PAD = 26;
const nice = (max: number) => { const p = 10 ** Math.floor(Math.log10(max || 1)); return [1, 2, 2.5, 5, 10].map(n => n * p).find(n => n >= max) ?? max; };
const axis = (n: number) => {
  const rate = rateFor();
  const currency = rate ? prefs.currency : 'USD';
  return new Intl.NumberFormat('en', { style:'currency', currency, currencyDisplay:currency === 'CAD' ? 'symbol':'narrowSymbol',
    notation:'compact', maximumSignificantDigits:3 }).format(n * (rate || 1));
};
let gradientId = 0;

/** Follows a finger or mouse, and arrow keys, across a chart. */
function follow(box: HTMLElement, xs: number[], tell: (i: number) => string): void {
  const tip = box.querySelector<HTMLElement>('.tip')!, mark = box.querySelector<SVGElement>('.mark')!, w = box.clientWidth;
  let at = xs.length - 1;
  const show = (i: number) => {
    at = Math.max(0, Math.min(xs.length - 1, i));
    const x = xs[at]!;
    tip.innerHTML = tell(at);
    tip.hidden = false;
    tip.style.left = `${Math.max(tip.offsetWidth / 2, Math.min(w - tip.offsetWidth / 2, x))}px`;
    mark.setAttribute('transform', `translate(${x} 0)`);
    mark.style.opacity = '1';
  };
  const hide = () => { tip.hidden = true; mark.style.opacity = '0'; };
  const near = (e: PointerEvent) => { const x = e.clientX - box.getBoundingClientRect().left; show(xs.reduce((best, v, i) => (Math.abs(v - x) < Math.abs(xs[best]! - x) ? i : best), 0)); };
  box.onpointermove = box.onpointerdown = near;
  box.onpointerleave = e => { if(e.pointerType !== 'touch') hide(); };
  box.onpointercancel = box.onblur = hide;
  box.onfocus = () => show(at);
  box.onkeydown = e => { if(e.key==='Escape') hide(); if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(at + (e.key === 'ArrowLeft' ? -1 : 1)); } };
}
const frame = (w: number, top: number, hidden: boolean, inner: string, label: string) => `<svg viewBox="0 0 ${w} ${H}" preserveAspectRatio="none" width="${w}" height="${H}" role="img" aria-label="${esc(label)}">${[0, 0.5, 1].map(f => { const y = H - PAD - f * (H - PAD - 14); return `<line x1="0" x2="${w}" y1="${y}" y2="${y}" class="rule"/>${f && !hidden ? `<text x="0" y="${y - 5}">${axis(top * f)}</text>` : ''}`; }).join('')}${inner}<g class="mark" style="opacity:0"><line y1="8" y2="${H - PAD}"/></g></svg><div class="tip" role="status" hidden></div>`;

/** Totals over time. Steps, because money goes in all at once and not a little each day. */
export function line(box: HTMLElement, points: { at: number; total: bigint }[], money: (n: bigint) => string, hidden: boolean): void {
  // Show the final running total when several vaults received deposits at the same instant.
  points = points.filter((p,i)=>points[i+1]?.at!==p.at);
  const w = box.clientWidth, from = points[0]!.at, span = Math.max(1, points.at(-1)!.at - from), top = nice(Math.max(...points.map(p => dollars(p.total)), 1));
  const x = (at: number) => (at - from) / span * (w - 8) + 4, y = (n: bigint) => H - PAD - dollars(n) / top * (H - PAD - 14), end = points.at(-1)!;
  const id = 'deposit-fill-' + ++gradientId;
  const d = points.map((p,i)=>{
    const prev = points[i-1], next = points[i+1], px=x(p.at), py=y(p.total);
    if(!prev)return `M${px} ${py}`;
    const base = y(prev.total);
    const radius = Math.min(5, Math.abs(base-py)/2, (px-x(prev.at))/2, next ? (x(next.at)-px)/2 : 0);
    return radius ? `H${px-radius}Q${px} ${base} ${px} ${base-radius}V${py+radius}Q${px} ${py} ${px+radius} ${py}` : `H${px}V${py}`;
  }).join('');
  box.innerHTML = frame(w, top, hidden, `<defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--mark)" stop-opacity=".32"/><stop offset="1" stop-color="var(--mark)" stop-opacity=".015"/></linearGradient></defs><path class="area" style="fill:url(#${id});opacity:1" d="${d}V${H - PAD}H4Z"/><path class="ink" d="${d}"/><circle cx="${x(end.at)}" cy="${y(end.total)}" r="5" stroke="var(--card)" stroke-width="2"/><text x="0" y="${H - 6}">${full(from)}</text><text x="${w}" y="${H - 6}" text-anchor="end">${full(end.at)}</text>`, `What you’ve put in, from ${full(from)} to ${full(end.at)}. Now ${money(end.total)}.`);
  follow(box, points.map(p => x(p.at)), i => `<b>${money(points[i]!.total)}</b>${full(points[i]!.at)}`);
}
export function bars(box: HTMLElement, items: { label: string; amount: bigint }[], money: (n: bigint) => string, hidden: boolean): void {
  const w = box.clientWidth, top = nice(Math.max(...items.map(b => dollars(b.amount)), 1)), step = w / items.length, wide = Math.min(34, Math.max(1, step * .74)), base = H - PAD;
  const mid = items.map((_, i) => step * (i + 0.5));
  const shapes = items.map((b, i) => { const h = dollars(b.amount) / top * (base - 14), r = Math.min(8, wide / 2, h), l = mid[i]! - wide / 2; return h ? `<path class="bar1" d="M${l} ${base}V${base - h + r}q0-${r} ${r}-${r}h${wide - 2 * r}q${r} 0 ${r} ${r}V${base}z"/>` : ''; }).join('');
  box.innerHTML = frame(w, top, hidden, `${shapes}<text x="0" y="${H - 6}">${esc(items[0]!.label)}</text><text x="${w}" y="${H - 6}" text-anchor="end">${esc(items.at(-1)!.label)}</text>`, `What you put in, from ${items[0]!.label} to ${items.at(-1)!.label}`);
  follow(box, mid, i => `<b>${money(items[i]!.amount)}</b>${esc(items[i]!.label)}`);
}
