import { config } from './config';
import { takeable } from './rules';
import type { Me } from './api';
import { balance, referenceAmount, HIDDEN, local, rateFor, rateNote, shown } from './currency';
import { DAY, count, daysUntil, full, iso, monthStart, plus, short, today, weekStart, withTime } from './dates';
import { esc } from './dom';
import { nextTurn, type Plan, type Skip } from './habits';
import { canInstall, tapState } from './device';
import { wrappedCard } from './wrapped';
import { badgeWall, bests, earned, skipCard, unspent, upNext } from './habit-screens';
import { explorer, WHAT } from './export';
import { badge } from './icons';

import { dollars, perWeek, units, usd } from './money';
import { flags, type Currency, CURRENCIES, prefs } from './prefs';
import { between, buckets, consistency, deposits, finish, growth, opensAt, pace, pick, sum, weekStreak, type Filter, type Moment, type Sort } from './stats';
import type { Store, Vault } from './types';

export interface Scene { store: Store; moments: Moment[] | null; partial: boolean; signedIn: boolean; canSignIn: boolean; mail: boolean; plans: Plan[]; skips: Skip[]; ready(v: Vault): boolean; /** Only for people who joined with a passkey: whether they keep a copy. */ key?: 'kept' | 'unkept' | null }
const left = (v: Vault) => (v.target > v.saved ? v.target - v.saved : 0n);
const nameOf = (s: Scene) => (id: number) => s.store.vaults.find(v => v.id === id)?.name ?? 'A vault';
export const firstName = (): string => prefs.displayName.trim();

export function avatar(size = ''): string { return `<i class="ava a${prefs.avatar} ${size}" aria-hidden="true">${esc((firstName()[0] ?? 'B').toUpperCase())}</i>`; }
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const SHUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9.500c2 3 5.200 4.800 9 4.800s7-1.800 9-4.800M6 13l-1.800 2.600M18 13l1.800 2.600M10 14.500l-.6 3M14 14.500l.6 3"/></svg>';
export const eye = (): string => `<button type="button" class="eye" data-act="hide" aria-pressed="${prefs.hideBalance}" aria-label="Hide amounts">${prefs.hideBalance ? SHUT : EYE}</button>`;

/** Says where a vault stands, without telling anyone off. */
export function standing(v: Vault, ready: boolean): string {
  if (v.closed) return '<span class="pace done">Finished</span>';
  if (ready) return '<span class="pace done">Ready</span>';
  if (v.earlyAt) return '<span class="pace late">Opening early</span>';
  const p = pace(v);
  return p.state === 'behind' ? `<span class="pace late">${prefs.hideBalance ? 'A bit' : usd(p.by)} behind</span>` : `<span class="pace good">${{ reached: 'Goal reached', ahead: 'Ahead', 'on-track': 'On track' }[p.state]}</span>`;
}
const SIGN = (what: string) => `<div class="card sign"><h3>See ${what}</h3><p class="soft">Sign in to see it. It’s free and can’t move money.</p><button type="button" class="pill soft" data-act="sign">Sign in</button></div>`;
const RATES = () => (prefs.currency === 'USD' ? '' : `<p class="fine">${rateNote()} ${rateFor() ? '<a class="txt" href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a>' : ''}</p>`);
export function row(m: Moment, name: string): string {
  return `<div><span class="when">${full(m.at)}</span><b>${esc(name)}</b><span>${WHAT[m.type] ?? esc(m.type)}${m.amount === null ? '' : ` ${shown(m.amount)}`}${m.txHash ? ` <a class="txt" href="${explorer(m.txHash)}" target="_blank" rel="noopener" aria-label="See it on Stellar">See it</a>` : ''}</span></div>`;
}

