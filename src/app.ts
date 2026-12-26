import './style.css';
import { DAY, count, daysUntil, fromIso, full, iso, nextDate, plus, short, today, untilText, withTime } from './dates';
import { $, ask, calm, clamp, esc, hold, phone, say } from './dom';
import { planned, scrub, showHome, startHome } from './home';
import { badge } from './icons';
import { BASE, hang, lead, lens, nudge, now, repaint, startLight, want, type Look } from './light';
import { dollars, parseUsd, perWeek, units, usd } from './money';
import { SampleStore } from './sample';
import { KIND_ORDER, Shown, type Kind, type Store, type Vault } from './types';
import { connect, hasVarial, restore, type Wallet, type WalletName } from './wallet';

const KINDS: Record<Kind, { name: string; noun: string; target: number; hue: [number, number]; open: () => Date }> = {
  rent: { name: 'Rent', noun: 'rent', target: 900, hue: [0, 0.3], open: () => nextDate(7, 31) },
  school: { name: 'School fees', noun: 'school fees', target: 600, hue: [0.7, 1], open: () => nextDate(8, 6) },
  december: { name: 'December', noun: 'December', target: 400, hue: [0.25, 0.55], open: () => nextDate(11, 15) },
  laptop: { name: 'New laptop', noun: 'a new laptop', target: 700, hue: [0.5, 0.85], open: () => plus(today(), 91) },
  other: { name: 'Something else', noun: 'it', target: 300, hue: [0, 1], open: () => plus(today(), 91) },
};
const PRESETS = [5, 10, 25, 50];
/** Stellar's clock can run a few seconds behind ours. */
const CLOCK_SLACK = 6000;
const NAME_BYTES = 32;

/** Everything to do with Stellar loads only once a wallet is involved, so the first page stays quick. */
const onChain = async (wallet: Wallet): Promise<Store> => new (await import('./chain')).ChainStore(wallet);

let store: Store = new SampleStore();
let loaded = true, failed = false, busy = false, opened: { id: number; amount: bigint } | null = null;

/* What is true about a vault right now */
const opensAt = (v: Vault) => Math.min(v.openAt, v.earlyAt ?? Infinity);
const isReady = (v: Vault) => !v.closed && Date.now() >= opensAt(v) + (store.sample ? 0 : CLOCK_SLACK);
const share = (v: Vault) => clamp(dollars(v.saved) / dollars(v.target));
const left = (v: Vault) => (v.target > v.saved ? v.target - v.saved : 0n);
const waited = (v: Vault) => (isReady(v) ? 1 : clamp((Date.now() - v.createdAt) / Math.max(DAY, opensAt(v) - v.createdAt), 0.01, 1));
const look = (v: Vault): Look => {
  const [hueA, hueB] = KINDS[v.kind].hue, f = share(v);
  return { ...BASE, R: 0.245, cy: 0.115, glow: 0.18 + 0.95 * f, spread: 0.1 + 0.55 * f, ticks: 1, lit: waited(v), hueA, hueB, flare: isReady(v) ? 0.55 : 0 };
};

/** Runs something that needs the wallet. Only one at a time, and every failure is explained. */
async function run<T>(waiting: string, job: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  if (busy) return { ok: false };
  busy = true;
  document.body.classList.add('busy');
  if (!store.sample) say(waiting, 120_000);
  try {
    const value = await job();
    if (!store.sample) $('#toast').classList.remove('on');
    return { ok: true, value };
  } catch (error) {
    if (!(error instanceof Shown)) console.error(error);
    say(error instanceof Shown ? error.message : 'We couldn’t reach Stellar. Check your connection and try again.', 7000);
    if (!store.sample) store.refresh().catch(() => {});
    return { ok: false };
  } finally {
    busy = false;
    document.body.classList.remove('busy');
  }
}
const APPROVE = 'Approve it in your wallet, then give it a few seconds.';

