import { balance, about, HIDDEN, local, shown } from './currency';
import { count, full, iso, monthStart, plus, short, today } from './dates';
import { esc } from './dom';
import { badge } from './icons';
import { dollars, units, usd } from './money';
import { advise, badges, catchUp, CATEGORIES, dayStreak, EVERY, everyText, IDEAS, nextTurn, records, turns, type Badge, type Category, type Hopes, type Plan, type Skip } from './habits';
import { prefs } from './prefs';
import type { Scene } from './screens';
import type { Moment } from './stats';
import type { Vault } from './types';

const add = (list: Skip[]) => list.reduce((a, s) => a + s.amount, 0n);
const isToday = (d: Date) => d.getTime() === today().getTime();

/* On a vault's page */
export function planCard(v: Vault, p: Plan | undefined, moments: Moment[], wallet: bigint | null, canPlan: boolean): string {
  if (v.closed) return '';
  if (!p) return `<div class="card"><h3>Save a little at a time</h3><p class="soft">Set a plan and we’ll remind you. Nothing moves until you approve it in your wallet.</p><button class="pill soft" data-do="plan">${canPlan ? 'Set a plan' : 'Sign in to set a plan'}</button></div>`;
  const next = nextTurn(p, moments), past = turns(p, moments).slice(-7), late = p.paused ? null : catchUp(p, moments), short$ = wallet !== null && wallet < next.amount;
  const dots = past.length ? `<div class="turns" role="img" aria-label="${past.filter(t => t.state === 'done').length} of the last ${past.length} done">${past.map(t => `<i class="${t.state}" title="${full(t.at)}"></i>`).join('')}</div>` : '';
  return `<div class="card"><h3>${shown(p.amount)} ${everyText(p)}${p.step ? `, growing by ${shown(p.step)}` : ''}</h3><p class="soft">${p.paused ? 'Paused. We won’t remind you.' : `${isToday(next.at) ? 'Today' : `Next on ${full(next.at)}`}: ${shown(next.amount)}. You approve it each time.`}</p>${dots}
    ${late ? `<p class="soft gap">${shown(late.extra)} extra for the next ${late.times} times gets you back to your plan. Only if it’s comfortable.</p>` : ''}${!p.paused && short$ ? `<p class="soft gap">Your wallet has ${shown(wallet)}, which is less than the next ${shown(next.amount)}.</p>` : ''}
    <div class="row">${p.paused ? '<button class="pill dark" data-do="resume">Resume</button>' : `<button class="pill dark" data-do="turn" ${short$ ? 'disabled' : ''}>Add ${prefs.hideBalance ? 'it' : usd(next.amount)} now</button><button class="pill soft" data-do="pause">Pause</button>`}<button class="pill soft" data-do="plan">Change</button><button class="pill soft" data-do="unplan">Stop</button></div></div>`;
}
export function planForm(v: Vault, p: Plan | undefined): string {
  return `<h2>${p ? 'Change your plan' : 'Set a plan'}</h2><p>We remind you, and you approve each one in your wallet. Breakday can never take money by itself.</p><div class="form">
    <label>How much each time, in dollars?<input class="type" name="amount" inputmode="decimal" autocomplete="off" value="${p ? usd(p.amount).slice(1) : '5'}"></label><p class="hint" data-hint></p>
    <label>How often?<select class="type" name="every">${EVERY.map(([k, t]) => `<option value="${k}" ${k === (p?.every ?? 'week') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label data-gap-row ${p?.every === 'days' ? '' : 'hidden'}>How many days between?<input class="type" name="gap" type="number" min="2" max="90" value="${p && p.gap > 1 ? p.gap : 3}"></label>
    <label>Starting on, such as your next payday<input class="type" name="starts" type="date" min="${iso(today())}" max="${iso(plus(v.openAt, -1))}" value="${iso(today())}"></label></div>
    <p role="alert"></p><div class="st"><button class="pill dark big full" data-x="save">Save the plan</button><button class="pill soft big full" data-x="no">Not now</button></div>`;
}

/* On the dashboard */
export function upNext(s: Scene, plans: Plan[]): string {
  const list = plans.filter(p => !p.paused).map(p => ({ p, v: s.store.vaults.find(v => v.id === p.vaultId), next: nextTurn(p, s.moments ?? []) })).filter(x => x.v && !x.v.closed && !s.ready(x.v)).toSorted((a, b) => a.next.at.getTime() - b.next.at.getTime()).slice(0, 5);
  return list.length ? `<h2 class="sec">Your plans</h2><div class="list pacing">${list.map(({ p, v, next }) => `<div>${badge(v!.kind, 'sm')}<b>${esc(v!.name)}</b><span class="due">${shown(next.amount)}, ${isToday(next.at) || next.at < today() ? 'today' : short(next.at)}<small>${everyText(p)}</small></span><button type="button" class="pill ${next.at <= today() ? 'dark' : 'soft'}" data-turn="${v!.id}">Add</button></div>`).join('')}</div>` : '';
}
export function unspent(skips: Skip[]): string {
  const month = skips.filter(x => x.at >= monthStart(Date.now()).getTime());
  return month.length ? `<p class="unspent">You put away <b>${balance(add(month))}</b> this month instead of spending it.</p>` : '';
}

/* In insights */
export function skipCard(skips: Skip[], from: number, to: number): string {
  const some = skips.filter(x => x.at >= from && x.at < to), by = (Object.keys(CATEGORIES) as Category[]).map(c => ({ c, n: add(some.filter(x => x.category === c)) })).filter(x => x.n > 0n).toSorted((a, b) => (a.n < b.n ? 1 : -1)), most = Math.max(1, ...by.map(x => dollars(x.n)));
  return `<div class="card"><h3>What you didn’t spend</h3>${by.length ? `<p class="soft">${shown(add(some))} in ${count(some.length, 'time')}</p><div class="share">${by.map(({ c, n }) => `<div><span>${CATEGORIES[c]}</span><b>${shown(n)}</b><i style="width:${Math.max(1.5, dollars(n) / most * 100)}%"></i></div>`).join('')}</div>` : '<p class="soft">Skipped a takeaway or a taxi? Put that money in a vault and it shows here.</p><button type="button" class="pill soft" data-act="skip">I didn’t spend it</button>'}</div>`;
}
export function bests(moments: Moment[]): string {
  const r = records(moments), d = dayStreak(moments);
  const line = (t: string, x: string) => `<div><dt>${t}</dt><dd>${x}</dd></div>`;
  return `<div class="card"><h3>Your bests</h3><dl>${line('Days in a row, now', d ? String(d) : 'None')}${line('Most days in a row', r.days ? String(r.days) : 'None')}${line('Most weeks in a row', r.weeks ? String(r.weeks) : 'None')}${line('Biggest deposit', r.biggest ? shown(r.biggest.amount!) : 'None')}${line('Best month', r.month ? `${shown(r.month.amount)}, ${r.month.at.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}` : 'None')}</dl></div>`;
}
export const medal = (b: Badge, size = ''): string => `<i class="medal ${b.id} ${b.got ? '' : 'off'} ${size}" aria-hidden="true"><i></i></i>`;
export function badgeWall(all: Badge[]): string {
  return `<h2 class="sec">Badges</h2><div class="wall">${all.map(b => `<div class="${b.got ? '' : 'off'}">${medal(b)}<b>${b.name}</b><small>${b.got ? 'Yours' : b.how}</small></div>`).join('')}</div>`;
}
export const earned = (s: Scene, skips: Skip[]): Badge[] => badges(s.moments ?? [], s.store.vaults, skips);

/* Coach */
export interface CoachForm { income: string; costs: string; target: string; have: string; by: string; every: 'day' | 'week' | 'month' }
export const coachStart = (): CoachForm => ({ income: '', costs: '', target: '500', have: '', by: iso(plus(today(), 182)), every: 'week' });
const VERDICT = { done: 'You already have it.', easy: 'That looks comfortable.', fits: 'That fits.', tight: 'It’s possible, but it would take more than half of what you have left.', 'too-much': 'That’s more than you have left each month.', unknown: '' };
export function coachPage(f: CoachForm): string {
  const input = (name: keyof CoachForm, label: string, hint = '') => `<label>${label}<input class="type" data-coach="${name}" inputmode="decimal" autocomplete="off" value="${esc(f[name])}" placeholder="${hint}"></label>`;
  return `<h1>Savings coach</h1><p class="lead">See what it takes, before you lock anything.</p><div class="two coach"><div class="card set"><h3>What you’re hoping for</h3>${input('target', 'How much do you need?')}<label>By when?<input class="type" type="date" data-coach="by" min="${iso(plus(today(), 1))}" max="${iso(plus(today(), 5 * 365 - 1))}" value="${esc(f.by)}"></label>${input('have', 'Already saved for it', 'Nothing yet')}
    <label>How often do you like to save?<select data-coach="every">${([['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']] as const).map(([k, t]) => `<option value="${k}" ${k === f.every ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <h3>Does it fit? <small class="soft">Optional</small></h3>${input('income', 'Money in each month', 'Leave empty to skip')}${input('costs', 'Money out each month', 'Leave empty to skip')}<p class="fine">All in dollars. These numbers stay on this page. We never save or send them.</p></div><div id="advice"></div></div>`;
}
export function advicePanel(f: CoachForm, h: Hopes | null): string {
  if (!h) return '<div class="card"><h3>Almost there</h3><p class="soft">Type how much you need and a day in the future.</p></div>';
  const a = advise(h), big = a[({ day: 'daily', week: 'weekly', month: 'monthly' } as const)[f.every]], unit = f.every, est = local(big);
  if (a.verdict === 'done') return '<div class="card"><h3>You already have it</h3><p class="soft">Lock it now, so it’s still there on the day.</p><button type="button" class="pill dark" data-act="coach-go">Plan this vault</button></div>';
  return `<div class="card answer"><span class="soft">You’d need</span><b>${usd(big)}</b><span class="soft">a ${unit}${est ? `, about ${est}` : ''}</span><dl><div><dt>Left to save</dt><dd>${usd(a.left)}</dd></div>${unit === 'day' ? '' : `<div><dt>That’s each day</dt><dd>${usd(a.daily)}</dd></div>`}${unit === 'week' ? '' : `<div><dt>Or each week</dt><dd>${usd(a.weekly)}</dd></div>`}${unit === 'month' ? '' : `<div><dt>Or each month</dt><dd>${usd(a.monthly)}</dd></div>`}<div><dt>Done by</dt><dd>${full(h.by)}</dd></div></dl>
    ${VERDICT[a.verdict] ? `<p class="verdict ${a.verdict}">${VERDICT[a.verdict]}${a.spare !== null && a.spare > 0n ? ` You have about ${usd(a.spare)} left each month.` : a.spare !== null ? ' Your money out is as much as your money in, so this may not be the time to lock any away.' : ''}</p>` : ''}
    <button type="button" class="pill dark" data-act="coach-go">Plan this vault</button></div>
    ${a.others.length ? `<div class="card"><h3>Other ways to get there</h3><div class="ways">${a.others.map(o => `<button type="button" data-way="${iso(o.by)}"><b>${usd(o.monthly)} a month</b><span>${o.share}% of what’s left</span><span>${full(o.by)}</span></button>`).join('')}</div><p class="fine">Press one to use that date.</p></div>` : ''}
    <p class="fine">Simple sums, not financial advice. Keep some money outside a vault for real emergencies.</p>`;
}

/* Ideas */
export function ideasPage(): string {
  return `<h1>Ideas</h1><p class="lead">Ready-made plans. Change anything before you lock it.</p><div class="ideas">${IDEAS.map(i => `<article class="card"><div class="top"><h2>${i.name}</h2>${badge(i.kind)}</div><p class="soft">${i.note}</p><dl><div><dt>Goal</dt><dd>${usd(units(i.target))}${about(units(i.target)) && about(units(i.target)) !== HIDDEN ? `<small>${about(units(i.target))}</small>` : ''}</dd></div><div><dt>Put in</dt><dd>${i.step ? `${usd(units(i.step))} more ${everyText({ every: i.every, gap: 3 })}` : `${usd(units(i.amount))} ${everyText({ every: i.every, gap: 3 })}`}</dd></div><div><dt>Takes</dt><dd>${i.days ? (i.days > 60 ? count(Math.round(i.days / 30.4), 'month') : count(i.days, 'day')) : 'Until 15 December'}</dd></div></dl><button type="button" class="pill dark" data-idea="${i.id}">Start this</button></article>`).join('')}
    <article class="card"><div class="top"><h2>Your own</h2>${badge('other')}</div><p class="soft">Work out what it takes with the coach, or start from nothing.</p><div class="row"><a class="pill dark" href="#coach">Open the coach</a><a class="pill soft" href="#new">Start a vault</a></div></article></div>`;
}