/* Dashboard */
export const FILTERS: [Filter, string][] = [['all', 'All'], ['active', 'Active'], ['ready', 'Ready to open'], ['early', 'Opening early'], ['completed', 'Finished'], ['archived', 'Archived']];
const SORTS: [Sort, string][] = [['opens', 'Opening soonest'], ['balance', 'Most saved'], ['progress', 'Closest to goal'], ['created', 'Newest']];
export function dashboard(s: Scene, filter: Filter, sort: Sort, card: (v: Vault, first: boolean) => string): string {
  const { store } = s, open = store.vaults.filter(v => !v.closed), ready = open.filter(s.ready), locked = sum(open.map(v => ({ amount: v.saved }) as Moment)), free = sum(ready.map(v => ({ amount: v.saved }) as Moment));
  const hour = new Date().getHours(), hello = `Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}${firstName() ? `, ${esc(firstName())}` : ''}`, est = referenceAmount(locked);
  const next = open.filter(v => !s.ready(v)).toSorted((a, b) => opensAt(a) - opensAt(b))[0];
  const accessible = free + open.filter(v=>!s.ready(v)).reduce((n,v)=>n+takeable(v),0n);
  const strip = `<div class="strip balances">
    <div><span>Still locked</span><b>${balance(locked-accessible)}</b></div>
    <div><span>Available now</span><b>${balance(accessible)}</b></div>
    <div class="purse"><span>In wallet</span><b>${store.wallet === null ? 'Unavailable' : balance(store.wallet)}</b></div>
  </div>`;
  const list = pick(store.vaults, filter, sort, prefs.archived, s.ready), going = open.filter(v => !s.ready(v) && !v.earlyAt);
  const track = going.map(v => { const f = finish(v), by = f && f.getTime() <= v.openAt; return `<div>${badge(v.kind, 'sm')}<b>${esc(v.name)}</b>${standing(v, false)}<span>${left(v) ? `${prefs.hideBalance ? HIDDEN : usd(perWeek(left(v), daysUntil(v.openAt)))} a week${f ? `<small>${by ? 'At your pace, done by' : 'At your pace, done in'} ${by ? short(f) : f.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</small>` : ''}` : 'Nothing more needed'}</span></div>`; }).join('');
  const recent = s.moments?.slice(-5).toReversed() ?? [];
  return `<div class="hi"><span>${hello}</span><a class="txt" href="#explore">Explore</a>${eye()}</div>
    <div class="summary-panel"><p>Total in vaults</p><h1>${balance(locked)}</h1>
    ${est ? `<small>${est} in test USDC · ${prefs.currency} estimate</small>` : ''}
    ${strip}
    ${accessible>free ? '<small>Includes flexible or one-time emergency access. Review the rules before withdrawing.</small>' : ''}
    <div class="money-actions"><button class="pill dark" data-act="add-menu">Add money</button><button class="pill soft" data-act="fx-withdraw">Withdraw</button><button class="pill soft" data-act="transfer-menu">Transfer</button></div></div>
    ${ready.length ? `<a class="unlock-link" href="#vault-${ready[0]!.id}">${count(ready.length,'vault')} ready to open <b>${balance(free)} →</b></a>` : next ? `<a class="unlock-link" href="#vault-${next.id}">Next · ${esc(next.name)} <b>${short(opensAt(next))} →</b></a>` : ''}
    ${store.sample ? '<small class="sample-note">Sample balances · No real money</small>':''}
    <div class="top go vault-title"><h2>Your vaults</h2><a class="txt" href="#new">Start a vault</a></div>
    ${s.key === 'unkept' && store.vaults.length ? '<div class="card sign"><h3>Keep a copy of your key</h3><p class="soft">It’s your way back in if you ever lose your phone and its account. It takes a minute.</p><button type="button" class="pill soft" data-act="keep-copy">Keep a copy</button></div>' : ''}
    ${store.vaults.length ? `<div class="tools"><div class="chips" role="group" aria-label="Which vaults to show">${FILTERS.map(([k, t]) => `<button type="button" data-filter="${k}" aria-pressed="${k === filter}">${t}</button>`).join('')}</div><label class="sort"><span>Sort by</span><select data-sort>${SORTS.map(([k, t]) => `<option value="${k}" ${k === sort ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>` : ''}
    <div class="grid">${list.length ? list.map((v, i) => card(v, !i)).join('') : store.vaults.length ? '<div class="empty"><h2>None here.</h2><p>No vaults match this. Try “All”.</p></div>' : '<div class="empty"><h2>Nothing locked yet.</h2><p>Pick something you’re waiting for, choose the day, and put the first few dollars in.</p></div>'}<a class="v add" href="#new"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M26 16v20M16 26h20"/></svg>Start a vault</a></div>
    ${upNext(s, s.plans)}${track ? `<h2 class="sec">To stay on track</h2><div class="list pacing">${track}</div>` : ''}
${s.moments ? (deposits(s.moments).length ? '<div class="card chart"><div class="top"><h3>Deposits</h3><a class="txt" href="#insights">See more</a></div><div data-trend></div></div>' : '') : s.canSignIn && store.vaults.length ? SIGN('how your savings grow') : ''}
    ${recent.length ? `<div class="top sec"><h2>Lately</h2><a class="txt" href="#insights">See everything</a></div><div class="list log">${recent.map(m => row(m, nameOf(s)(m.vaultId))).join('')}</div>` : ''}${RATES()}`;
}

export function explore(s:Scene):string {
  return `<h1>Explore</h1><p class="lead">More ways to save</p>
    <div class="nudge discover"><a href="#founding"><b>Founding 100</b><span>Try the seven-day savings challenge</span></a><a href="#ideas"><b>Savings challenges</b><span>Challenges and ready-made plans</span></a><a href="#coach"><b>Savings coach</b><span>Ask the savings coach</span></a><a href="#groups"><b>Groups</b><span>Start or see a group</span></a><a href="#gifts"><b>Give someone a gift</b><span>Locked until their day</span></a>${wrappedCard(s)}</div>
    <button class="pill dark" data-act="skip">I didn’t spend it</button>${unspent(s.skips)}`;
}

export function friendsPage(s:Scene):string {
  const active=s.store.vaults.filter(v=>!v.closed);
  return `<h1>Friends</h1><p class="lead">Stay in touch while you save.</p>
    <div class="card social"><h3>Messages & requests</h3><p data-social-summary class="soft">${s.store.sample?'Join Breakday to message friends.':'Use a username to invite a friend. Only accepted friends can message you.'}</p>
    <button class="pill dark" data-act="${s.store.sample?'join':'open-chat'}">${s.store.sample?'Join Breakday':'Open chat'}</button></div>
    <a href="#groups" class="card social"><h3>Savings groups →</h3><p class="soft">Work towards a shared goal in separate vaults.</p></a>
    <div class="card social"><h3>Accountability friends</h3><p class="soft">Choose a vault to manage its support person. Chat friends don’t automatically receive vault alerts. Neither can move your money.</p>
    ${active.map(v=>`<a class="unlock-link" href="#vault-${v.id}">${esc(v.name)} →</a>`).join('')||'<a class="pill soft" href="#new">Start a vault</a>'}</div>`;
}

/* Insights */
export type Range = '7' | '30' | '90' | '365' | 'all' | 'custom';
export const RANGES: [Range, string][] = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', '1 year'], ['all', 'All time'], ['custom', 'Choose dates']];
export function window(range: Range, custom: [number, number], moments: Moment[]): [number, number] {
  const end = plus(today(), 1).getTime();
  if (range === 'custom') return [custom[0], plus(custom[1], 1).getTime()];
  if (range === 'all') return [today(new Date(Math.min(end - DAY, ...moments.map(m => m.at)))).getTime(), end];
  return [plus(end, -Number(range)).getTime(), end];
}
function heat(moments: Moment[]): string {
  const from = plus(weekStart(Date.now()), -17 * 7), days = new Map<string, bigint>();
  for (const m of deposits(moments)) if (m.at >= from.getTime()) days.set(iso(m.at), (days.get(iso(m.at)) ?? 0n) + m.amount!);
  const most = Math.max(1, ...[...days.values()].map(dollars));
  let cells = '';
  for (let i = 0; i < 18 * 7; i++) {
    const d = plus(from, i), n = days.get(iso(d)), later = d > today();
    cells += `<i class="h${n ? Math.max(1, Math.ceil(dollars(n) / most * 4)) : later ? 'x' : 0}" title="${full(d)}${later ? '' : `: ${n ? balance(n) : 'nothing'}`}"></i>`;
  }
  return `<div class="heat" role="img" aria-label="You put money in on ${count(days.size, 'day')} in the last 18 weeks">${cells}</div><div class="key"><span>${short(from)}</span><span>Less <i class="h0"></i><i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i> More</span><span>Now</span></div>`;
}
export function insights(s: Scene, range: Range, custom: [number, number], page: number, tab='Overview'): string {
  const top = `<h1>Insights</h1><p class="lead">${s.store.sample ? 'From the sample vaults' : 'From deposits confirmed on Stellar'}</p>`;
  if (!s.moments) return top + (s.canSignIn ? SIGN('your insights') : '<div class="card"><h3>Not available yet</h3><p class="soft">Your history will show here once our service is switched on.</p></div>');
  const all = s.moments, [from, to] = window(range, custom, all), some = between(all, from, to), paid = deposits(some), total = sum(paid), kept = consistency(all);
  const thisMonth = sum(between(deposits(all), monthStart(Date.now()).getTime(), Infinity)), lastMonth = sum(between(deposits(all), monthStart(Date.now(), 1).getTime(), monthStart(Date.now()).getTime()));
  const asked = some.filter(m => m.type === 'early_asked').length, cancelled = some.filter(m => m.type === 'early_cancelled').length, done = some.filter(m => m.type === 'opened').length;
  const by = s.store.vaults.map(v => ({ v, n: sum(paid.filter(m => m.vaultId === v.id)) })).filter(x => x.n > 0n).toSorted((a, b) => (a.n < b.n ? 1 : -1));
  const colors = ['#287afa','#8957ef','#00a88b','#ff963b','#ec5483','#33b7dc'];
  let offset = 0;
  const segments = by.map(({n},i)=>{
    const start = offset;
    offset += Number(n)/Number(total)*100;
    return colors[i%colors.length]+' '+start+'% '+offset+'%';
  });
  const goals = s.store.vaults.filter(v=>!v.closed && v.target>0n);
  const recent = sum(between(deposits(all), Date.now() - 90 * DAY, Infinity)), since = Math.min(90, Math.max(1, (Date.now() - Math.min(Date.now(), ...deposits(all).map(m => m.at))) / DAY)), ahead = since >= 14 ? units(Math.floor(dollars(recent) / since * 365)) : 0n;
  const rows = some.toReversed(), each = 20;
  const tabs=['Overview','Breakdown','Activity'];
  const goal=prefs.monthlyGoal ? BigInt(prefs.monthlyGoal) : 0n;
  return `${top}<div class="segments" role="group" aria-label="Insight sections">${tabs.map(t=>`<button data-insight="${t}" aria-pressed="${tab===t}">${t}</button>`).join('')}</div><div class="tools"><div class="chips" role="group" aria-label="Which dates to show">${RANGES.map(([k, t]) => `<button type="button" data-range="${k}" aria-pressed="${k === range}">${t}</button>`).join('')}</div></div>
    ${range === 'custom' ? `<div class="dates"><label>From<input class="type" type="date" data-from max="${iso(today())}" value="${iso(custom[0])}"></label><label>To<input class="type" type="date" data-to max="${iso(today())}" value="${iso(custom[1])}"></label></div>` : ''}
    ${s.partial ? '<p class="fine">Some older history may be missing, because Stellar’s public servers only keep it for a limited time.</p>' : ''}
    <div class="insight-part" ${tab==='Overview'?'':'hidden'}><div class="strip"><div><span>Put in</span><b>${balance(total)}</b><small>${count(paid.length, 'time')}</small></div><div><span>Usually</span><b>${paid.length ? balance(total / BigInt(paid.length)) : 'None'}</b><small>each time, on average</small></div><div><span>Vaults opened</span><b>${done}</b><small>${asked ? `Asked early ${count(asked, 'time')}${cancelled ? `, changed your mind ${count(cancelled, 'time')}` : ''}` : 'Never asked early'}</small></div><div><span>Weekly commitment</span><b>${kept === null ? 'None' : `${kept}%`}</b><small>of recent weeks had a deposit</small></div></div>
    <details class="card"><summary>How your weekly score works</summary><p>Each week with a deposit counts once, whatever the amount. We look back up to 12 weeks from today, starting no earlier than your first deposit. This week only counts once you save. Changing the date filter leaves this score unchanged.</p><p>Calculated on this device from available history. This measures saving frequency only. Withdrawals and cancellations never lower your score.</p></details>
    ${paid.length ? `<div class="two"><div class="card chart"><h3>Cumulative deposits</h3><div class="plot" data-plot="growth" tabindex="0"></div></div><div class="card chart"><h3>${to - from <= 31 * DAY ? 'Day by day' : to - from <= 190 * DAY ? 'Week by week' : 'Month by month'}</h3><div class="plot" data-plot="bars" tabindex="0"></div></div></div>` : '<div class="card"><h3>Nothing in these dates</h3><p class="soft">Try a longer time.</p></div>'}
    <div class="card"><h3>This month</h3><p>${balance(thisMonth)}${goal ? ` of ${balance(goal)}` : ''} · ${count(weekStreak(all),'week')} in a row</p><a class="txt" href="#profile">Monthly goal settings</a></div></div>
    <div class="insight-part" ${tab==='Breakdown'?'':'hidden'}><div class="two"><div class="card"><h3>Which days you save</h3>${heat(all)}</div><div class="card"><h3>Where it went</h3>${by.length ? `<div class="split-ring" style="background:conic-gradient(${segments.join(',')})"><span>${count(by.length,'vault')}</span></div>
    ${by.map(({v,n},i)=>`<div class="allocation"><i style="background:${colors[i%colors.length]}"></i><span>${esc(v.name)}</span><b>${balance(n)}</b></div>`).join('')}` : '<p class="soft">Nothing in these dates.</p>'}</div></div>
    ${goals.length ? `<div class="card"><h3>Current goals</h3><div class="goal-rings">${goals.map(v=>{
      const percent=Math.min(100,Number(v.saved*100n/v.target));
      return `<a href="#vault-${v.id}"><span style="--progress:${percent}%"><b>${percent}%</b></span>${esc(v.name)}</a>`;
    }).join('')}</div></div>` : ''}
    <div class="card chart month-bars"><h3>Monthly deposits</h3>${[lastMonth,thisMonth].map((amount,i)=>`<div class="top"><span>${i?'This month so far':'Last month'}</span><b>${balance(amount)}</b></div><div class="prog"><i style="width:${100*Number(amount)/Math.max(1,Number(lastMonth),Number(thisMonth))}%"></i></div>`).join('')}</div>
    <div class="two">${skipCard(s.skips, from, to)}${bests(all)}</div>
    ${ahead ? `<div class="card say2"><p>At your pace over the last ${since >= 90 ? 'three months' : count(Math.ceil(since), 'day')}, you’d put in about <b>${balance(ahead)}</b> over the next year.</p></div>` : ''}
    ${badgeWall(earned(s, s.skips))}
    </div><div class="insight-part" ${tab==='Activity'?'':'hidden'}><div class="top sec"><h2>Everything that happened</h2><div class="row"><button type="button" class="pill card2" data-act="csv" ${rows.length ? '' : 'disabled'}>Save as CSV</button><button type="button" class="pill card2" data-act="pdf" ${rows.length ? '' : 'disabled'}>Statement PDF</button></div></div>
    ${rows.length ? `<div class="list log">${rows.slice(0, page * each).map(m => row(m, nameOf(s)(m.vaultId))).join('')}</div>${rows.length > page * each ? '<button type="button" class="pill card2 big full" data-act="more">Show more</button>' : ''}` : '<p>No activity in this period.</p>'}</div>${RATES()}`;
}
export const plots = (s: Scene, from: number, to: number) => ({ growth: growth(between(s.moments ?? [], from, to), from, to), bars: buckets(s.moments ?? [], from, to) });

/* Notices: worked out from the vaults, so they are always true */
export interface Notice { at: number; text: string; href: string; kind: Vault['kind']; deposit?:boolean; urgent?:boolean }
export interface Letter { vaultId: number; text: string; at: number; from: string }
export function notices(s: Scene, letters: Letter[], now = Date.now()): Notice[] {
  const list: Notice[] = [], money = (n: bigint) => shown(n), since = now - 90 * DAY;
  const add = (v: Vault | undefined, at: number, text: string, flags:Partial<Pick<Notice,'urgent'|'deposit'>>={}) => { if (v && at <= now && at >= since) list.push({ at, text, href: `#vault-${v.id}`, kind: v.kind, ...flags }); };
  const find = (id: number) => s.store.vaults.find(v => v.id === id);
  for (const v of s.store.vaults.filter(x => !x.closed)) {
    const q = `“${v.name}”`;
    if (s.ready(v)) add(v, opensAt(v), `${q} is ready to open.`,{urgent:true});
    else if (v.earlyAt) add(v, Math.min(now, v.earlyAt - 2 * DAY), `You asked to open ${q} early. It opens on ${withTime(v.earlyAt)}, and you can still change your mind.`,{urgent:true});
    else if (v.openAt - now < DAY) add(v, v.openAt - DAY, `${q} opens tomorrow.`,{urgent:true});
    const p = s.ready(v) || v.earlyAt ? null : pace(v);
    if (p?.state === 'behind') add(v, Math.max(v.createdAt, weekStart(now).getTime()), `${q} is ${money(p.by)} behind its plan. A little extra each week brings it back.`);
  }
  let total = 0n;
  const inside = new Map<number, bigint>();
  for (const m of s.moments ?? []) {
    const v = find(m.vaultId), q = v ? `“${v.name}”` : 'a vault';
    if (m.type === 'deposited' && m.amount !== null) {
      add(v, m.at, `${money(m.amount)} went into ${q}.`,{deposit:true});
      const before = total, was = inside.get(m.vaultId) ?? 0n;
      total += m.amount;
      inside.set(m.vaultId, was + m.amount);
      for (const step of [100n, 500n, 1000n, 5000n, 10_000n]) if (before < step * 10_000_000n && total >= step * 10_000_000n) add(v, m.at + 1, `You’ve put away ${prefs.hideBalance ? 'a new milestone' : `$${step.toLocaleString('en')}`} in total.`);
      if (v && was < v.target && was + m.amount >= v.target) add(v, m.at + 2, `${q} reached its goal.`);
    }
    if (m.type === 'opened') add(v, m.at, `You opened ${q}. ${m.amount === null ? 'The money' : money(m.amount)} went back to your wallet.`);
    if (m.type === 'taken' && m.amount !== null) add(v, m.at, `You took ${money(m.amount)} out of ${q}.`);
    if (m.type === 'contributed' && m.amount !== null) add(v, m.at, `${v?.giver ? 'Your gift is here.' : 'Someone added'} ${money(m.amount)}${v?.giver ? ' is' : ' to'} ${v?.giver ? `in ${q}` : q}.`);
    if (m.type === 'early_cancelled') add(v, m.at, `You kept ${q} shut.`);
  }
  for (const p of s.plans) {
    const v = find(p.vaultId), next = nextTurn(p, s.moments ?? [], now);
    if (!v || v.closed || s.ready(v) || p.paused || next.at > today(new Date(now))) continue;
    add(v, next.at.getTime(), `Your plan says ${shown(next.amount)} for “${v.name}”.${s.store.wallet !== null && s.store.wallet < next.amount ? ' Your wallet doesn’t have enough for it yet.' : ''}`);
  }
  for (const l of letters) add(find(l.vaultId), l.at, `${l.from} wrote: “${l.text}”`);
  return list.toSorted((a, b) => b.at - a.at).slice(0, 60);
}
export function inbox(list: Notice[], s: Scene): string {
  const seen = prefs.noticesSeenAt * 1000;
  const todayAt=today().getTime(), yesterday=plus(today(),-1).getTime();
  const groups=new Map<string,Notice[]>();
  const cutoff=s.store.sample?list.slice(0,8):list;
  for(const item of cutoff){
    const title=item.urgent?'Needs attention':item.at>=todayAt?'Today':item.at>=yesterday?'Yesterday':full(item.at);
    if(!groups.has(title))groups.set(title,[]);
    groups.get(title)!.push(item);
  }
  const row=(n:Notice)=>`<a href="${n.href}" class="${!s.store.sample && n.at>seen?'new':''}">${badge(n.kind,'sm')}<span>${esc(n.text)}<small>${withTime(n.at)}</small></span></a>`;
  return `<h1>Notifications</h1><p class="lead">${s.store.sample?'Recent sample activity':'About your vaults'}</p>
    ${!s.store.sample&&list.some(n=>n.at>seen)?'<button class="pill soft" data-act="mark-read">Mark all as read</button>':''}
    ${list.length ? [...groups].sort(([a],[b])=>Number(b==='Needs attention')-Number(a==='Needs attention')).map(([title,items])=>{
      const deposits=items.filter(n=>n.deposit);
      return `<h2>${esc(title)}</h2><div class="list inbox">${items.filter(n=>!n.deposit).map(row).join('')}${deposits.length>1?`<details><summary>${deposits.length} deposits</summary>${deposits.map(row).join('')}</details>`:deposits.map(row).join('')}</div>`;
    }).join('') : '<div class="card"><h3>All quiet</h3><p>Vault updates will appear here.</p></div>'}
    <button class="pill soft" data-act="history">See all activity</button>`;

}

/* Profile */
const select = (name: string, options: [string, string][], now: string) => `<select data-pref="${name}">${options.map(([k, t]) => `<option value="${esc(k)}" ${k === now ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const toggle = (name: string, on: boolean, title: string, text: string) => `<label class="tog"><span><b>${title}</b><small>${text}</small></span><input type="checkbox" data-pref="${name}" ${on ? 'checked' : ''}></label>`;
const hour = (n: number) => `${n % 12 || 12} ${n < 12 ? 'am' : 'pm'}`;
/** What this device can do about notifications, in one sentence and at most one button. */
function tapCard(s: Scene): string {
  const t = tapState(), say = {
    none: 'This browser can’t show them.', install: 'On an iPhone or iPad, add Breakday to your Home Screen first. Then open it from there and come back here.',
    blocked: 'You’ve blocked them for Breakday. You can allow them again in this browser’s settings.', on: 'On for this device. They never show amounts.', off: 'Off for this device. They never show amounts.',
  }[t];
  if (!s.canSignIn && t !== 'install') return '<div class="card set"><h3>Notifications</h3><p class="soft">They work with real vaults. This is the sample.</p></div>';
  return `<div class="card set"><h3>Notifications</h3><p class="soft">${say}</p>${t === 'on' ? '<button type="button" class="pill soft" data-act="taps-off">Turn off</button>' : t === 'off' ? '<button type="button" class="pill dark" data-act="taps-on">Turn on</button>' : t === 'install' ? '<button type="button" class="pill soft" data-act="install">Show me how</button>' : ''}</div>`;
}
const appCard = () => (canInstall() ? '<div class="card set"><h3>Put Breakday on your phone</h3><p class="soft">It gets its own icon, opens full screen, and shows your vaults without internet.</p><button type="button" class="pill dark" data-act="install">Add it</button></div>' : '');
export function profile(s: Scene, me: Me | null): string {
  const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [], zone = prefs.timezone, a = s.store.address, q = prefs.notify.quiet, hours = Array.from({ length: 24 }, (_, i) => [String(i), hour(i)] as [string, string]);
  const row = (key: string, title: string, color: string, path: string, value = '') =>
    `<details data-panel="${key}"><summary><i style="background:${color}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></i>${title}<small>${esc(value)}</small></summary><div class="set">`;
  const end = '</div></details>';

  return `<div class="profile-menu">
    <div class="me"><button type="button" data-act="profile-photo" class="photo-camera" aria-label="Edit profile picture"><span data-profile-face>${avatar('big')}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/></svg></button><div><h1>${esc(firstName()) || 'You'}</h1><span data-handle></span><p class="lead">${s.signedIn ? 'Saved to your account' : 'Saved on this device'}</p></div></div>
    <h2>Account</h2><div class="panel-group">
    ${row('edit','Edit profile','#407aff','M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0')}<button type="button" class="pill soft full" data-act="profile-photo">Edit profile picture</button><label>What should we call you?<input class="type" data-pref="displayName" maxlength="40" autocomplete="given-name" value="${esc(prefs.displayName)}" placeholder="Your first name"></label>
      <div class="faces" role="group" aria-label="Your colour">${Array.from({ length: 12 }, (_, i) => `<button type="button" class="ava a${i}" data-face="${i}" aria-pressed="${i === prefs.avatar}" aria-label="Colour ${i + 1}"></button>`).join('')}</div>
      ${end}
    ${row('wallet','Wallet','#282935','M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12q0 2 2 2h15V8M20 12h-5v4h5',s.store.sample ? 'Sample' : 'Testnet')}${a ? `<p class="soft addr">${esc(a)}</p><div class="row"><button type="button" class="pill dark" data-act="money-in">Receive</button><button type="button" class="pill dark" data-act="money-out">Send</button><button type="button" class="pill soft" data-act="copy">Copy address</button><a class="pill soft" href="https://stellar.expert/explorer/testnet/account/${esc(a)}" target="_blank" rel="noopener">See it on Stellar</a></div>` : '<p class="soft">You’re looking at sample vaults. Nothing here is real.</p><button type="button" class="pill dark" data-act="join">Join Breakday</button>'}${end}
    ${row('security','Account & security','#116b65','M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6')}
    <h3>Wallet recovery</h3><p class="soft">${s.key?'Keep your passkey and a private backup of your key. Breakday cannot replace either.':'Use your wallet provider’s recovery process. Never share your secret key or recovery words.'}</p>
    ${a&&s.key ? `<button class="pill soft" data-act="keep-copy">${s.key==='kept'?'See my key again':'Keep a copy of my key'}</button>`:''}
    <a href="#friends" class="txt">Manage friends &amp; requests</a>${end}</div>
    <h2>Preferences</h2><div class="panel-group">
    ${row('goal','Monthly goal','#108767','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 12l8-8',prefs.hideBalance || !prefs.monthlyGoal ? '' : usd(BigInt(prefs.monthlyGoal)))}<label>Goal for each month, in dollars<input class="type" data-pref="monthlyGoal" inputmode="decimal" autocomplete="off" value="${prefs.monthlyGoal ? usd(BigInt(prefs.monthlyGoal)).slice(1) : ''}" placeholder="No goal"></label>${end}
    ${row('display','Display & currency','#087fc6','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',flags[prefs.currency]+' '+prefs.currency)}<label>Display balances in${select('currency', Object.entries(CURRENCIES).map(([k, t]) => [k, flags[k as Currency] + ' ' + (k === 'USD' ? 'Dollars only (USD)' : `${t} (${k})`)]), prefs.currency)}</label>${prefs.currency === 'USD' ? '' : `<p class="fine">${rateFor() ? `$1 is about ${esc(local(10_000_000n))}. ` : ''}${rateNote()} <a class="txt" href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a></p>`}
      <label>Light or dark${select('theme', [['auto', 'Same as this device'], ['light', 'Light'], ['dark', 'Dark']], prefs.theme)}</label>
      <label>Your time zone${select('timezone', [...new Set([zone, ...zones])].map(z => [z, z.replace(/_/g, ' ')]), zone)}</label>${toggle('hideBalance', prefs.hideBalance, 'Hide amounts', 'Good for buses and busy rooms')}${end}
    ${row('alerts','Notifications','#e94254','M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 2 4 0M12 3V2')}${tapCard(s)}${!s.mail ? '' : s.canSignIn ? (me?.email ? `<p class="soft">${me.emailVerified ? `We write to ${esc(me.email)}.` : `Press the link we sent to ${esc(me.email)} to turn emails on.`}</p>` : '<p class="soft">Off. Add your email to turn them on.</p>') : '<p class="soft">Emails work with real vaults. This is the sample.</p>'}
      ${toggle('before', prefs.notify.before, 'The day before a vault opens', '')}${toggle('day', prefs.notify.day, 'The day a vault opens', '')}${toggle('messages', prefs.notify.messages, 'When your friend writes', '')}${toggle('plans', prefs.notify.plans, 'When a saving plan is due', '')}${toggle('added', prefs.notify.added, 'When someone adds money', 'Notifications only')}${s.mail ? toggle('receipts', prefs.notify.receipts, 'A receipt each time you save', 'Email only. It shows the amount') : ''}
      ${toggle('quiet', !!q, 'Quiet hours', 'We wait until they end')}${q ? `<div class="dates"><label>From${select('quietFrom', hours, String(q.from))}</label><label>Until${select('quietTo', hours, String(q.to))}</label></div>` : ''}
      ${s.canSignIn && s.mail ? `<button type="button" class="pill soft" data-act="mail">${me?.email ? 'Change or stop emails' : 'Add your email'}</button>` : ''}${end}</div>
    <h2>Privacy & support</h2><div class="panel-group">
    ${row('privacy','Privacy & data','#62677b','M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6')}<p class="soft">If you join Founding 100, we keep your enrollment, referral and feedback. We keep your settings, your email, your friends’ names and emails, and their messages. Chat also stores your username, picture, friendships, messages, reactions and reports. Removing a chat clears both histories. Reported messages may remain for review. You can erase those any time. What’s on Stellar, like a vault’s name, dates and deposits, is public and stays there for good.</p><div class="row"><button class="pill soft" data-act="history">Save your history</button></div><div class="danger">${s.signedIn ? '<button type="button" class="pill soft" data-act="erase">Erase what you hold about me</button>' : '<button type="button" class="pill soft" data-act="reset">Clear settings on this device</button>'}</div>${end}
    ${row('help','Help & support','#e47c19','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3l-1 1v1M12 17v.1')}<div class="row"><button type="button" class="pill soft" data-act="tour">How it works</button><a class="pill soft" href="mailto:hello@usedaybreak.org">Write to us</a></div><p class="soft">Never send anyone your wallet’s secret words, including us.</p>${end}</div>
    <details class="fine"><summary>Network and contracts</summary>Stellar Testnet · Test funds only<br>New vaults<br><code style="overflow-wrap:anywhere">${esc(config.vaultsId)}</code><br>Original vaults<br><code style="overflow-wrap:anywhere">${esc(config.contractId)}</code><br><a href="/judge/">Explore saving rules</a> · <a href="/proof.html">Verify a payout</a></details>
    <p class="fine">Breakday · v0.1.0 · Stellar Testnet<br>Test funds only. On-chain records are public and permanent. <a class="txt" href="mailto:hello@usedaybreak.org?subject=Privacy">Privacy questions</a></p>
    ${a ? `<button class="pill soft full" data-act="out">${s.key?'Leave this device':'Disconnect'}</button>`:''}
    <a class="found-link"  href="#founding">Founding 100 · Challenge & feedback →</a>${appCard()}</div>`;
}