/* Wallet */
const SAVED = 'breakday-wallet';
const remember = (w: { name: WalletName; address: string } | null) => {
  try { if (w) localStorage.setItem(SAVED, JSON.stringify({ name: w.name, address: w.address })); else localStorage.removeItem(SAVED); } catch { /* private mode */ }
};
async function load(): Promise<void> {
  loaded = failed = false;
  try { await store.refresh(); loaded = true; } catch (error) { failed = true; console.error(error); say('We couldn’t reach Stellar. Check your connection and try again.', 7000); }
  route();
}
/** Looking for the extension can take a couple of seconds, so it starts before anyone asks. */
let looking: Promise<boolean> | undefined;
const findVarial = () => (looking ??= hasVarial());
async function join(): Promise<boolean> {
  const varial = await findVarial();
  const choice = await ask(`<h2>Connect a wallet</h2><p>Your wallet holds your money and approves every step. We never see its secret key.</p><div class="st">
    ${varial ? '<button class="pill dark big full" data-x="varial">Varial</button>' : ''}<button class="pill ${varial ? 'soft' : 'dark'} big full" data-x="albedo">Albedo, works in any browser</button>
    <button class="pill soft big full" data-x="sample">Just look around</button></div><small>${varial ? '' : 'Use Freighter? It’s called Varial now. <a class="txt" href="https://varialwallet.com" target="_blank" rel="noopener">Get it here</a>, then refresh. '}Test money only. Never use a wallet that holds real money you can’t lose.</small>`);
  if (choice === 'sample') { location.hash = '#vaults'; return false; }
  if (choice !== 'varial' && choice !== 'albedo') return false;
  const r = await run('Waiting for your wallet.', () => connect(choice));
  $('#toast').classList.remove('on');
  if (!r.ok) return false;
  store = await onChain(r.value);
  remember(r.value);
  await load();
  return loaded;
}
/** Makes sure there is a connected wallet with test USDC in it. */
async function ready(): Promise<boolean> {
  if (store.sample && !(await join())) return false;
  if (store.state === 'ready' && store.wallet > 0n) return true;
  const choice = await ask(`<h2>Get test money</h2><p>Your wallet has no test USDC yet. We’ll set it up and swap some free test money for 50 test USDC.</p><div class="st"><button class="pill dark big full" data-x="get" autofocus>Get 50 test USDC</button><button class="pill soft big full" data-x="no">Not now</button></div><small>It isn’t real money and can’t be spent anywhere.</small>`);
  if (choice !== 'get') return false;
  const r = await run(APPROVE, () => store.getTestMoney());
  if (r.ok) say(`You have ${usd(store.wallet)} to save`);
  bar();
  return r.ok;
}
function bar(): void {
  $('#nav-wallet').textContent = store.sample ? 'Connect' : loaded ? usd(store.wallet) : '…';
  $('#nav-wallet').setAttribute('aria-label', store.sample ? 'Connect a wallet' : 'Your wallet');
  $('#chip').textContent = store.sample && view !== 'home' ? 'Sample' : 'Testnet';
}
$('#nav-wallet').addEventListener('click', async () => {
  if (store.sample) { if (await join()) location.hash = '#vaults'; return; }
  const a = store.address!;
  const choice = await ask(`<h2>${usd(store.wallet)}</h2><p>Test USDC in your wallet, ready to save.</p><p class="soft" title="${esc(a)}">${esc(a.slice(0, 6))}…${esc(a.slice(-6))}</p><div class="st"><button class="pill dark big full" data-x="ok" autofocus>Done</button>${store.wallet < units(5) ? '<button class="pill soft big full" data-x="get">Get test money</button>' : ''}<button class="pill soft big full" data-x="out">Disconnect</button></div>`);
  if (choice === 'get') { const r = await run(APPROVE, () => store.getTestMoney()); if (r.ok) { say(`You have ${usd(store.wallet)} to save`); route(); } }
  if (choice === 'out') { remember(null); store = new SampleStore(); loaded = true; location.hash = '#home'; route(); }
});

/* Your vaults */
const WAIT = '<div class="wait"><span class="spin"></span><p>Reading your vaults from Stellar</p></div>';
const RETRY = '<div class="wait"><p>We couldn’t read your vaults. They’re safe on Stellar.</p><button class="pill dark big" data-retry>Try again</button></div>';
function list(): void {
  const el = $('#v-vaults');
  if (!loaded) { el.innerHTML = failed ? RETRY : WAIT; return; }
  const open = store.vaults.filter(v => !v.closed).sort((a, b) => opensAt(a) - opensAt(b)), done = store.vaults.filter(v => v.closed);
  const sum = open.reduce((a, v) => a + v.saved, 0n), behind = open.filter(v => !isReady(v) && !v.earlyAt && left(v) > 0n);
  const card = (v: Vault, i: number) => `<a class="v${i ? '' : ' wide'}" href="#vault-${v.id}"><canvas data-id="${v.id}" aria-hidden="true"></canvas><div class="c"><b>${usd(v.saved)}</b><span>of ${usd(v.target)}</span></div><div class="b"><div><h2>${esc(v.name)}</h2>${badge(v.kind, i ? '' : 'xl')}<p>${isReady(v) ? 'Ready to open' : `Opens ${untilText(opensAt(v))}`}</p></div>${i || !isReady(v) ? '' : '<span class="pill white">Open it</span>'}</div></a>`;
  const empty = '<div class="empty"><h2>Nothing locked yet.</h2><p>Pick something you’re waiting for, choose the day, and put the first few dollars in.</p></div>';
  el.innerHTML = `<h1>${usd(sum)}</h1><p class="lead">${store.sample ? 'locked away in sample vaults' : 'locked away'}</p><div class="grid">${open.length ? open.map(card).join('') : empty}<a class="v add" href="#new"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M26 16v20M16 26h20"/></svg>Start a vault</a></div>`
    + (behind.length ? `<h2 class="sec">To stay on track this week</h2><div class="list">${behind.map(v => `<div>${badge(v.kind, 'sm')}<b>${esc(v.name)}</b><span>${usd(perWeek(left(v), daysUntil(v.openAt)))}</span></div>`).join('')}</div>` : '')
    + (done.length ? `<h2 class="sec">Opened</h2><div class="list">${done.map(v => `<div>${badge(v.kind, 'sm')}<b>${esc(v.name)}</b><span>${usd(v.saved)}</span></div>`).join('')}</div>` : '');
  for (const canvas of el.querySelectorAll('canvas')) {
    const o = look(store.vaults.find(v => v.id === Number(canvas.dataset.id))!);
    if (canvas.closest('.wide') && !phone()) Object.assign(o, { cx: 0.208 * Math.max(1, canvas.clientWidth / Math.max(1, canvas.clientHeight)), cy: 0, R: 0.3 });
    lens(canvas, o, { ...o, glow: 0.02, spread: 0.02, lit: 0 });
  }
}
$('#v-vaults').addEventListener('click', e => { if ((e.target as Element).closest('[data-retry]')) void load(); });

/* One vault */
let amount = units(5), typed = '';
const CY = () => (innerWidth <= 900 ? 0.06 : 0.05);
const place = (el: HTMLElement, cy: number, box: HTMLElement) => { const r = box.getBoundingClientRect(); el.style.top = 50 - cy * 100 * Math.min(r.width, r.height) / r.height + '%'; };
const current = () => store.vaults.find(v => `#vault-${v.id}` === location.hash);
const pose = (v: Vault): Look => ({ ...look(v), R: innerWidth <= 900 ? 0.33 : 0.27, cy: CY(), flare: isReady(v) ? 0.8 : 0 });

function vault(): void {
  const mid = $('#vault-mid'), low = $('#vault-low'), side = $('#vault-side');
  $('#v-vault').classList.remove('lit');
  if (!loaded) { mid.innerHTML = low.innerHTML = ''; side.innerHTML = failed ? RETRY : WAIT; lead({ R: 0.27, cy: CY(), glow: 0.2, spread: 0.2 }); return; }
  const v = current();
  if (!v) { location.hash = '#vaults'; return; }
  const day = isReady(v), gone = opened?.id === v.id;
  place(mid, CY(), $('#sky-vault'));
  mid.style.opacity = '1';
  if (v.closed) {
    $('#v-vault').classList.add('lit');
    mid.innerHTML = '';
    low.innerHTML = `<h2>${usd(v.saved)} ${gone ? 'is yours.' : 'was yours.'}</h2><p>${gone ? 'It’s back in your wallet.' : 'You opened this vault and took the money out.'}</p><div class="row"><a class="pill white big" href="#new">Save for something else</a><a class="pill glass big" href="#vaults">Your vaults</a></div>`;
    lead({ R: 0.5, cy: 0.1, glow: 2, spread: 1.2, blade: 1, iris: 1, flood: 1 }, 3);
    side.innerHTML = log(v) || facts(v);
    return;
  }
  mid.innerHTML = `<b>${usd(v.saved)}</b><span>${day ? 'The day has come' : `opens ${untilText(opensAt(v))}`}</span>`;
  low.innerHTML = day ? '<button class="hold" id="open-it" type="button"><i></i><span>Hold to open</span></button>' : '';
  lead(pose(v), 5);
  const f = share(v) * 100;
  const head = `<div class="card"><h1>${esc(v.name)}</h1>${badge(v.kind, 'lg')}<div class="prog" role="img" aria-label="${Math.floor(f)}% saved"><i style="width:${f}%;--w:${1e4 / Math.max(f, 1)}%"></i></div><p class="soft">${left(v) ? `${usd(left(v))} to go, out of ${usd(v.target)}` : `You reached ${usd(v.target)}`}</p></div>`;
  const short = amount > store.wallet;
  const add = `<div class="card"><h3>Add money</h3><div class="amts" role="group" aria-label="How much to add">${PRESETS.map(a => `<button type="button" data-amt="${a}" aria-pressed="${!typed && units(a) === amount}">$${a}</button>`).join('')}</div><input class="type" id="v-amt" inputmode="decimal" autocomplete="off" aria-label="Or type an amount in dollars" placeholder="Or type an amount" value="${esc(typed)}"><button class="pill dark big full" data-do="add" ${short ? 'disabled' : ''}>${addText()}</button></div>`;
  const early = v.earlyAt && !day ? `<div class="card"><h3>Opens early, ${esc(withTime(v.earlyAt))}</h3><p class="soft">You can still change your mind.</p><button class="pill dark" style="margin-top:14px" data-do="undo">Keep it shut</button></div>` : '';
  side.innerHTML = head + (day ? `<div class="card"><h3>${v.earlyAt && v.openAt > Date.now() ? 'Your wait is over' : 'You made it'}</h3><p class="soft">Press and hold “Hold to open”. All ${usd(v.saved)} goes straight to your wallet.</p></div>` : early + add + facts(v)) + log(v)
    + (day || v.earlyAt ? '' : '<button class="pill soft big full" data-do="early" style="background:var(--card)">Ask to open it early</button>')
    + (store.sample && !day ? `<p class="demo">Only in the sample: <button data-do="skip">${v.earlyAt ? 'skip the two days' : 'skip to the day'}</button></p>` : '');
  if (day) hold($('#open-it'), p => {
    nudge({ blade: Math.min(1, p * 4), iris: p * 0.42, flare: 0.8 + p * 0.4, glow: look(v).glow + p * 0.6, R: pose(v).R * (1 + p * 0.12) }, 14);
    mid.style.opacity = String(1 - clamp(p * 5));
  }, async () => {
    const r = await run(APPROVE, () => store.open(v.id));
    if (r.ok) { opened = { id: v.id, amount: r.value }; scrollTo({ top: 0, behavior: 'smooth' }); }
    bar();
    vault();
  });
}
const addText = () => (amount > store.wallet ? 'Not enough in your wallet' : `Add ${usd(amount)}`);
const facts = (v: Vault) => `<div class="card"><dl><div><dt>${v.closed ? 'Date you chose' : 'Opens'}</dt><dd>${full(v.openAt)}</dd></div>${left(v) && !v.closed ? `<div><dt>To get there</dt><dd>${usd(perWeek(left(v), daysUntil(v.openAt)))} a week</dd></div>` : ''}<div><dt>Started</dt><dd>${full(v.createdAt)}</dd></div>${v.friend ? `<div><dt>Friend</dt><dd>${esc(v.friend)}</dd></div>` : ''}</dl></div>`;
function log(v: Vault): string {
  if (!v.log) return '';
  const older = v.log.slice(4).reduce((a, x) => a + x.amount, 0n);
  return `<div class="card"><h3>What you put in</h3><dl>${v.log.slice(0, 4).map(x => `<div><dt>${full(x.at)}</dt><dd>${usd(x.amount)}</dd></div>`).join('')}${older ? `<div><dt>Before that</dt><dd>${usd(older)}</dd></div>` : ''}</dl></div>`;
}
$('#vault-side').addEventListener('input', e => {
  const field = e.target as HTMLInputElement;
  if (field.id !== 'v-amt') return;
  typed = field.value;
  const value = parseUsd(typed), button = $<HTMLButtonElement>('#vault-side [data-do=add]');
  if (value) amount = value;
  button.disabled = !value || value > store.wallet;
  button.textContent = value ? addText() : typed.trim() ? 'Type an amount like 12.50' : 'Add money';
  for (const b of document.querySelectorAll('#vault-side [data-amt]')) b.setAttribute('aria-pressed', 'false');
});
let rain = 0;
$('#vault-side').addEventListener('click', async e => {
  const el = e.target as Element, v = current(), preset = el.closest<HTMLElement>('[data-amt]'), action = el.closest<HTMLElement>('[data-do]')?.dataset.do;
  if (el.closest('[data-retry]')) return void load();
  if (!v || busy) return;
  if (preset) { typed = ''; amount = units(Number(preset.dataset.amt)); vault(); $(`#vault-side [data-amt="${preset.dataset.amt}"]`).focus({ preventScroll: true }); }
  if (action === 'add') {
    const sum = amount, r = await run(APPROVE, () => store.deposit(v.id, sum));
    bar();
    vault();
    if (!r.ok) return;
    typed = '';
    vault();
    say(`${usd(sum)} is in`);
    want.stream = now.stream = 1;
    clearTimeout(rain);
    rain = window.setTimeout(() => { want.stream = 0; }, 1500);
    const logo = $('.logo');
    logo.classList.remove('fed');
    void logo.offsetWidth;
    logo.classList.add('fed');
  }
  if (action === 'undo') { const r = await run(APPROVE, () => store.cancelEarly(v.id)); vault(); if (r.ok) say('Good. It stays shut.'); }
  if (action === 'skip' && store instanceof SampleStore) { store.skip(v.id); vault(); scrollTo({ top: 0, behavior: 'smooth' }); }
  if (action === 'early') {
    const at = Math.min(Date.now() + 2 * DAY, v.openAt);
    const choice = await ask(`<h2>Open it early?</h2><p>It would open on ${esc(withTime(at))}${at < v.openAt ? ', two days from now' : ''}. You can change your mind until then.</p><div class="st"><button class="pill dark big full" data-x="no" autofocus>Leave it shut</button><button class="pill soft big full" data-x="yes">Ask to open it</button></div>`);
    if (choice !== 'yes') return;
    const r = await run(APPROVE, () => store.askEarly(v.id));
    vault();
    if (r.ok) { say('Asked. It opens in two days unless you change your mind.'); scrollTo({ top: 0, behavior: 'smooth' }); }
  }
});

/* Start a vault: one question at a time, and the ring is the control */
interface Draft { step: number; kind: Kind; name: string; target: number; open: Date; friend: string; first: bigint; planned: boolean }
const blank = (): Draft => ({ step: 0, kind: 'rent', name: '', target: KINDS.rent.target, open: KINDS.rent.open(), friend: '', first: units(5), planned: false });
let draft = blank();
type Step = 'kind' | 'target' | 'date' | 'friend' | 'lock';
/** The friend's part needs the backend, so for now it is only in the sample. */
const steps = (): Step[] => (store.sample ? ['kind', 'target', 'date', 'friend', 'lock'] : ['kind', 'target', 'date', 'lock']);
const step = (): Step => steps()[Math.min(draft.step, steps().length - 1)]!;
const draftName = () => (draft.kind === 'other' ? draft.name.trim() : KINDS[draft.kind].name);
const spot = () => (phone() ? { R: 0.33, cy: 0.42 } : { R: 0.195, cy: 0.172 });
const daysAway = () => daysUntil(draft.open.getTime());

function poseDraft(): void {
  const [hueA, hueB] = KINDS[draft.kind].hue, g = Math.sqrt(draft.target / 2000);
  const looks: Record<Step, Partial<Look>> = {
    kind: { glow: 0.7, spread: 0.5 },
    target: { glow: 0.2 + g, spread: 0.1 + g * 0.75 },
    date: { glow: 0.4, spread: 0.2, ticks: 1, lit: clamp(daysAway() / 365) },
    friend: { glow: 0.5, spread: 0.35, moon: draft.friend.trim() ? 1 : 0.35 },
    lock: { glow: 0.35, spread: 0.25, blade: 1, iris: 0.5 },
  };
  lead({ ...spot(), hueA, hueB, ...looks[step()] }, 6);
}
function middle(): void {
  const d = draft;
  $('#new-mid').innerHTML = {
    kind: () => `<b class="s">${esc(draftName() || 'Name it')}</b>${badge(d.kind, 'xl')}`,
    target: () => `<b>${usd(units(d.target))}</b>`,
    date: () => `<b class="s">${short(d.open)}</b><span>${count(daysAway(), 'day')} away</span>`,
    friend: () => `<b class="s">${esc(d.friend.trim() || 'Who?')}</b>`,
    lock: () => '',
  }[step()]();
}
function start(focus?: string): void {
  const d = draft, s = step(), low = $('#new-low'), all = steps(), at = all.indexOf(s);
  place($('#new-mid'), spot().cy, $('#sky-new'));
  document.querySelector('.dial')?.remove();
  middle();
  const pressed = (on: boolean) => `aria-pressed="${on}"`;
  const [question, body] = {
    kind: () => ['What’s it for?', `<div class="kinds">${KIND_ORDER.map(k => `<button type="button" data-k="${k}" ${pressed(k === d.kind)}>${KINDS[k].name}${badge(k)}</button>`).join('')}</div>${d.kind === 'other' ? `<input type="text" id="d-name" aria-label="Give it a name" maxlength="20" placeholder="Give it a name" autocomplete="off" value="${esc(d.name)}"><p>Names on Stellar are public, so leave out anything private.</p>` : ''}`],
    target: () => ['How much do you need?', `<input type="range" id="d-target" aria-label="How much you need, in dollars" min="10" max="2000" step="10" value="${d.target}"><p>This is your goal, not a rule. You save in USDC, a digital dollar.</p>`],
    date: () => ['When should it open?', `<div class="quick">${([[30, '1 month'], [91, '3 months'], [182, '6 months'], [365, '1 year']] as const).map(([n, t]) => `<button type="button" data-gap="${n}" ${pressed(n === daysAway())}>${t}</button>`).join('')}</div><input type="date" id="d-open" aria-label="Or type the date" min="${iso(plus(today(), 1))}" max="${iso(plus(today(), 5 * 365 - 1))}" value="${iso(d.open)}"><p id="d-week"></p>`],
    friend: () => ['Who’s your one friend?', `<input type="text" id="d-friend" aria-label="Your friend’s first name" placeholder="Their first name" maxlength="14" autocomplete="off" value="${esc(d.friend)}"><p>They’ll only hear from us if you ask to open it early. They can never touch the money. This part is coming soon.</p>`],
    lock: () => ['Ready to shut it?', `<p>${usd(units(d.target))} for ${esc(d.kind === 'other' ? draftName() : KINDS[d.kind].noun)}, shut until ${full(d.open)}. How much goes in first?</p><div class="quick">${PRESETS.map(a => `<button type="button" data-first="${a}" ${pressed(units(a) === d.first)}>$${a}</button>`).join('')}</div>`],
  }[s]() as [string, string];
  const next = s === 'lock' ? '<button class="hold" id="shut-it" type="button"><i></i><span>Hold to lock</span></button>' : `<button type="button" class="pill white big" data-do="next" ${s === 'kind' && !draftName() ? 'disabled' : ''}>${s === 'friend' && !d.friend.trim() ? 'Skip for now' : 'Next'}</button>`;
  low.innerHTML = `<h1>${question}</h1>${body}<div class="nav2">${at ? '<button type="button" class="pill glass big" data-do="back">Back</button>' : ''}${next}</div><div class="steps" role="img" aria-label="Step ${at + 1} of ${all.length}">${all.map((_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('')}</div>`;
  low.classList.remove('in');
  if (!focus) { void low.offsetWidth; low.classList.add('in'); }
  if (s === 'target') fill();
  if (s === 'date') { weekly(); dial(); }
  if (s === 'lock') hold($('#shut-it'), p => nudge({ iris: 0.5 * (1 - p), glow: 0.35 + p * 0.5 }, 16), shut);
  poseDraft();
  if (focus) low.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
}
const fill = () => $('#d-target').style.setProperty('--f', (draft.target - 10) / 19.9 + '%');
const weekly = () => { $('#d-week').textContent = `Or turn the ring. That’s about ${usd(perWeek(units(draft.target), daysAway()))} a week.`; };
function setDay(n: number): void {
  draft.open = plus(today(), clamp(Math.round(n), 1, 5 * 365 - 1));
  middle();
  $<HTMLInputElement>('#d-open').value = iso(draft.open);
  weekly();
  for (const b of document.querySelectorAll<HTMLElement>('[data-gap]')) b.setAttribute('aria-pressed', String(Number(b.dataset.gap) === daysAway()));
  want.lit = clamp(daysAway() / 365);
}
function dial(): void {
  const el = document.createElement('div');
  el.className = 'dial';
  $('#new-mid').before(el);
  let last: number | null = null, n = 0;
  const angle = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2 + spot().cy * Math.min(r.width, r.height))); };
  el.onpointerdown = e => { el.setPointerCapture(e.pointerId); last = angle(e); n = Math.min(365, daysAway()); };
  el.onpointermove = e => {
    if (last === null) return;
    const a = angle(e);
    let d = a - last;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    last = a;
    n = clamp(n + d / (2 * Math.PI) * 365, 1, 365);
    setDay(n);
    nudge({}, 20);
  };
  el.onpointerup = el.onpointercancel = () => { last = null; };
}
async function shut(): Promise<void> {
  const d = draft, name = draftName();
  if (new TextEncoder().encode(name).length > NAME_BYTES) { say('That name is a little too long. Try a shorter one.'); draft.step = 0; start('#d-name'); return; }
  if (d.first > store.wallet) { say(`You have ${usd(store.wallet)} in your wallet. Pick a smaller amount.`); start(); return; }
  const friend = d.friend.trim();
  const r = await run(APPROVE, () => store.create({ kind: d.kind, name, target: units(d.target), openAt: d.open.getTime(), first: d.first, ...(friend ? { friend } : {}) }));
  bar();
  if (!r.ok) { start(); return; }
  nudge({ iris: 0 }, 16);
  draft = blank();
  $('#new-low').innerHTML = `<h1>It’s shut.</h1><p>See you on ${full(d.open)}.</p>`;
  $('#new-low').classList.add('in');
  setTimeout(() => { if (location.hash === '#new') location.hash = `#vault-${r.value}`; }, calm() ? 900 : 1900);
}
$('#new-low').addEventListener('input', e => {
  const field = e.target as HTMLInputElement, next = document.querySelector<HTMLButtonElement>('#new-low [data-do=next]');
  if (field.id === 'd-target') { draft.target = Number(field.value); fill(); poseDraft(); }
  if (field.id === 'd-name') { draft.name = field.value; if (next) next.disabled = !draftName(); }
  if (field.id === 'd-friend') { draft.friend = field.value; if (next) next.textContent = field.value.trim() ? 'Next' : 'Skip for now'; poseDraft(); }
  if (field.id !== 'd-open') middle();
});
$('#new-low').addEventListener('change', e => {
  const field = e.target as HTMLInputElement, day = field.id === 'd-open' ? fromIso(field.value) : null;
  if (day) setDay(daysUntil(day.getTime()));
});
$('#new-low').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as Element).matches('input[type=text]')) document.querySelector<HTMLElement>('#new-low [data-do=next]')?.click(); });
$('#new-low').addEventListener('click', e => {
  const data = (e.target as Element).closest('button')?.dataset;
  if (!data || busy) return;
  const k = data.k as Kind | undefined;
  if (k) {
    draft.kind = k;
    if (!draft.planned) { draft.target = KINDS[k].target; draft.open = KINDS[k].open(); }
    start(k === 'other' ? '#d-name' : `[data-k=${k}]`);
  }
  if (data.gap) setDay(Number(data.gap));
  if (data.first) { draft.first = units(Number(data.first)); start(`[data-first="${data.first}"]`); }
  if (data.do === 'back') { draft.step--; start(); }
  if (data.do === 'next') { draft.step++; start(); }
});
$('#p-go').addEventListener('click', () => {
  const p = planned();
  draft = { ...blank(), target: clamp(Math.round(p.total / 10) * 10, 10, 2000), open: plus(today(), p.days), planned: true };
});

/* Pages */
const VIEWS = ['home', 'vaults', 'vault', 'new'] as const;
let view: (typeof VIEWS)[number] | '' = '';
function route(): void {
  if ($<HTMLDialogElement>('#sheet').open) $<HTMLDialogElement>('#sheet').close();
  const hash = location.hash.slice(1) || 'home', site = hash === 'home' || hash === 'plan';
  const next = site ? 'home' : /^vault-\d+$/.test(hash) ? 'vault' : hash === 'new' ? 'new' : 'vaults', changed = next !== view;
  view = next;
  for (const n of VIEWS) $(`#v-${n}`).hidden = n !== next;
  $('#nav-how').hidden = $('#nav-go').hidden = !site;
  $('#nav-vaults').hidden = next === 'vaults';
  $('#nav-wallet').hidden = site;
  bar();
  const root = document.documentElement;
  root.style.scrollBehavior = 'auto';
  if (hash !== 'plan' && (changed || next === 'vault')) scrollTo(0, 0);
  repaint();
  if (next === 'home') { hang('#sky-home'); showHome(); if (changed) Object.assign(now, want); if (hash === 'plan') $('#plan').scrollIntoView(); }
  if (next === 'vaults') list();
  if (next === 'vault') { hang('#sky-vault'); vault(); }
  if (next === 'new') { hang('#sky-new'); start(); }
  root.style.scrollBehavior = '';
}
addEventListener('hashchange', () => { if (location.hash !== '#sheet') route(); });
document.addEventListener('click', async e => {
  const link = (e.target as Element).closest<HTMLAnchorElement>('a[href="#new"]');
  // The sample's own "Start a vault" stays in the sample.
  if (!link || (store.sample && link.closest('#v-vaults, #v-vault'))) return;
  e.preventDefault();
  if (await ready()) { if (location.hash === '#new') route(); else location.hash = '#new'; }
});
let resizing = 0;
addEventListener('resize', () => {
  clearTimeout(resizing);
  resizing = window.setTimeout(() => {
    if (view === 'home') scrub();
    if (view === 'vaults') list();
    if (view === 'vault' && document.activeElement?.id !== 'v-amt') { place($('#vault-mid'), CY(), $('#sky-vault')); const v = current(); if (v && !v.closed) lead(pose(v), 5); }
    if (view === 'new') { place($('#new-mid'), spot().cy, $('#sky-new')); poseDraft(); }
  }, 150);
});
/** Countdowns move on, and a vault becomes ready, without a refresh. */
setInterval(() => {
  if (busy || document.hidden || $<HTMLDialogElement>('#sheet').open || document.activeElement?.id === 'v-amt') return;
  if (view === 'vault' && loaded) { const v = current(); if (v && !v.closed && isReady(v) !== !!document.querySelector('#open-it')) vault(); else if (v && !v.closed && !isReady(v)) $('#vault-mid span').textContent = `opens ${untilText(opensAt(v))}`; }
}, 5000);

startLight();
startHome();
setTimeout(findVarial, 600);
try {
  const saved = JSON.parse(localStorage.getItem(SAVED) ?? 'null') as { name?: unknown; address?: unknown } | null;
  if (saved && (saved.name === 'varial' || saved.name === 'albedo') && typeof saved.address === 'string' && /^G[A-Z2-7]{55}$/.test(saved.address)) {
    const wallet = restore(saved.name, saved.address);
    loaded = false;
    void onChain(wallet).then(s => { store = s; return load(); }).catch(() => { failed = true; route(); });
  }
} catch { /* start fresh */ }
route();
if (import.meta.env.MODE === 'test') Object.assign(window, { useStore: (s: Store) => { store = s; loaded = true; route(); } });
