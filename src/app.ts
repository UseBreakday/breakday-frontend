import { autoCard, autoForm, autoProblem } from './autosave';
import { editPhoto, clearSocial, updateSocial, openChat } from "./chat";
import { deck, mountDeck } from './deck';
import { drawer, receipt, transferButtons } from './transfers';
import { access, snapshot, converted, equivalent, decimal, readMinor, type Code, type Direction } from './exchange';
import { acceptReferral, founding, stopFounding } from './founding';
import './style.css';
import { api, serviceOn, SignedOut, type InGroup, type Friend, type Me, type Moment, type Note, type Visit } from './api';
import { DAY, count, daysUntil, fromIso, full, iso, nextDate, plus, short, today, untilText, withTime } from './dates';
import { afterPress, inPlace, $, ask, calm, clamp, esc, hold, phone, say } from './dom';
import { drop, keep, seen, SeenStore } from './offline';
import { allowTaps, canInstall, install, lookAtTaps, renewTaps, startDevice, startTaps, stopTaps } from './device';
import { followScroll, planned, scrub, showHome, startHome } from './home';
import { bars, line } from './charts';
import { balance, referenceAmount, local, rateFor, setRates, shown, toUsd } from './currency';
import { csv, pdf, save, explorer } from './export';
import { CATEGORIES, everyText, again, IDEAS, nextTurn, type Category, type Hopes, type Plan, type Skip } from './habits';
import { advicePanel, coachPage, coachStart, earned, ideasPage, medal, planCard, planForm } from './habit-screens';
import { badge } from './icons';
import type { Every } from './schedule';
import { bigOf, picture, stories, yearOf } from './wrapped';
import { CHEERS, groupPage, groupsPage, joinPage, myFields, planFields, shareBox, type Cheer, type Group, type GroupPlan, type Member, type Preview } from './together';
import { BASE, hang, lead, lens, nudge, now, repaint, startLight, want, type Look } from './light';
import { dollars, parseUsd, perWeek, units, usd } from './money';
import { flags, currencyButtonLabel, applyTheme, clean, forgetPrefs, onChange, prefs, setPrefs, type Prefs } from './prefs';
import { SampleStore } from './sample';
import { explore, friendsPage, avatar, dashboard, eye, firstName, inbox, insights, notices, plots, profile, standing, window as dates, type Letter, type Range, type Scene } from './screens';
import { between, deposits, growth, sum, opensAt, type Filter, type Moment as Happened, type Sort } from './stats';
import { addPage, addedCard, brief, giftForm, giftPage, giftsPage, isAddress, OCCASIONS, outCard, ruleStep, sooner, ways, type Added, type Card, type CardText, type GiftView, type Occasion, type Pot, type PotView } from './gifts';
import { canAsk, MIN_GIFT, RULES, STRICT_DAYS, takeable } from './rules';
import { type AutoSave, KIND_ORDER, SECOND, Shown, type Kind, type NewGift, type Rule, type Store, type Vault } from './types';
import { connect, hasVarial, restore, type Wallet } from './wallet';
import { addressIn, confirmSheet, goodId, memoBytes, receiveSheet, sendForm, type Memo } from './pay';
import { canPasskey, elsewhere, unlockWord } from './support';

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

let store: Store = new SampleStore(), wallet: Wallet | null = null;
let loaded = true, failed = false, busy = false, opened: { id: number; amount: bigint } | null = null;

/* What is true about a vault right now */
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
  if (!store.sample) say(waiting === APPROVE && wallet?.name === 'passkey' ? 'Sending it to Stellar. Give it a few seconds.' : waiting, 120_000, 'busy');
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
/** `backed` is whether they said they keep a copy of their key. The key itself is never here. */
let backed = false;
const remember = (w: Pick<Wallet, 'name' | 'address' | 'credential'> | null) => {
  try { if (w) localStorage.setItem(SAVED, JSON.stringify({ name: w.name, address: w.address, ...(w.credential ? { credential: w.credential, backed } : {}) })); else localStorage.removeItem(SAVED); } catch { /* private mode */ }
};
let retryTimer=0,retryDelay=15000,recovering=false;
function scheduleRecovery(){
  clearTimeout(retryTimer);
  if(store instanceof SeenStore&&wallet&&navigator.onLine&&!document.hidden)
    retryTimer=window.setTimeout(()=>void recover(),retryDelay);
}
async function recover(){
  if(recovering||!wallet||!(store instanceof SeenStore))return;
  clearTimeout(retryTimer);
  if(busy||document.hidden||document.querySelector('dialog[open],main input:focus,main textarea:focus')){
    scheduleRecovery();return;
  }
  const saved=store,account=wallet;
  recovering=true;
  const button=$<HTMLButtonElement>('#stale button');
  if(button){button.disabled=true;button.textContent='Checking…'}
  try{
    // Never expose partially refreshed balances or enable writes while reconnecting.
    const next=await onChain(account);
    await next.refresh();
    if(store!==saved||wallet!==account||busy||document.hidden||document.querySelector('dialog[open],main input:focus,main textarea:focus'))return;
    store=next;loaded=true;failed=false;retryDelay=15000;keep(next);stale();
    if(view==='vault'){bar();vault()}else refreshView();
    void meet();
  }catch{
    retryDelay=Math.min(120000,retryDelay*2);
  }finally{
    recovering=false;
    if(store===saved)stale();
  }
}
async function load(): Promise<void> {
  if(store instanceof SeenStore&&wallet)return recover();
  loaded = failed = false;
  try {
    if (store instanceof SeenStore) throw new Error('Still offline');
    await store.refresh();
    loaded = true;
    keep(store);
  } catch (error) {
    console.error(error);
    if (!fallBack()) { failed = true; say('We couldn’t reach Stellar. Check your connection and try again.', 7000); }
  }
  stale();
  route();
  if (loaded && !(store instanceof SeenStore)) void meet();
}
/** Shows what this wallet looked like last time, if we have it. */
function fallBack(): boolean {
  const last = wallet && seen(wallet.address);
  if (!last) return false;
  store = new SeenStore(last);
  return loaded = true;
}
/** Says plainly when what's on screen isn't live. */
function stale(): void {
  const old = store instanceof SeenStore ? store : null;
  document.body.classList.toggle('stale', !!old);
  scheduleRecovery();
  $('#stale').innerHTML = old ? `<span>${navigator.onLine ? 'Showing saved balances.' : 'You’re offline.'} This is from ${withTime(old.at)}.</span><button type="button" data-act="again">Try again</button>` : '';
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&store instanceof SeenStore)void recover()});
addEventListener('offline',()=>{if(store instanceof SeenStore)stale()});
addEventListener('online', () => { if ((store instanceof SeenStore || failed) && !busy) void load(); });
/** Looking for the extension can take a couple of seconds, so it starts before anyone asks. */
let looking: Promise<boolean> | undefined;
const findVarial = () => (looking ??= hasVarial());
const nameOf = (id: number) => store.vaults.find(v => v.id === id)?.name;
/** The first question is how someone wants to join. Most people never need to know what a wallet app is. */
async function join(): Promise<boolean> {
  if (!(await canPasskey())) return joinWithApp();
  const choice = await ask(`<h2>Welcome to Breakday</h2><p>Practice with test money. Your passkey opens your wallet. To move your money, you ${await unlockWord()}.</p><div class="st"><button class="pill dark big full" data-x="new" autofocus>Continue with a passkey</button><button class="pill soft big full" data-x="back">I’ve joined before</button><button class="pill soft big full" data-x="app">Use a wallet app</button><button class="pill soft big full" data-x="sample">Just look around</button></div><small>Keep your passkey and a backup. Breakday cannot reset a lost key.</small>`);
  if (choice === 'sample') { location.hash = '#vaults'; return false; }
  if (choice === 'app') return joinWithApp();
  if (choice !== 'new' && choice !== 'back') return false;
  let alone = false;
  const r = await run('One moment.', async () => {
    const p = await import('./passkey');
    if (choice === 'back') return p.find(nameOf);
    const made = await p.create(nameOf);
    alone = !made.synced;
    return made.wallet;
  });
  if (!r.ok) return false;
  backed = false;
  if (!(await settle(r.value))) return false;
  // Nothing will copy this key to their next phone, so a copy of their own matters from the first minute.
  if (alone) await keepCopy('This device keeps your key to itself. If you lose the device, only a copy can open your savings.');
  return true;
}
/** Shows the key once, to its owner, after they unlock it. */
async function keepCopy(why = 'Your phone’s maker keeps your key safe and brings it to your next phone. A copy is for the day you lose that account too, or want to leave Breakday.'): Promise<void> {
  const w = wallet;
  if (w?.name !== 'passkey') return;
  if ((await ask(`<h2>Keep a copy of your key</h2><p>${why}</p><p>Anyone who has the copy can take your money. Do this alone, and never send it to anyone. We’ll never ask for it.</p><div class="st"><button class="pill dark big full" data-x="yes">Show my key</button><button class="pill soft big full" data-x="no">Not now</button></div><small>Next, ${await unlockWord()}.</small>`)) !== 'yes') return;
  const r = await run('One moment.', async () => (await import('./passkey')).reveal(w));
  $('#toast').classList.remove('on');
  if (!r.ok) return;
  const done = await ask(`<h2>Your key</h2><p>Write it on paper, or save it in a password manager. Not in a chat, an email or a photo.</p><p class="secret" translate="no">${esc(r.value.match(/.{1,4}/g)!.join(' '))}</p><div class="st"><button class="pill dark big full" data-x="saved">I’ve saved it</button><button class="pill soft big full" data-x="no">Close</button></div><small>It opens your savings in any Stellar wallet, even if Breakday is gone.</small>`);
  $('#sheet').innerHTML = '';
  if (done === 'saved') { backed = true; remember(w); refreshView(); say('Good. Keep it somewhere safe.'); }
}
async function settle(w: Wallet): Promise<boolean> {
  $('#toast').classList.remove('on');
  wallet = w;
  store = await onChain(w);
  example();
  remember(w);
  await load();
  return loaded;
}
async function joinWithApp(): Promise<boolean> {
  const varial = await findVarial(), lost = elsewhere() && !location.hostname.endsWith('.0.0.1');
  const choice = await ask(`<h2>Use a wallet app</h2><p>Connect an existing test wallet to approve deposits and withdrawals. You can also explore without an account.</p><div class="st">
    ${varial ? '<button class="pill dark big full" data-x="varial">Varial</button>' : ''}<button class="pill ${varial ? 'soft' : 'dark'} big full" data-x="albedo">Albedo, works in any browser</button>
    <button class="pill soft big full" data-x="sample">Just look around</button></div><small>${lost ? 'To join with your face or fingerprint instead, open <a class="txt" href="https://usedaybreak.org">usedaybreak.org</a>. ' : ''}${varial ? '' : 'Use Freighter? It’s called Varial now. <a class="txt" href="https://varialwallet.com" target="_blank" rel="noopener">Get it here</a>, then refresh. '}Test money only. Never use a wallet that holds real money you can’t lose.</small>`);
  if (choice === 'sample') { location.hash = '#vaults'; return false; }
  if (choice !== 'varial' && choice !== 'albedo') return false;
  const r = await run('Waiting for your wallet.', () => connect(choice));
  return r.ok && settle(r.value);
}
const unavailable = 'Wallet balance unavailable. We’ll retry automatically.';
let checkingBalance = false;
async function retryBalance() {
  const source = store;
  if (!loaded || !source.refreshBalance || source.wallet !== null || busy || checkingBalance ||
      document.hidden || !navigator.onLine || document.querySelector('dialog[open],main input:focus,main textarea:focus')) return;
  checkingBalance = true;
  try {
    await source.refreshBalance();
    if (store !== source || source.wallet === null) return;
    keep(source);
    bar();
    if (!busy && !document.querySelector('dialog[open],main input:focus,main textarea:focus')) {
      if (view === 'vault') vault();
      else if (view === 'new') start();
      else refreshView();
    }
  } finally { checkingBalance = false; }
}
setInterval(() => void retryBalance(), 30000);
addEventListener('online', () => void retryBalance());
document.addEventListener('visibilitychange', () => void retryBalance());

/** Makes sure there is a connected wallet with test USDC in it. */
async function ready(): Promise<boolean> {
  if (store.sample && !(await join())) return false;
  if (store.wallet === null) { say(unavailable); return false; }
  if (store.state === 'ready' && store.wallet > 0n) return true;
  // A passkey asks the same question itself.
  const choice = wallet?.name === 'passkey' ? 'get' : await ask(`<h2>Get test money</h2><p>Your wallet has no test USDC yet. We’ll set it up and swap some free test money for 50 test USDC.</p><div class="st"><button class="pill dark big full" data-x="get" autofocus>Get 50 test USDC</button><button class="pill soft big full" data-x="no">Not now</button></div><small>It isn’t real money and can’t be spent anywhere.</small>`);
  if (choice !== 'get') return false;
  const r = await run(APPROVE, () => store.getTestMoney());
  if (r.ok) say(store.wallet === null ? unavailable : `You have ${usd(store.wallet)} to save`);
  bar();
  return r.ok && store.wallet !== null;
}
const HOME: Record<string, string> = { explore:'vaults', notices:'vaults', vault: 'vaults', coach: 'vaults', ideas: 'vaults', groups: 'vaults', group: 'vaults', gifts: 'vaults' };
function bar(): void {
  const label = store.sample ? 'Join' : !loaded ? '…' : store.wallet === null ? 'Wallet' : balance(store.wallet);
  const walletButton = $('#nav-wallet');
  const amount = label.length > (innerWidth < 380 ? 6 : 10) ? 'Wallet' : label;
  walletButton.textContent = store.sample ? 'Join' : amount;
  walletButton.setAttribute('aria-label', store.sample ? 'Join Breakday' : 'Your wallet');
  if (!store.sample) {
    const hint = document.createElement('small');
    hint.textContent = loaded && store.wallet === null ? 'Unavailable' : 'Test funds';
    walletButton.prepend(hint);
    walletButton.setAttribute('aria-description', loaded && store.wallet === null ? 'Balance unavailable' : 'Test funds · ' + amount);
  } else walletButton.removeAttribute('aria-description');
  $('#chip').hidden = !(store.sample && view !== 'home' && view !== 'founding' && view !== 'friend' && !(view === 'new' && draft.live));
  $('#nav-me').innerHTML = avatar('sm');
  if(desk==='in' && store.address)updateSocial(store.address);
  const news = loaded && !store.sample && view !== 'home' ? notices(scene(), letters).filter(n => n.at > prefs.noticesSeenAt * 1000).length : 0;
  for (const dot of document.querySelectorAll<HTMLElement>('.bell i')) { dot.hidden = !news; dot.textContent = news > 9 ? '9+' : String(news); }
  // A page inside a section keeps that section selected, so people always know where they are.
  const home = HOME[view] ?? view;
  for (const t of document.querySelectorAll<HTMLElement>('[data-tab]')) if (t.dataset.tab === home) t.setAttribute('aria-current', home === view ? 'page' : 'true'); else t.removeAttribute('aria-current');
}
$('#nav-wallet').addEventListener('click', async () => {
  if (store.sample) { if (await join()) location.hash = '#vaults'; return; }
  const a = store.address!;
  const choice = await ask(`<h2>${store.wallet === null ? 'Balance unavailable' : balance(store.wallet)}</h2><p>${store.wallet === null ? 'We’ll check again automatically.' : `${referenceAmount(store.wallet)} Test USDC in your wallet, ready to save.`}</p><p class="soft" title="${esc(a)}">${esc(a.slice(0, 6))}…${esc(a.slice(-6))}</p><button type="button" class="pill soft full" data-x="copy">Copy address</button><div class="st">${store.wallet === null ? '<button class="pill dark big full" data-x="retry">Try again</button>' : '<div class="pair"><button class="pill dark big" data-x="in" autofocus>Receive</button><button class="pill dark big" data-x="send">Send</button></div>'}${store.wallet !== null && store.wallet < units(5) ? '<button class="pill soft big full" data-x="get">Get test money</button>' : ''}${mailOn ? '<button class="pill soft big full" data-x="mail">Reminders and privacy</button>' : ''}<button class="pill soft big full" data-x="out">${wallet?.name === 'passkey' ? 'Leave this device' : 'Disconnect'}</button><button class="pill soft big full" data-x="ok">Done</button></div>`);
  if (choice === 'retry') return store instanceof SeenStore ? recover() : retryBalance();
  if (choice === 'copy') return void navigator.clipboard.writeText(a).then(() => say('Address copied'), () => say('We couldn’t copy it. Try again.'));
  if (choice === 'get') { const r = await run(APPROVE, () => store.getTestMoney()); if (r.ok) { say(store.wallet === null ? unavailable : `You have ${usd(store.wallet)} to save`); route(); } }
  if (choice === 'mail') await reminders();
  if (choice === 'in') await moneyIn();
  if (choice === 'send') await moneyOut();
  if (choice === 'out') await goodbye();
});
/** With a passkey, leaving only forgets the address here. The key stays with the device's own passkeys. */
async function goodbye(): Promise<void> {
  if (wallet?.name === 'passkey' && (await ask(`<h2>Leave this device?</h2><p>Your savings stay where they are. To come back, press Join, then “I’ve joined before”.</p>${backed ? '' : '<p>Don’t delete the Breakday passkey from this device. Without it, or a copy of your key, nobody can open your savings.</p>'}<div class="st"><button class="pill dark big full" data-x="no">Stay</button><button class="pill soft big full" data-x="yes">Leave</button></div>`)) !== 'yes') return;
  leave();
}
function leave(): void {
  { stopTaps().catch(() => {}); if (serviceOn) api.signOut().catch(() => {}); remember(null); drop(); store = new SampleStore(); wallet = null; forget('out'); example(); loaded = true; stale(); location.hash = '#home'; route(); }
}

/* Friends, reminders and history. They come from our service, and the vaults work without it. */
type Desk = 'off' | 'asking' | 'out' | 'in' | 'down';
/** Friends and reminders need emails, so they stay "coming soon" until the service says emails are on. */
let mailOn = false;
/** Whether the backend can run automatic savings. Without that, setting one up would do nothing. */
let autoOn = false;
let desk: Desk = serviceOn ? 'out' : 'off', me: Me | null = null, friends = new Map<number, Friend>();
const extras = new Map<number, { notes: Note[]; history: Moment[] }>();
let activity: { moments: Happened[]; partial: boolean } | null = null, letters: Letter[] = [], plans: Plan[] = [], skips: Skip[] = [];
const scene = (): Scene => ({ store, ready: isReady, moments: store instanceof SampleStore ? store.moments() : activity?.moments ?? null, partial: activity?.partial ?? false, signedIn: desk === 'in', canSignIn: !store.sample && desk !== 'off', mail: mailOn, plans, skips, key: wallet?.name !== 'passkey' ? null : backed ? 'kept' : 'unkept' });
/** Stellar confirms first, and our service hears about it a few seconds later. */
let hearing = 0;
function hearSoon(): void { if (desk !== 'in') return; clearTimeout(hearing); hearing = window.setTimeout(() => { void recall(); }, 9000); }
async function recall(): Promise<void> {
  const mine = store.address;
  try {
    const [next, kept, resisted] = await Promise.all([api.activity(), api.plans().catch(() => plans), api.skips().catch(() => skips)]), wrote = (await Promise.all([...friends.keys()].slice(0, 12).map(async id => (await api.notes(id)).map(n => ({ vaultId: id, text: n.text, at: n.at * 1000, from: n.from }))))).flat();
    if (mine !== store.address || desk !== 'in') return;
    activity = next;
    letters = wrote;
    plans = kept;
    skips = resisted;
    void fetchGifts();
    if (view === 'groups' || view === 'group') void fetchGroups();
    redraw();
    void celebrate();
  } catch { /* what we had stays on screen */ }
}
function forget(to: Desk): void { clearSocial(); groups = null; pots = []; added = []; cards = []; activity = null; letters = []; plans = []; skips = []; onChange(null); me = null; friends = new Map(); extras.clear(); desk = serviceOn ? to : 'off'; }
/** Shows new answers, unless someone is in the middle of typing or holding. */
const redrawNow = () => { if (view === 'vault' && loaded && !busy && document.activeElement?.id !== 'v-amt') vault(); else refreshView(); };
const redraw = () => { afterPress(redrawNow); };
/** Something changed behind a sheet, so the page is drawn again when the sheet closes. */
let owed = false;
$('#sheet').addEventListener('close', () => { if (owed && !$<HTMLDialogElement>('#sheet').open) { owed = false; redraw(); } });
/** Redraws a page of facts without moving it, unless someone is using a field on it. */
function refreshView(): void {
  bar();
  if ($<HTMLDialogElement>('#sheet').open) { owed = true; return; }
  if ((document.activeElement as HTMLElement | null)?.closest('main :is(input,select)')) return;
  if (view === 'vaults') list();
  if (view === 'insights') showInsights();
  if (view === 'groups' || view === 'group') showGroups();
  if (view === 'gifts') showGifts();
  if (view === 'friend' && link?.kind === 'join') guest();
  if (view === 'wrapped') tell();
  if (view === 'notices') $('#v-notices').innerHTML = inbox(notices(scene(), letters), scene());
  if (view === 'friends') { $('#v-friends').innerHTML = friendsPage(scene()); if(desk==='in' && store.address)updateSocial(store.address); }
  if (view === 'explore') $('#v-explore').innerHTML = explore(scene());
  if (view === 'profile') renderProfile();
}
/** Sees whether this wallet is already signed in, without asking for anything. */
async function meet(): Promise<void> {
  if (!serviceOn || store.sample) return;
  const mine = store.address;
  if (desk !== 'in') desk = 'asking';
  try {
    const [who, list] = await Promise.all([api.me(), api.friends()]);
    if (mine !== store.address) return;
    // A session left over from another wallet must never be shown under this one.
    if (who.address !== mine) { forget('out'); await api.signOut().catch(() => {}); } else {
      me = who; friends = list; desk = 'in';
      renewTaps().catch(() => {});
      // Their account's settings win, because this device may be new or borrowed.
      const kept = await api.settings().catch(() => undefined);
      if (mine !== store.address) return;
      if (kept) setPrefs(kept, false); else if (kept === null) api.saveSettings(prefs).catch(() => {});
      let later = 0;
      onChange(p => { clearTimeout(later); later = window.setTimeout(() => { if (desk === 'in') api.saveSettings(p).catch(() => say('We couldn’t save that to your account. It’s saved on this device.')); }, 700); });
      void recall();
    }
  } catch (error) {
    if (mine !== store.address) return;
    forget(error instanceof SignedOut ? 'out' : 'down');
  }
  redraw();
  if (view === 'vault' && desk === 'in') void lookUp();
}
async function lookUp(): Promise<void> {
  const v = current(), mine = store.address;
  if (!v || desk !== 'in') return;
  try {
    const [notes, history] = await Promise.all([api.notes(v.id), api.history(v.id)]);
    if (mine !== store.address) return;
    const next = { notes, history }, same = JSON.stringify(extras.get(v.id)) === JSON.stringify(next);
    extras.set(v.id, next);
    if (!same) redraw();
  } catch { /* what we had stays on screen */ }
}
/** A wallet or sign-in we remember takes a moment to come back. Nobody should be asked for it again meanwhile. */
async function settled(): Promise<void> { for (let i = 0; i < 100 && ((!loaded && !failed) || desk === 'asking'); i++) await new Promise(r => { setTimeout(r, 100); }); }
async function signIn(): Promise<boolean> {
  await settled();
  if (desk === 'in') return true;
  const w = wallet;
  if (!w) return false;
  // A passkey shows this request itself, in its own words.
  const choice = w.name === 'passkey' ? 'yes' : await ask('<h2>Sign in</h2><p>Your wallet will ask you to sign a short request. It proves the wallet is yours. It can’t move money, and it costs nothing.</p><div class="st"><button class="pill dark big full" data-x="yes" autofocus>Sign in with your wallet</button><button class="pill soft big full" data-x="no">Not now</button></div>');
  if (choice !== 'yes') return false;
  const r = await run(w.name === 'passkey' ? 'Signing you in.' : 'Approve the sign-in in your wallet.', () => api.signIn(w));
  if (r.ok) await meet();
  return r.ok && (desk as Desk) === 'in';
}
const field = (name: string) => $<HTMLInputElement>(`#sheet [name=${name}]`);
const goodEmail = (name: string) => field(name).value.trim() !== '' && field(name).validity.valid;
const FRIEND_ASK = (v: Vault) => `I’m saving for “${v.name}” on Breakday and locked it until ${full(v.openAt)}. Will you be my one friend, so I don’t open it early? You can’t see or touch the money.`;
const offer = (title: string, text: string, link: string, message: string) => ask(`<h2>${title}</h2><p>${text}</p>${shareBox(link, message)}<button class="pill soft big full" style="margin-top:10px" data-x="ok">Done</button>`);
async function friendLink(v: Vault): Promise<void> {
  const input = { firstName: '', ownerName: '' };
  const choice = await ask(`<h2>Make a link</h2><div class="form"><label>Their first name<input class="type" name="friend" maxlength="40" autocomplete="off"></label><label>Your first name, so they know who it is<input class="type" name="me" maxlength="40" autocomplete="given-name" value="${esc(prefs.displayName)}"></label></div><p role="alert"></p><div class="st"><button class="pill dark big full" data-x="make">Make the link</button><button class="pill soft big full" data-x="no">Not now</button></div>`, pressed => {
    if (pressed !== 'make') return null;
    Object.assign(input, { firstName: field('friend').value.trim(), ownerName: field('me').value.trim() });
    return !input.firstName ? 'What’s their first name?' : !input.ownerName ? 'Add your first name, so they know it’s you.' : null;
  });
  if (choice !== 'make') return;
  const r = await run('Making your link.', () => api.inviteLink(v.id, input));
  if (!r.ok) return;
  await meet();
  await offer(`Send it to ${esc(input.firstName)}`, 'Only send it to them. Whoever opens it can answer.', `friend-${r.value}`, FRIEND_ASK(v));
}
async function chooseFriend(v: Vault): Promise<void> {
  const had = friends.has(v.id);
  if (!(await signIn())) return;
  if (!had && friends.has(v.id)) return;
  const way = await ask(`<h2>Bring one friend</h2><p>Pick someone you’d listen to. They’re only in if they say yes, and they can never touch the money.</p><div class="st"><button class="pill dark big full" data-x="link" autofocus>Send a link on WhatsApp</button><button class="pill soft big full" data-x="email">Invite by email</button><button class="pill soft big full" data-x="no">Not now</button></div><small>With email, we tell them if you ask to open early. With a link, they can ask for that themselves.</small>`);
  if (way === 'link') return friendLink(v);
  if (way !== 'email') return;
  const input = { firstName: '', email: '', ownerName: '' };
  const choice = await ask(`<h2>Bring one friend</h2><p>Pick someone you’d listen to. They get one email asking if they agree, and nothing more unless they say yes.</p><div class="form"><label>Their first name<input class="type" name="friend" maxlength="40" autocomplete="off"></label><label>Their email<input class="type" name="email" type="email" maxlength="254" autocomplete="off"></label><label>Your first name, so they know who it is<input class="type" name="me" maxlength="40" autocomplete="given-name"></label></div><p role="alert"></p><div class="st"><button class="pill dark big full" data-x="send">Send the invitation</button><button class="pill soft big full" data-x="no">Not now</button></div><small>They’ll see this vault’s name and dates, but never how much is in it. We keep names and emails encrypted.</small>`, pressed => {
    if (pressed !== 'send') return null;
    Object.assign(input, { firstName: field('friend').value.trim(), email: field('email').value.trim(), ownerName: field('me').value.trim() });
    return !input.firstName ? 'What’s their first name?' : !goodEmail('email') ? 'Check their email address.' : !input.ownerName ? 'Add your first name, so they know it’s you.' : null;
  });
  if (choice !== 'send') return;
  const r = await run('Sending the invitation.', () => api.invite(v.id, input));
  if (!r.ok) return;
  await meet();
  say(`We’ve invited ${input.firstName}`);
}
async function reminders(): Promise<void> {
  if (!(await signIn())) return;
  const on = me?.email;
  let email = '';
  const choice = await ask(`<h2>Reminders</h2>${on ? `<p>${me!.emailVerified ? `We’ll email ${esc(on)} the day before a vault opens, and on the day.` : `We sent a link to ${esc(on)}. Press it to turn reminders on.`}</p>` : '<p>Get an email the day before a vault opens, and on the day.</p>'}<div class="form"><label>${on ? 'Use another email' : 'Your email'}<input class="type" name="email" type="email" maxlength="254" autocomplete="email"></label></div><p role="alert"></p><div class="st"><button class="pill dark big full" data-x="save">Send me a link to confirm</button>${on ? '<button class="pill soft big full" data-x="stop">Stop reminders</button>' : ''}<button class="pill soft big full" data-x="erase">Erase what you hold about me</button></div>`, pressed => {
    if (pressed !== 'save') return null;
    email = field('email').value.trim();
    return goodEmail('email') ? null : 'Check your email address.';
  });
  if (choice === 'save' && (await run('Sending the link.', () => api.setEmail(email))).ok) { await meet(); say('Check your inbox for the link'); }
  if (choice === 'stop' && (await run('Stopping reminders.', () => api.clearEmail())).ok) { await meet(); say('Reminders are off'); }
  if (choice === 'erase') await eraseAll();
}
async function eraseAll(): Promise<void> {
  {
    const sure = await ask('<h2>Erase it all?</h2><p>This removes your email, your friends, their messages and your sign-ins from our service, and your settings. You can’t undo it.</p><p>Your vaults and money stay exactly as they are. What’s on Stellar is public and can’t be erased.</p><div class="st"><button class="pill dark big full" data-x="no" autofocus>Keep it</button><button class="pill soft big full" data-x="yes">Erase it</button></div>');
    if (sure === 'yes' && (await run('Erasing.', () => api.erase())).ok) { forget('out'); forgetPrefs(); redraw(); say('Erased'); }
  }
}
const STANDING: Record<Friend['status'], (name: string) => string> = {
  invited: n => `We’ve asked ${n}. They’ll only hear about this vault if they say yes.`,
  accepted: n => `${n} said yes. If you ask to open it early, they’ll hear straight away.`,
  declined: n => `${n} said no this time. You can choose someone else.`,
  stopped: n => `${n} stopped these emails. You can choose someone else.`,
};
function friendCard(v: Vault): string {
  if (store.sample || desk === 'off' || desk === 'asking') return '';
  const f = friends.get(v.id), notes = extras.get(v.id)?.notes ?? [];
  const said = notes.length ? `<ul class="notes">${notes.slice(0, 5).map(n => `<li>${esc(n.text)}<small>${esc(n.from)}, ${full(n.at * 1000)}</small></li>`).join('')}</ul>` : '';
  if (v.closed) return said ? `<div class="card"><h3>From your friend</h3>${said}</div>` : '';
  if (desk === 'down' && !mailOn) return '';
  if (desk === 'down') return '<div class="card"><h3>Your one friend</h3><p class="soft">We can’t reach our message service right now. Your vault works as usual.</p><button class="pill soft" data-do="meet">Try again</button></div>';
  if (!f && !mailOn) return '';
  if (!f) return `<div class="card"><h3>Bring one friend</h3><p class="soft">${canAsk(v) ? 'If you ask to open this early, they hear straight away. They can' : 'They can cheer you on and'} write to you, but never touch the money.</p>${said}<button class="pill soft" data-do="friend">${desk === 'in' ? 'Choose a friend' : 'Sign in to choose a friend'}</button></div>`;
  const on = f.status === 'accepted' || f.status === 'invited', name = esc(f.firstName);
  const status = f.link ? `Send ${name} your link. They’ll only be your friend here if they say yes.` : f.status === 'accepted' && !f.alerts ? `${name} said yes. They haven’t asked for emails, so tell them yourself if you ask to open it early.` : STANDING[f.status](name);
  const sharing = on ? `<label class="tog"><span><b>Show my progress</b><small>${name} sees how close you are, as a percentage</small></span><input type="checkbox" data-share="progress" ${f.shareProgress ? 'checked' : ''}></label><label class="tog"><span><b>Show the amount</b><small>${name} sees how much is in this vault</small></span><input type="checkbox" data-share="amount" ${f.shareAmount ? 'checked' : ''}></label>` : '';
  return `<div class="card"><h3>${name}</h3><p class="soft">${status}</p>${said}${sharing}<div class="row">${f.link ? '<button class="pill dark" data-do="relink">Share the link</button>' : ''}<button class="pill soft" data-do="friend">Choose someone else</button><button class="pill soft" data-do="unfriend">Remove</button></div></div>`;
}
const MOMENTS: Record<string, string> = { created: 'Started', deposited: 'Put in', early_asked: 'Asked to open early', early_cancelled: 'Kept it shut', opened: 'Opened', contributed: 'Someone added', taken: 'Took out' };

/* Your vaults */
const WAIT = '<div class="wait"><span class="spin"></span><p>Reading your vaults from Stellar</p></div>';
const RETRY = '<div class="wait"><p>We couldn’t read your vaults. They’re safe on Stellar.</p><button class="pill dark big" data-retry>Try again</button></div>';
let filter: Filter = 'all', sort: Sort = 'opens';
const periods = [['7','7D'],['30','1M'],['90','3M'],['365','1Y'],['all','All']] as const;
let period: typeof periods[number][0] = '30';
function drawDeposits(box: HTMLElement): void {
  const s = scene(), paid = deposits(s.moments ?? []), now = Date.now();
  const [from] = dates(period, [0,0], paid);
  const entries = between(paid, from, now);
  const total = sum(entries);
  let comparison = count(entries.length, 'deposit');
  if (period !== 'all' && !prefs.hideBalance && !s.partial) {
    const previous = sum(between(paid, plus(from,-Number(period)).getTime(), from));
    if(previous > 0n) {
      const change = Math.round((Number(total)/Number(previous)-1)*100);
      comparison = (change>0?'+':'') + change + '% vs previous ' + period + ' days';
    }
  }
  box.innerHTML = `<div class="trend-total">${balance(total)}</div><div class="trend-delta">${comparison}</div>
    <div class="plot" data-plot="growth" tabindex="0"></div>
    <div class="periods" role="group" aria-label="Deposit history period">${periods.map(([key,label])=>`<button data-period="${key}" aria-pressed="${period===key}" aria-label="${key==='all'?'All time':key+' days'}">${label}</button>`).join('')}</div>`;
  line(box.querySelector<HTMLElement>('.plot')!,growth(entries,from,now),balance,prefs.hideBalance);
}
$('#v-vaults').addEventListener('click', e=>{
  const button=(e.target as Element).closest<HTMLButtonElement>('[data-period]');
  const box=button?.closest<HTMLElement>('[data-trend]');
  if(!button || !box)return;
  period=button.dataset.period as typeof period;
  drawDeposits(box);
  box.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true});
});

function list(): void {
  const el = $('#v-vaults');
  if (!loaded) { el.innerHTML = failed ? RETRY : WAIT; return; }
  const card = (v: Vault, first: boolean) => `<div class="v${first ? ' wide' : ''}"><a href="#vault-${v.id}" aria-label="${esc(v.name)}"><canvas data-id="${v.id}" aria-hidden="true"></canvas><div class="c"><b>${balance(v.saved)}</b><span>of ${balance(v.target)}</span></div><div class="b"><div><h2>${esc(v.name)}</h2>${badge(v.kind, first ? 'xl' : '')}<p>${v.closed ? 'Opened' : isReady(v) ? 'Ready to open' : `Opens ${untilText(opensAt(v))}`}</p></div>${first && isReady(v) ? '<span class="pill white">Open it</span>' : ''}</div>${v.closed || isReady(v) ? '' : standing(v, false)}</a>${v.closed ? `<button type="button" class="arch" data-archive="${v.id}">${prefs.archived.includes(v.id) ? 'Bring back' : 'Archive'}</button>` : ''}</div>`;
  inPlace(el, dashboard(scene(), filter, sort, card));
  const trend = el.querySelector<HTMLElement>('[data-trend]');
  if (trend) drawDeposits(trend);
  for (const canvas of el.querySelectorAll('canvas')) {
    const o = look(store.vaults.find(v => v.id === Number(canvas.dataset.id))!);
    if (phone()) { const w = canvas.clientWidth, h = Math.max(1, canvas.clientHeight); Object.assign(o, { cx: (w / 2 - 92) / h, cy: 0, R: 60 / h }); } else if (canvas.closest('.wide')) Object.assign(o, { cx: 0.208 * Math.max(1, canvas.clientWidth / Math.max(1, canvas.clientHeight)), cy: 0, R: 0.3 });
    lens(canvas, o, { ...o, glow: 0.02, spread: 0.02, lit: 0 });
  }
}
$('#v-vaults').addEventListener('click', e => { if ((e.target as Element).closest('[data-retry]')) void load(); });
$('#v-vaults').addEventListener('change', e => { const f = e.target as HTMLSelectElement; if (f.matches('[data-sort]')) { sort = f.value as Sort; list(); $('#v-vaults [data-sort]').focus(); } });

/* Insights */
let range: Range = '90', custom: [number, number] = [plus(today(), -30).getTime(), today().getTime()], page = 1;
let insightTab='Overview';
function showInsights(): void {
  const el = $('#v-insights'), s = scene();
  if (!loaded) { el.innerHTML = failed ? RETRY : WAIT; return; }
  inPlace(el, insights(s, range, custom, page, insightTab));
  const [from, to] = dates(range, custom, s.moments ?? []);
  for (const plot of el.querySelectorAll<HTMLElement>('.insight-part:not([hidden]) [data-plot]')) {
    const p = plots(s, from, Math.min(to, Date.now()));
    if (plot.dataset.plot === 'growth') line(plot, p.growth, balance, prefs.hideBalance); else bars(plot, p.bars, balance, prefs.hideBalance);
  }
}
$('#v-insights').addEventListener('click', e => {
  const t=(e.target as Element).closest<HTMLElement>('[data-insight]')?.dataset.insight;
  if(t){insightTab=t; showInsights(); $('#v-insights [data-insight][aria-pressed=true]').focus({preventScroll:true});return}
  if ((e.target as Element).closest('[data-retry]')) void load(); });
$('#v-insights').addEventListener('change', e => {
  const f = e.target as HTMLInputElement, day = fromIso(f.value)?.getTime();
  if (!day) return;
  if (f.matches('[data-from]')) custom = [day, Math.max(day, custom[1])];
  if (f.matches('[data-to]')) custom = [Math.min(day, custom[0]), day];
  afterPress(showInsights);
});

/* Profile */
function renderProfile(): void {
  const root = $('#v-profile');
  const opened = new Set(Array.from(root.querySelectorAll<HTMLDetailsElement>('details[open]'), el => el.dataset.panel));
  root.innerHTML = profile(scene(), me);
  if(desk==='in' && store.address)updateSocial(store.address);
  root.querySelectorAll<HTMLDetailsElement>('details').forEach(el => { el.open = opened.has(el.dataset.panel); });
}
$('#v-profile').addEventListener('change', e => {
  const f = e.target as HTMLInputElement, name = f.dataset.pref, n = prefs.notify;
  if (!name) return;
  let change: Partial<Prefs> = {};
  if (name === 'before' || name === 'day' || name === 'messages' || name === 'plans' || name === 'added' || name === 'receipts') change = { notify: { ...n, [name]: f.checked } };
  else if (name === 'quiet') change = { notify: { ...n, quiet: f.checked ? { from: 22, to: 7 } : null } };
  else if (name === 'quietFrom' || name === 'quietTo') change = { notify: { ...n, quiet: { from: 22, to: 7, ...n.quiet, [name === 'quietFrom' ? 'from' : 'to']: Number(f.value) } } };
  else if (name === 'monthlyGoal') {
    const goal = f.value.trim() ? parseUsd(f.value) : 0n;
    if (goal === null) { say('Type an amount like 200.'); return; }
    change = { monthlyGoal: goal ? goal.toString() : '' };
  } else change = { [name]: name === 'hideBalance' ? f.checked : f.value.trim() };
  setPrefs(clean({ ...prefs, ...change }));
  tint();
  // A moment later, so that someone going from one field to the next has arrived there.
  setTimeout(() => afterPress(() => {
    if (view !== 'profile') return;
    const at = document.activeElement?.closest<HTMLInputElement>('#v-profile [data-pref]'), on = at?.dataset.pref;
    // Redrawing under someone who has begun on another field would close their phone's keyboard.
    if (at && at !== f && at.matches('input.type') && at.value === at.defaultValue) { $('#v-profile h1').textContent = firstName() || 'You'; return; }
    at?.blur();
    refreshView();
    if (on) document.querySelector<HTMLElement>(`#v-profile [data-pref="${on}"]`)?.focus({ preventScroll: true });
  }));
  if (name === 'receipts' && f.checked && !store.sample && !me?.emailVerified) say(me?.email ? 'Saved. Press the link we emailed you to start getting receipts.' : 'Saved. Add your email below to get receipts.', 5000);
  else if (f.type !== 'checkbox') say('Saved');
});

/* Saving by itself */
const autos = new Map<number, AutoSave | null>();
const canAuto = (v: Vault) => autoOn && serviceOn && !store.sample && Boolean(store.startAuto) && v.id >= SECOND && !v.earlyAt;
function autoOf(v: Vault): string {
  if (!canAuto(v)) return '';
  if (!autos.has(v.id)) void lookAuto(v.id);
  return autoCard(autos.get(v.id));
}
const asking = new Set<number>();
async function lookAuto(id: number): Promise<void> {
  if (asking.has(id)) return;
  asking.add(id);
  try { autos.set(id, (await store.autoSave!(id))); vault(); } catch (error) { console.warn('We couldn’t look up auto-save.', error); } finally { asking.delete(id); }
}
/** The contract has it now. Telling the service is what gets it run. */
async function tellService(id: number, done: string): Promise<void> {
  await lookAuto(id);
  try { await api.watchAuto(id); say(done, 5000); } catch { say('Your wallet approved it, but we couldn’t reach our service. Open this page again and choose Change.', 8000); }
}
async function setAuto(v: Vault): Promise<void> {
  if (!(await signIn())) return;
  const field = (n: string) => $<HTMLInputElement>(`#sheet [name=${n}]`);
  let picked: { amount: bigint; every: number; times: number } | null = null;
  const choice = await ask(autoForm(v, autos.get(v.id) ?? null), pressed => {
    if (pressed !== 'save') return null;
    const amount = parseUsd(field('amount').value), every = Number(field('every').value), times = Number(field('times').value), wrong = autoProblem(v, amount, every, times);
    if (!wrong) picked = { amount: amount!, every, times };
    return wrong;
  });
  const p = picked as { amount: bigint; every: number; times: number } | null;
  if (choice !== 'save' || !p) return;
  const r = await run(APPROVE, () => store.startAuto!(v.id, p.amount, p.every, p.times));
  vault();
  if (r.ok) await tellService(v.id, 'Auto-save is on');
}
async function stopAuto(v: Vault): Promise<void> {
  if (!(await signIn())) return;
  const r = await run(APPROVE, () => store.stopAuto!(v.id));
  vault();
  if (r.ok) await tellService(v.id, 'Auto-save is off. What you saved stays in the vault.');
}

/* Add money from anywhere */
const planOf = (v: Vault) => (store.sample || (desk !== 'off' && desk !== 'asking' && desk !== 'down') ? planCard(v, plans.find(p => p.vaultId === v.id), scene().moments ?? [], store.wallet, store.sample || desk === 'in') : '');
async function keepPlanFor(p: Plan): Promise<boolean> {
  if (!store.sample && !(await run('Saving your plan.', () => api.savePlan(p))).ok) return false;
  plans = [...plans.filter(x => x.vaultId !== p.vaultId), p];
  redraw();
  return true;
}
async function makePlan(v: Vault): Promise<void> {
  if (!store.sample && !(await signIn())) return;
  const old = plans.find(p => p.vaultId === v.id), field = (n: string) => $<HTMLInputElement>(`#sheet [name=${n}]`);
  let p: Plan | null = null;
  const choice = await ask(planForm(v, old), pressed => {
    if (pressed !== 'save') return null;
    const amount = parseUsd(field('amount').value), every = field('every').value as Every, gap = Number(field('gap').value), starts = field('starts').value, day = fromIso(starts);
    if (!amount) return 'Type an amount like 12.50.';
    if (every === 'days' && !(Number.isInteger(gap) && gap >= 2 && gap <= 90)) return 'Pick between 2 and 90 days.';
    if (!day || day < today() || day.getTime() >= v.openAt) return 'Pick a day from today, before the vault opens.';
    p = { vaultId: v.id, amount, step: old && old.amount === amount ? old.step : 0n, every, gap: every === 'days' ? gap : 1, starts, paused: false };
    return null;
  });
  if (choice === 'save' && p && (await keepPlanFor(p))) say(mailOn && !store.sample && !me?.emailVerified ? 'Saved. Add your email in your profile to get reminders.' : 'Your plan is saved', 5000);
}
$('#sheet').addEventListener('change', e => { const row = document.querySelector<HTMLElement>('#sheet [data-gap-row]'); if (row && (e.target as HTMLSelectElement).name === 'every') row.hidden = (e.target as HTMLSelectElement).value !== 'days'; });

/** The sample comes with a plan and a few things not bought, made from its own deposits. */
function example(): void {
  shownBadges = null;
  groups = null;
  if (!(store instanceof SampleStore)) { plans = []; skips = []; return; }
  plans = [{ vaultId: 0, amount: units(25), step: 0n, every: 'week', gap: 1, starts: iso(plus(today(), -45)), paused: false }];
  const at = (vaultId: number, n: number, category: Category): Skip => { const x = store.vaults[vaultId]!.log![n]!; return { vaultId, category, amount: x.amount, at: x.at }; };
  skips = [at(1, 0, 'shopping'), at(0, 1, 'food'), at(3, 1, 'fun')];
  void celebrate();
}

/** A new badge gets its moment once. Ones from before someone's first look are simply theirs. */
let shownBadges: string[] | null = null;
async function celebrate(): Promise<void> {
  if (!store.sample && !activity) return;
  const got = earned(scene(), skips).filter(b => b.got), known = store.sample ? shownBadges : prefs.badges ?? null, fresh = known ? got.filter(b => !known.includes(b.id)) : [];
  const all = [...new Set([...(known ?? []), ...got.map(b => b.id)])];
  if (store.sample) shownBadges = all; else if (!known || fresh.length) setPrefs({ badges: all });
  if (!fresh.length || busy || $<HTMLDialogElement>('#sheet').open) return;
  await ask(`<div class="pop">${fresh.slice(0, 3).map(b => medal(b, 'big')).join('')}</div><h2>${fresh.length === 1 ? esc(fresh[0]!.name) : `${count(fresh.length, 'new badge')}`}</h2><p>${fresh.length === 1 ? 'A new badge. It’s in your insights.' : `${fresh.map(b => b.name).join(', ')}.`}</p><div class="st"><button class="pill dark big full" data-x="ok" autofocus>Lovely</button></div>`);
}

async function quick(given: { into?: number; amount?: bigint; skip?: boolean } = {}): Promise<void> {
  const open = store.vaults.filter(v => !v.closed && !isReady(v)).toSorted((a, b) => opensAt(a) - opensAt(b));
  if (!open.length) { say(store.vaults.length ? 'Your vaults are ready to open. Start a new one to save more.' : 'Start a vault first.'); return; }
  if (!store.sample && !(await ready())) return;
  if (given.skip && !store.sample && !(await signIn())) return;
  if (store.wallet === null) return say(unavailable);
  let sum = given.amount ?? units(5), into = open.some(v => v.id === given.into) ? given.into! : open[0]!.id, what: Category = 'food';
  const field = () => $<HTMLInputElement>('#sheet [name=amount]');
  const choice = await ask(`<h2>${given.skip ? 'I didn’t spend it' : 'Add money'}</h2><p>${given.skip ? 'Put what you kept into a vault, before it finds another way out.' : `You have ${shown(store.wallet)} to save.`}</p><div class="form">${given.skip ? `<label>What did you skip?<select class="type" name="what">${Object.entries(CATEGORIES).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>` : ''}<label>Which vault?<select class="type" name="vault">${open.map(v => `<option value="${v.id}" ${v.id === into ? 'selected' : ''}>${esc(v.name)}, opens ${short(opensAt(v))}</option>`).join('')}</select></label><label>How much, in dollars?<input class="type" name="amount" inputmode="decimal" autocomplete="off" value="${usd(sum).slice(1)}"></label><p class="hint" data-hint></p></div><p role="alert"></p><div class="st"><button class="pill dark big full" data-x="add">Add it</button><button class="pill soft big full" data-x="no">Not now</button></div>`, pressed => {
    if (pressed !== 'add') return null;
    const n = parseUsd(field().value);
    into = Number($<HTMLSelectElement>('#sheet [name=vault]').value);
    if (given.skip) what = $<HTMLSelectElement>('#sheet [name=what]').value as Category;
    if (!n) return 'Type an amount like 12.50.';
    if (store.wallet === null) return unavailable;
    if (n > store.wallet) return 'There isn’t enough in your wallet for that.';
    sum = n;
    return null;
  });
  if (choice !== 'add') return;
  const r = await run(APPROVE, () => store.deposit(into, sum));
  if (!r.ok) return;
  if (given.skip) { if (store.sample) skips = [{ category: what, vaultId: into, amount: sum, at: Date.now() }, ...skips]; else await api.skip(r.value, what).catch(() => say('Your money is in, but we couldn’t save what it was instead of.')); }
  hearSoon();
  route();
  say(`${usd(sum)} is in “${store.vaults.find(v => v.id === into)!.name}”`);
  if (store.sample) setTimeout(() => void celebrate(), 900);
}
/** Shows what an amount is worth in the person's currency while they type. */
$('#sheet').addEventListener('input', e => { const hint = document.querySelector('#sheet [data-hint]'), f = e.target as HTMLInputElement; if (hint && f.name === 'amount') { const n = parseUsd(f.value), l = n && local(n); hint.textContent = l ? `About ${l}` : ''; } });

/* Coach and ideas */
let coach = coachStart(), seenDemo = false;
const plain = (text: string): bigint | null => (text.trim() ? parseUsd(text) : null);
function hopes(): Hopes | null {
  const target = plain(coach.target), by = fromIso(coach.by);
  return target && target <= MOST && by && by > today() ? { target, by, have: plain(coach.have) ?? 0n, income: plain(coach.income), costs: plain(coach.costs) } : null;
}
const drawAdvice = () => { const el = document.querySelector('#advice'); if (el) el.innerHTML = advicePanel(coach, hopes()); };
function showCoach(): void { $('#v-coach').innerHTML = coachPage(coach); drawAdvice(); }
for (const kind of ['input', 'change']) $('#v-coach').addEventListener(kind, e => { const f = e.target as HTMLInputElement, name = f.dataset.coach as keyof typeof coach | undefined; if (!name) return; coach = { ...coach, [name]: f.value }; afterPress(drawAdvice); });
function startIdea(id: string): void {
  const i = IDEAS.find(x => x.id === id);
  if (!i) return;
  draft = { ...blank(!(store.sample && seenDemo)), kind: i.kind, name: i.vault, target: units(i.target), open: i.days ? plus(today(), i.days) : KINDS.december.open(), first: units(i.amount), planned: true, plan: { amount: units(i.amount), step: units(i.step ?? 0), every: i.every, gap: i.every === 'days' ? 3 : 1 } };
  location.hash = '#new';
}

/* Groups */
let groups: Group[] | null = null, invite: Preview | null = null;
const JOIN = 'breakday-join';
const waitingJoin = (): string | null => { try { const t = localStorage.getItem(JOIN); localStorage.removeItem(JOIN); return t && /^[\w-]{32}$/.test(t) ? t : null; } catch { return null; } };
/** The sample's group, so people can look before they join a real one. */
const demoGroup = (): Group => ({ id: '00000000-0000-4000-8000-000000000001', name: 'Family December', cover: 3, target: units(1200), deadline: iso(plus(today(), 200)), mine: true, link: null, saved: units(730),
  members: [{ id: 'a', name: prefs.displayName || 'You', me: true, saved: store.vaults[3]?.saved ?? 0n, vaultId: 3, showAmount: false }, { id: 'b', name: 'Tobi', me: false, saved: units(310), vaultId: null, showAmount: true }, { id: 'c', name: 'Kemi', me: false, saved: null, vaultId: null, showAmount: false }],
  reactions: [{ from: 'b', to: 'a', kind: 'fire', at: Date.now() - 2 * DAY }], milestones: [{ percent: 25, at: Date.now() - 30 * DAY }, { percent: 50, at: Date.now() - 6 * DAY }] });
const theGroup = () => groups?.find(g => `#group-${g.id}` === location.hash);
async function fetchGroups(): Promise<void> {
  if (store.sample) { groups ??= [demoGroup()]; showGroups(); return; }
  if (desk !== 'in') return;
  const mine = store.address;
  try { const next = await api.groups(); if (mine === store.address) { groups = next; afterPress(showGroups); } } catch (error) { if (!groups) say(error instanceof Shown ? error.message : 'We couldn’t get your groups.'); }
}
function showGroups(): void {
  if (view === 'groups') $('#v-groups').innerHTML = groupsPage(scene(), groups);
  if (view !== 'group') return;
  const g = theGroup();
  if (g) $('#v-group').innerHTML = groupPage(g);
  else if (loaded && store.sample) $('#v-group').innerHTML = '<h1>Your group</h1><p class="lead">Join, or come back the way you joined, to see it.</p><div class="row go"><a class="pill card2 big" href="#groups">Look at a sample group</a></div>';
  else if (loaded && groups && desk === 'in') location.hash = '#groups';
  else $('#v-group').innerHTML = groupsPage(scene(), null);
}
const NOT_HERE = 'This is the sample. Press Join to do it for real.';
/** Reads the parts of a group form that are on screen. Answers with a problem, or fills `into`. */
function readGroup(into: { plan?: GroupPlan; me?: InGroup }): string | null {
  const get = (n: string) => document.querySelector<HTMLInputElement>(`#sheet [name=${n}]`);
  if (get('gname')) {
    const target = parseUsd(get('gtarget')!.value), day = fromIso(get('gday')!.value), name = get('gname')!.value.trim();
    if (!name) return 'Give the group a name.';
    if (!target || target > MOST * 10n) return 'Type the goal, like 1,000.';
    if (!day || day <= today()) return 'Pick a day in the future.';
    into.plan = { name, target, deadline: iso(day), cover: Number(document.querySelector<HTMLInputElement>('#sheet [name=cover]:checked')?.value ?? 0) };
  }
  if (get('dname')) {
    const displayName = get('dname')!.value.trim();
    if (!displayName) return 'Add your name, so they know who you are.';
    into.me = { displayName, vaultId: Number(get('gvault')!.value), showAmount: get('gshow')!.checked };
  }
  return null;
}
const buttons = (yes: string) => `<p role="alert"></p><div class="st"><button class="pill dark big full" data-x="yes">${yes}</button><button class="pill soft big full" data-x="no">Not now</button></div>`;
async function groupForm(title: string, text: string, fields: string, yes: string): Promise<{ plan?: GroupPlan; me?: InGroup } | null> {
  const got: { plan?: GroupPlan; me?: InGroup } = {};
  return (await ask(`<h2>${title}</h2>${text && `<p>${text}</p>`}<div class="form">${fields}</div>${buttons(yes)}`, x => (x === 'yes' ? readGroup(got) : null))) === 'yes' ? got : null;
}
const openVaults = () => store.vaults.some(v => !v.closed);
async function newGroup(): Promise<void> {
  if (store.sample) return say(NOT_HERE);
  if (!openVaults()) return say('Start a vault first. A group adds up everyone’s own vaults.', 5000);
  const f = await groupForm('Start a group', '', planFields() + myFields(scene()), 'Start it');
  if (!f?.plan || !f.me) return;
  const r = await run('Starting your group.', () => api.startGroup(f.plan!, f.me!));
  if (!r.ok) return;
  await fetchGroups();
  location.hash = `#group-${r.value}`;
}
const groupAsk = (g: Group) => `Let’s save for “${g.name}” together on Breakday. Everyone keeps their own money.`;
async function groupAct(act: string): Promise<void> {
  const g = theGroup();
  if (!g) return;
  const me = g.members.find(m => m.me);
  if (act === 'group-add' && me?.vaultId !== null && me) return quick({ into: me.vaultId });
  if (store.sample) return say(NOT_HERE);
  const done = async (job: Promise<{ ok: boolean }>, text: string) => { if ((await job).ok) { await fetchGroups(); say(text); } };
  if (act === 'group-invite' && g.link) {
    const x = await ask(`<h2>Invite people</h2><p>Anyone with this link can join, up to 20 people. If it reaches the wrong person, stop it and you’ll get a new one.</p>${shareBox(`join-${g.link}`, groupAsk(g))}<button class="pill soft big full" style="margin-top:10px" data-x="new">Stop this link</button>`);
    if (x === 'new') await done(run('Making a new link.', () => api.newGroupLink(g.id)), 'The old link has stopped working');
  }
  if (act === 'group-me') { if (!openVaults()) return say('Start a new vault first.'); const f = await groupForm('Your settings', '', myFields(scene(), me as Member), 'Save'); if (f?.me) await done(run('Saving.', () => api.groupMe(g.id, f.me!)), 'Saved'); }
  if (act === 'group-edit') { const f = await groupForm('Change the goal', 'Everyone in the group will see it.', planFields(g), 'Save'); if (f?.plan) await done(run('Saving.', () => api.editGroup(g.id, f.plan!)), 'Saved'); }
  if (act === 'group-leave') {
    const x = await ask(`<h2>Leave “${esc(g.name)}”?</h2><p>Your vault and your money stay exactly as they are.${g.members.length === 1 ? ' You’re the only one here, so the group will be gone.' : g.mine ? ' The group passes to whoever joined next.' : ''}</p><div class="st"><button class="pill dark big full" data-x="no" autofocus>Stay</button><button class="pill soft big full" data-x="yes">Leave</button></div>`);
    if (x === 'yes' && (await run('Leaving.', () => api.leaveGroup(g.id))).ok) { groups = groups!.filter(y => y.id !== g.id); location.hash = '#groups'; say('You’ve left the group'); }
  }
}
const joinStep = () => (store.sample ? 'wallet' : desk !== 'in' ? 'sign' : !openVaults() ? 'vault' : 'ready');
async function joining(token: string): Promise<void> {
  if (store.sample && !(await join())) return;
  if (!(await signIn())) return guest();
  if (!openVaults()) { try { localStorage.setItem(JOIN, token); } catch { /* private mode */ } draft = blank(true); location.hash = '#new'; return; }
  const f = await groupForm('Join the group', 'They’ll see your name. They only see your amount if you show it.', myFields(scene()), 'Join');
  if (!f?.me) return guest();
  const r = await run('Joining.', () => api.joinGroup(token, f.me!));
  if (r.ok) { groups = null; location.hash = `#group-${r.value}`; }
}

/* Taking money out before the date, where the rule allows it */
async function takeOut(v: Vault): Promise<void> {
  const most = takeable(v);
  let sum = 0n;
  const x = await ask(`<h2>Take money out</h2><p>${v.rule === 'emergency' ? `You can do this once. Whatever you take now, even $1, uses up your one time. The rest needs the two-day wait.` : 'It goes straight to your wallet.'}</p><div class="form"><label>How much, in dollars? Up to ${usd(most)}<input class="type" name="amount" inputmode="decimal" autocomplete="off"></label><p class="hint" data-hint></p></div><p role="alert"></p><div class="st"><button class="pill dark big full" data-x="no">Leave it in</button><button class="pill soft big full" data-x="take">Take it out</button></div>`, pressed => {
    if (pressed !== 'take') return null;
    sum = parseUsd($<HTMLInputElement>('#sheet [name=amount]').value) ?? 0n;
    return !sum ? 'Type an amount like 12.50.' : sum > most ? `The most you can take is ${usd(most)}.` : null;
  });
  if (x !== 'take') return;
  const r = await run(APPROVE, () => store.take(v.id, sum));
  bar(); vault();
  if (r.ok) { hearSoon(); say(`${usd(sum)} is back in your wallet`); }
}
async function finishFlexible(v: Vault): Promise<void> {
  const x = await ask(`<h2>Finish “${esc(v.name)}”?</h2><p>All ${usd(v.saved)} goes to your wallet, and this vault is done. You can’t add to it again.</p><div class="st"><button class="pill dark big full" data-x="no" autofocus>Keep saving</button><button class="pill soft big full" data-x="yes">Finish it</button></div>`);
  if (x !== 'yes') return;
  const r = await run(APPROVE, () => store.open(v.id));
  if (r.ok) { opened = { id: v.id, amount: r.value }; hearSoon(); scrollTo({ top: 0, behavior: 'smooth' }); }
  bar(); vault();
}

/* Letting other people add money */
let pots: Pot[] = [], added: Added[] = [], cards: Card[] = [];
async function fetchGifts(): Promise<void> {
  if (store.sample || desk !== 'in') return;
  const mine = store.address;
  try { const [p, a, c] = await Promise.all([api.pots(), api.added(), api.cards()]); if (mine !== store.address) return; pots = p; added = a; cards = c; redraw(); } catch { /* the vault itself still works */ }
}
async function letIn(v: Vault): Promise<void> {
  if (!store.sample && !(await signIn())) return;
  const x = await ask(`<h2>Let others add money?</h2><p>Anyone with your link can add $1 or more. It’s yours as soon as they add it, and they can’t take it back. They can never open your vault.</p><div class="st"><button class="pill dark big full" data-x="yes" autofocus>Turn it on</button><button class="pill soft big full" data-x="no">Not now</button></div><small>The amounts and their wallets are public on Stellar. ${canAsk(v) ? 'If you ask to open early, nobody else can add until you change your mind.' : ''}</small>`);
  if (x !== 'yes') return;
  const r = await run(APPROVE, () => store.setAccepting(v.id, true));
  vault();
  if (r.ok) await sharePot(store.vaults.find(y => y.id === v.id)!);
}
async function sharePot(v: Vault): Promise<void> {
  if (store.sample) return say('In the sample there’s nobody to send it to. Press Join to get a real link.', 5000);
  if (!(await signIn())) return;
  let p = pots.find(y => y.vaultId === v.id);
  if (!p) {
    const input = { ownerName: '', showProgress: false };
    const x = await ask(`<h2>Make your link</h2><div class="form"><label>Your name, so they know who it is<input class="type" name="me" maxlength="40" autocomplete="given-name" value="${esc(prefs.displayName)}"></label><label class="tog"><span><b>Show my progress</b><small>As a percentage, never the amount</small></span><input type="checkbox" name="progress"></label></div><p role="alert"></p><div class="st"><button class="pill dark big full" data-x="make">Make the link</button><button class="pill soft big full" data-x="no">Not now</button></div>`, pressed => {
      if (pressed !== 'make') return null;
      input.ownerName = field('me').value.trim(); input.showProgress = field('progress').checked;
      return input.ownerName ? null : 'Add your name, so they know it’s you.';
    });
    if (x !== 'make') return;
    const r = await run('Making your link.', () => api.makePot(v.id, input));
    if (!r.ok) return;
    p = { vaultId: v.id, link: r.value, ...input };
    pots = [...pots, p];
    vault();
  }
  const x = await ask(`<h2>Share your link</h2><p>Anyone with it can add to “${esc(v.name)}”.</p>${shareBox(`add-${p.link}`, `I’m saving for “${v.name}” on Breakday. If you’d like to add something, here’s my link.`)}<button class="pill soft big full" style="margin-top:10px" data-x="stop">Stop this link</button>`);
  if (x === 'stop' && (await run('Stopping it.', () => api.stopPot(v.id))).ok) { pots = pots.filter(y => y.vaultId !== v.id); vault(); say('That link has stopped working'); }
}
/** Someone else's page: adding to a vault that isn't yours. */
let potView: PotView | null = null, giftView: GiftView | null = null, potDone = false;
const giving = { amount: '5', name: '', text: '' };
async function addToPot(token: string): Promise<void> {
  const p = potView!, sum = parseUsd(giving.amount);
  if (store.sample) { if (await join()) giving.name ||= prefs.displayName; return guest(); }
  if (!sum || sum < MIN_GIFT) return say('Type an amount of $1 or more.');
  if (p.owner === store.address) return say('This is your own vault. You can add money on its page.', 5000);
  if (!(await ready())) return;
  if (store.wallet === null) return say(unavailable);
  if (sum > store.wallet) return say(`You have ${usd(store.wallet)} in your wallet.`);
  const x = await ask(`<h2>Add ${usd(sum)}?</h2><p>It goes into ${esc(p.ownerName)}’s “${esc(p.name)}”, which opens on ${full(p.openAt)}. It’s theirs straight away, and you can’t get it back. ${ways(p.rule, esc(p.ownerName))}</p><div class="st"><button class="pill dark big full" data-x="yes">Add ${usd(sum)}</button><button class="pill soft big full" data-x="no">Not now</button></div>`);
  if (x !== 'yes') return;
  const r = await run(APPROVE, () => store.contribute(p.owner, p.vaultId, sum));
  if (!r.ok) { api.pot(token).then(fresh => { if (link?.token === token) { potView = fresh; afterPress(guest); } }).catch(() => {}); return; }
  const name = giving.name.trim(), text = giving.text.trim();
  potDone = true;
  guest();
  if (!name && !text) return;
  // The money is in either way. The words need to be known to come from the same wallet.
  if (!(await signIn()) || !(await run('Leaving your message.', () => api.note({ txHash: r.value, name: name || 'A friend', text }))).ok) return say('Your money is in, but your name and message weren’t saved.', 6000);
  giving.text = '';
  say('Your message is there too');
}

/* Money in and out of the wallet itself */
async function moneyIn(): Promise<void> {
  await settled();
  if (store.sample && !(await join())) return;
  // Stellar turns USDC away until a wallet is set up for it.
  if (store.state !== 'ready' && !(await ready())) return;
  if (store.state !== 'ready') return;
  const mine = store, until = Date.now() + 15 * 60_000;
  let had = mine.wallet, looking = false;
  const watch = setInterval(async () => {
    if (looking || document.hidden || Date.now() > until || store !== mine) return;
    looking = true;
    await mine.refresh().catch(() => {});
    looking = false;
    if (store !== mine) return;
    if (mine.wallet !== null && had !== null && mine.wallet > had) { const came = document.querySelector('#sheet [data-came]'), text = `${usd(mine.wallet - had)} is here`; if (came) came.textContent = text; else say(text, 6000); navigator.vibrate?.(50); redraw(); }
    if (mine.wallet !== null) had = mine.wallet;
    bar();
  }, 6000);
  try { await ask(receiveSheet(mine.address!)); } finally { clearInterval(watch); }
  bar();
  redraw();
}
async function moneyOut(to = ''): Promise<void> {
  await settled();
  if (store.sample && !(await join())) return;
  if (store.state !== 'ready' && !(await ready())) return;
  if (store.wallet === null) return say(unavailable);
  if (store.wallet <= 0n) {
    if ((await ask('<h2>Nothing to send yet</h2><p>Your wallet is empty. Money inside a vault comes back here when the vault opens.</p><div class="st"><button class="pill dark big full" data-x="in">Receive money</button><button class="pill soft big full" data-x="no">Not now</button></div>')) === 'in') await moneyIn();
    return;
  }
  const get = (n: string) => $<HTMLInputElement>(`#sheet [name=${n}]`).value.trim(), s: { to: string; amount: bigint; memo?: Memo } = { to: '', amount: 0n };
  const x = await ask(sendForm(store.wallet, to), pressed => {
    if (pressed !== 'next') return null;
    const amount = parseUsd(get('amount')), memo = get('memo');
    s.to = addressIn(get('to'));
    if (!s.to) return 'Paste their whole address. It starts with G and has 56 letters and numbers.';
    if (s.to === store.address) return 'That’s your own address.';
    if (!amount) return 'Type an amount like 12.50.';
    if (store.wallet === null) return unavailable;
    if (amount > store.wallet) return `You have ${usd(store.wallet)} to send.`;
    const type = /^\d+$/.test(memo) && get('kind') === 'id' ? 'id' : 'text';
    if (type === 'id' && !goodId(memo)) return 'That number is too long for a memo ID.';
    if (memoBytes(memo) > 28) return 'That memo is too long. It can have 28 letters.';
    s.amount = amount;
    if (memo) s.memo = { type, value: memo }; else delete s.memo;
    return null;
  });
  if (x !== 'next') return;
  const known = await run('Checking their wallet.', () => store.payee(s.to));
  if (!known.ok) return;
  if (!known.value.usdc) return say('That wallet isn’t set up for USDC, so it can’t get this. Nothing was sent.', 7000);
  if (known.value.needsMemo && !s.memo) return say('That address is shared by many people, so it needs a memo. Ask them for it, then try again. Nothing was sent.', 8000);
  // A passkey shows all of this itself, from the request it is about to sign.
  if (wallet?.name !== 'passkey' && (await ask(confirmSheet(s.to, s.amount, s.memo))) !== 'yes') return;
  const r = await run(APPROVE, () => store.pay(s.to, s.amount, s.memo));
  bar();
  redraw();
  if (r.ok) await ask(`<h2>Sent</h2><p>${usd(s.amount)} is with ${esc(s.to.slice(0, 4))}…${esc(s.to.slice(-4))}. ${store.wallet === null ? unavailable : `You have ${shown(store.wallet)} left in your wallet.`}</p><div class="st"><button class="pill dark big full" data-x="ok" autofocus>Done</button><a class="pill soft big full" href="${explorer(r.value)}" target="_blank" rel="noopener">See it on Stellar</a></div>`);
}
/** A memo that is only a number could be either kind, and the wrong kind can lose the money. */
$('#sheet').addEventListener('input', e => { const f = e.target as HTMLInputElement, row = document.querySelector<HTMLElement>('#sheet [data-memo-kind]'); if (row && f.name === 'memo') row.hidden = !/^\d+$/.test(f.value.trim()); });

/* Gifts */
function showGifts(): void { if (view === 'gifts') $('#v-gifts').innerHTML = loaded ? giftsPage(scene(), store.sample ? [{ giftId: 0, link: '', fromName: 'You', text: '', occasion: 'birthday' }] : cards) : failed ? RETRY : WAIT; }
$('#v-gifts').addEventListener('click', e => { if ((e.target as Element).closest('[data-retry]')) void load(); });
async function receive(): Promise<void> {
  if (store.sample) return say('Press Join first, so the gift knows where to go.', 5000);
  if (store.state !== 'ready' && !(await ready())) return;
  await offer('Receive a gift', 'Send this to the person who wants to give you something. It only has your wallet’s address, which can’t be used to take your money.', `give-${store.address!}`, 'If you’d like to send me a gift on Breakday, this link knows my wallet.');
}
async function giveGift(to = ''): Promise<void> {
  await settled();
  if (store.sample && !(await join())) return;
  if (!(await ready()) || !(await signIn())) return;
  if (view !== 'gifts') location.hash = '#gifts';
  const g: { gift?: NewGift; card?: CardText } = {}, get = (n: string) => $<HTMLInputElement>(`#sheet [name=${n}]`).value.trim();
  const x = await ask(`<h2>Give a gift</h2><p>Ask them to press “Receive a gift” on Breakday and send you their link, or paste their wallet address.</p>${giftForm(to)}<p role="alert"></p><div class="st"><button class="pill dark big full" data-x="next">Next</button><button class="pill soft big full" data-x="no">Not now</button></div>`, pressed => {
    if (pressed !== 'next') return null;
    const recipient = /G[A-Z2-7]{55}/.exec(get('to'))?.[0] ?? get('to'), amount = parseUsd(get('amount')), day = fromIso(get('day')), rule = get('rule') as 'wait' | 'strict', occasion = get('occasion') as Occasion;
    if (!isAddress(recipient)) return 'That isn’t a wallet address. It starts with G and has 56 letters and numbers.';
    if (recipient === store.address) return 'That’s your own wallet. Start a vault instead.';
    if (!amount || amount < MIN_GIFT) return 'Type an amount of $1 or more.';
    if (store.wallet === null) return unavailable;
    if (amount > store.wallet) return `You have ${usd(store.wallet)} in your wallet.`;
    if (!day || day <= today()) return 'Pick a day in the future.';
    if (rule === 'strict' && daysUntil(day.getTime()) > STRICT_DAYS) return 'If it can’t be opened early, the day must be within a year.';
    if (!get('from')) return 'Add your name, so they know it’s from you.';
    g.gift = { recipient, amount, openAt: day.getTime(), rule, kind: OCCASIONS[occasion].kind, name: occasion === 'other' ? 'A gift' : OCCASIONS[occasion].name };
    g.card = { fromName: get('from'), text: get('text'), occasion };
    return null;
  });
  if (x !== 'next' || !g.gift || !g.card) return;
  const gift = g.gift, able = await run('Checking their wallet.', () => store.canHold(gift.recipient));
  if (!able.ok) return;
  if (!able.value) { await ask('<h2>Their wallet isn’t ready yet</h2><p>It can’t hold USDC yet. Ask them to open Breakday, connect that wallet, and press “Receive a gift”. That sets it up.</p><button class="pill dark big full" data-x="ok" autofocus>Okay</button>'); return; }
  const sure = await ask(`<h2>Lock ${usd(gift.amount)} for them?</h2><p>It’s for the wallet <b class="addr">${esc(gift.recipient)}</b>. Check it’s the right one.</p><p>It opens on ${full(gift.openAt)}. ${gift.rule === 'strict' ? 'They can’t open it before then.' : 'If they need it sooner, they ask and wait two days.'} You can take it back until they accept. After that it’s theirs for good.</p><div class="st"><button class="pill dark big full" data-x="yes">Lock the gift</button><button class="pill soft big full" data-x="no">Not now</button></div>`);
  if (sure !== 'yes') return;
  const r = await run(APPROVE, () => store.give(gift));
  bar(); showGifts();
  if (r.ok) await shareCard(r.value, g.card);
}
async function shareCard(id: number, words?: CardText): Promise<void> {
  if (store.sample) return say(NOT_HERE);
  if (!(await signIn())) return;
  let card = cards.find(c => c.giftId === id);
  if (!card || words) {
    const text = words ?? { fromName: prefs.displayName.trim() || 'A friend', text: '', occasion: 'other' as const }, r = await run('Making the card.', () => api.makeCard(id, text));
    if (!r.ok) return;
    card = { giftId: id, link: r.value, ...text };
    cards = [...cards.filter(c => c.giftId !== id), card];
    showGifts();
  }
  await offer('Send them the card', 'They open it, connect their wallet, and accept. Only the wallet you chose can accept it.', `gift-${card.link}`, `${OCCASIONS[card.occasion].line}! I’ve put something away for you on Breakday.`);
}
async function takeGiftBack(id: number): Promise<void> {
  const g = store.gifts.find(x => x.id === id);
  if (!g) return;
  if (store.sample) return say(NOT_HERE);
  const x = await ask(`<h2>Take this gift back?</h2><p>${usd(g.amount)} goes back to your wallet, and their card stops working. If they’ve just accepted it, it stays theirs.</p><div class="st"><button class="pill dark big full" data-x="no" autofocus>Leave it for them</button><button class="pill soft big full" data-x="yes">Take it back</button></div>`);
  if (x !== 'yes') return;
  const r = await run(APPROVE, () => store.takeBack(id));
  bar(); showGifts();
  if (r.ok) say(`${usd(g.amount)} is back in your wallet`);
}
async function acceptGift(token: string): Promise<void> {
  const g = giftView!;
  if (store.state !== 'ready' && !(await ready())) return;
  const r = await run(APPROVE, () => store.accept(g.giver, g.giftId));
  if (r.ok) { hearSoon(); location.hash = `#vault-${r.value}`; say('It’s yours. Here’s your vault.', 5000); return; }
  api.card(token).then(fresh => { if (link?.token === token) { giftView = fresh; afterPress(guest); } }).catch(() => {});
}

/* Wrapped */
let story = 0, turning = 0, mask = false;
function tell(): void {
  clearTimeout(turning);
  const s = scene(), year = yearOf(s), all = loaded ? stories(s, skips, year) : [], card2 = all[story];
  $('#wrap-bars').innerHTML = all.map((_, i) => `<i class="${i < story ? 'past' : i === story ? 'now' : ''}"></i>`).join('');
  place($('#wrap-mid'), 0.08, $('#sky-wrapped'));
  if (!card2) {
    lead({ R: phone() ? 0.36 : 0.255, cy: 0.08, glow: 0.3 }, 4);
    $('#wrap-mid').innerHTML = '<b class="s">Not yet</b><span>Your year shows here after your first deposit.</span>';
    $('#wrap-low').innerHTML = `${!store.sample && desk !== 'in' && desk !== 'off' ? '<button type="button" class="pill white big" data-act="sign">Sign in to see it</button>' : ''}<a class="pill glass big" href="#vaults">Your vaults</a>`;
    return;
  }
  const hide = mask || prefs.hideBalance;
  lead({ cy: 0.08, ...card2.look, R: phone() ? 0.36 : 0.255 }, 3);
  $('#wrap-mid').innerHTML = `<span>${esc(card2.small)}</span><b class="s">${esc(bigOf(card2, hide))}</b><span>${esc(card2.under)}</span>`;
  $('#wrap-low').innerHTML = `<div class="row"><button type="button" class="pill white big" data-act="wrap-share">Share this card</button><button type="button" class="pill glass big" data-act="wrap-hide" aria-pressed="${hide}">${hide ? 'Show amounts' : 'Hide amounts'}</button></div><a class="quiet" href="#vaults">Close</a>`;
  if (!calm() && story < all.length - 1) turning = window.setTimeout(() => { if (view === 'wrapped' && !document.hidden && !document.activeElement?.closest('#wrap-low')) { story++; tell(); } }, 6000);
}
$('#sky-wrapped').addEventListener('click', e => { const by = (e.target as HTMLElement).dataset.story; if (by) { story = clamp(story + Number(by), 0, Math.max(0, stories(scene(), skips, yearOf(scene())).length - 1)); tell(); } });
async function shareStory(): Promise<void> {
  clearTimeout(turning);
  const card2 = stories(scene(), skips, yearOf(scene()))[story];
  if (!card2) return;
  await document.fonts.ready;
  const blob = await new Promise<Blob | null>(r => { picture(card2, mask || prefs.hideBalance).toBlob(r, 'image/png'); });
  if (!blob) { say('We couldn’t make the picture. Try again.'); return; }
  const file = new File([blob], 'Breakday wrapped.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (error) { if ((error as Error).name === 'AbortError') return; } }
  save(file.name, blob, 'image/png');
  say('Saved. Add it to your story or status.');
}

/* On the phone */
async function putOnPhone(): Promise<void> {
  if (canInstall() === 'ask') { if (await install()) say('Breakday is on your device'); refreshView(); return; }
  await ask('<h2>Add it to your Home Screen</h2><ol class="how"><li>Press <b>Share</b>, the square with an arrow pointing up.</li><li>Scroll down and choose <b>Add to Home Screen</b>.</li><li>Press <b>Add</b>, then open Breakday from its new icon.</li></ol><p>You’ll connect your wallet once more there, because the app keeps its own memory.</p><button class="pill dark big full" data-x="ok" autofocus>Got it</button>');
}
async function tapsOn(): Promise<void> {
  // Browsers only ask right after a press, so this comes before signing in.
  const yes = await allowTaps().catch(() => false);
  if (!yes) { await lookAtTaps(pushKey); refreshView(); say('This device didn’t allow notifications.'); return; }
  if (!(await signIn())) return;
  const r = await run('Turning them on.', startTaps);
  refreshView();
  if (r.ok) say('Notifications are on. One is on its way to you.');
}
let pushKey: string | null = null, refreshApp: (() => void) | null = null;
startDevice({
  changed: () => { if (view === 'profile') redraw(); },
  newer: refresh => { refreshApp = refresh; $('#newer').innerHTML = '<span>There’s a newer Breakday.</span><button type="button" data-act="newer">Refresh</button>'; },
  // The home page has nothing to lose, so it updates by itself when nobody is looking.
  idle: () => view === 'home' && !$<HTMLDialogElement>('#sheet').open,
  go: to => { location.hash = to; },
});

/* How it works */
const TOUR: [string, string][] = [
  ['Pick something worth waiting for', 'Rent, school fees, December. Give it a goal and the day it should open.'],
  ['Feed it a little', 'Put in what you can, when you can. The light gets brighter as you get closer.'],
  ['Choose a withdrawal rule', 'Decide how much access you need before your date. You cannot change this rule after locking.'],
  ['Check before locking', 'A two-day wait lets you cancel an early request. A strict lock allows no early withdrawals, even in an emergency.'],
  ['Find your way around', 'Vaults holds your savings. Insights shows your progress. “How it works” in Help brings this guide back.'],
];
async function tour(): Promise<void> {
  setPrefs({ toured: true });
  for (let i = 0; i < TOUR.length;) {
    const [title, text] = TOUR[i]!, end = i === TOUR.length - 1;
    const x = await ask(`<div class="ring r${i}" aria-hidden="true"><i></i></div><h2>${title}</h2><p>${text}</p><div class="steps" role="img" aria-label="${i + 1} of ${TOUR.length}">${TOUR.map((_, n) => `<i class="${n <= i ? 'on' : ''}"></i>`).join('')}</div><div class="st"><button class="pill dark big full" data-x="next" autofocus>${end ? (store.sample ? 'Try locking one' : 'Got it') : 'Next'}</button><button class="pill soft big full" data-x="${i ? 'back' : 'skip'}">${i ? 'Back' : 'Skip'}</button></div>`);
    if (x === 'next') { if (end && store.sample) { draft = blank(); location.hash = '#new'; } i++; } else if (x === 'back') i--; else return;
  }
}

/** The currency legs are simulations. The existing vault and wallet are the sole ledger. */
async function transfer(direction: Direction) {
  const source = store, pageAtStart = location.hash;
  if (!loaded || source instanceof SeenStore) { say('Reconnect and refresh your vaults first.'); return; }
  if (direction === 'deposit' && source.wallet === null) return say(unavailable);
  const order = await drawer(source, direction, isReady, current());
  if (!order || store !== source || busy || location.hash !== pageAtStart) return;
  if (order === 'new') { draft = blank(!source.sample); location.hash = '#new'; return; }
  if (order === 'fund') {
    if (!source.sample && await ready() && store === source && location.hash === pageAtStart) await transfer(direction);
    else if (source.sample) say('Open a sample vault to refill your sample wallet.');
    return;
  }
  if ('visit' in order) {
    if (current()?.id === order.visit) document.querySelector('[data-do=early]')?.scrollIntoView({block:'center'});
    else location.hash = `#vault-${order.visit}`;
    return;
  }
  const { vault: selected, amount, kind } = order;
  const result = await run(APPROVE, async () => {
    if (!source.sample) await source.refresh();
    const live = source.vaults.find(v => v.id === selected.id);
    if (!live || store !== source || location.hash !== pageAtStart) throw new Shown('Reopen your vault and try again.');
    if (direction === 'deposit' && source.wallet === null) throw new Shown(unavailable);
    const check = access(live, direction, source.wallet, isReady(live));
    if (check.kind !== kind || amount > check.max || (kind === 'open' && check.max !== amount)) {
      throw new Shown('Your balance or lock changed. Review a fresh amount.');
    }
    if (kind === 'open') return source.open(live.id);
    if (kind === 'take') await source.take(live.id, amount);
    else await source.deposit(live.id, amount);
    return amount;
  });
  if (store !== source) return;
  if (result.ok) {
    if (kind === 'open') opened = { id: selected.id, amount: result.value };
    keep(source);
    hearSoon();
  }
  bar();
  redraw();
  if (result.ok && location.hash === pageAtStart) await receipt(order, result.value, source.sample);
}

async function actionMenu(kind:string) {
  const previous=location.hash, source=store;
  const menu: [string, string][] = kind==='actions' ? [['new','Create a vault'],['add','Add money'],['gifts','Give a gift'],['groups','Savings groups'],['skip','I didn’t spend it'],['explore','Explore all tools']] :
    kind==='add-menu' ? [['quick','Save from my wallet'],['deposit','Simulate a bank or mobile deposit'],['receive','Receive into my wallet'],['new','Create a vault']] :
    [['send','Send'],['receive','Receive']];
  const title=kind==='actions'?'Quick actions':kind==='add-menu'?'Add money':'Transfer';
  const action=await ask(`<h2>${title}</h2><p>${store.sample?'Sample only. No real money moves.':'Test USDC only. No bank payments.'}</p>
    <div class="st">${menu.map(([key,label],i)=>`<button class="pill ${i?'soft':'dark'} full big" data-x="${key}" ${store.wallet === null && ['quick','deposit','send','skip'].includes(key) ? 'disabled' : ''}>${label}</button>`).join('')}
    <button class="pill soft full" data-x="cancel">Cancel</button></div>`);
  if(previous!==location.hash || source!==store)return;
  if(action==='quick')return quick();
  if(action==='deposit')return transfer('deposit');
  if(action==='receive')return moneyIn();
  if(action==='send')return moneyOut();
  if(action==='skip')return quick({skip:true});
  if(action==='add')return actionMenu('add-menu');
  if(action && ['new','gifts','groups','explore'].includes(action)) location.hash='#'+action;
}
/* Buttons that can be on any page */
document.addEventListener('click', async e => {
  const b = (e.target as Element).closest<HTMLElement>('[data-act],[data-filter],[data-range],[data-archive],[data-face],[data-turn],[data-idea],[data-way],[data-again],[data-cheer],[data-kick],[data-copy],[data-send],[data-card],[data-back]');
  if (!b || busy || b.closest('#film')) return;
  const { act, filter: f, range: r, archive, face } = b.dataset;
  if(act && ['actions','add-menu','transfer-menu'].includes(act))return actionMenu(act);
  if(act==='history'){insightTab='Activity';location.hash='#insights';return}
  if(act==='mark-read'){
    setPrefs({noticesSeenAt:Math.floor(Date.now()/1000)});
    refreshView(); say('All caught up'); return;
  }
  if (act === 'profile-photo') {
    if (store.sample || (!wallet && desk !== 'in')) {
      const action=await ask('<h2>Profile picture</h2><p>Join Breakday to add a photo. Only accepted friends can see it.</p><div class="st"><button class="pill dark full" data-x="join">Join Breakday</button><button class="pill soft full" data-x="cancel">Cancel</button></div>');
      if (action==='join' && await join()) renderProfile();
      return;
    }
    const address=store.address;
    if (address && await signIn() && store.address===address && view==='profile') {
      updateSocial(address);
      await editPhoto(address);
    }
    return;
  }
  if (act === "open-chat") { if (!wallet) return say("Join Breakday to use chat."); if (await signIn()) openChat(); return; }
  if (f) { filter = f as Filter; list(); $(`#v-vaults [data-filter="${f}"]`).focus({ preventScroll: true }); }
  if (r) { range = r as Range; page = 1; showInsights(); $(`#v-insights [data-range="${r}"]`).focus({ preventScroll: true }); }
  if (archive) { const id = Number(archive); setPrefs({ archived: prefs.archived.includes(id) ? prefs.archived.filter(x => x !== id) : [...prefs.archived, id] }); list(); }
  if (face) { setPrefs({ avatar: Number(face) }); refreshView(); $(`#v-profile [data-face="${face}"]`).focus({ preventScroll: true }); }
  if (act === 'hide') { setPrefs({ hideBalance: !prefs.hideBalance }); if (view === 'vault') vault(); else refreshView(); bar(); document.querySelector<HTMLElement>('main [data-act=hide]')?.focus({ preventScroll: true }); }
  if (b.dataset.turn) { const p = plans.find(x => x.vaultId === Number(b.dataset.turn)); if (p) await quick({ into: p.vaultId, amount: nextTurn(p, scene().moments ?? []).amount }); }
  if (b.dataset.idea) startIdea(b.dataset.idea);
  if (b.dataset.way) { coach.by = b.dataset.way; showCoach(); }
  if ('again' in b.dataset) { const v = current(); if (v) { draft = { ...blank(!store.sample), kind: v.kind, name: v.name, target: v.target, open: again(v), planned: true, first: units(5) }; if (v.name !== KINDS[v.kind].name) draft.kind = 'other'; location.hash = '#new'; } }
  if (act === 'coach-go') { const h = hopes(); if (h) { draft = { ...blank(true), kind: 'other', target: h.target, open: h.by, first: h.have > 0n ? h.have : units(5), planned: true }; if (store.sample && seenDemo) draft.live = false; location.hash = '#new'; } }
  if (act === 'group-new') await newGroup();
  else if (act?.startsWith('group-')) await groupAct(act);
  if (act === 'give') await giveGift();
  if (act === 'receive') await receive();
  if (act === 'fx-deposit' || act === 'fx-withdraw') return transfer(act === 'fx-deposit' ? 'deposit' : 'withdraw');
  if (act === 'money-in') await moneyIn();
  if (act === 'money-out') await moneyOut();
  if (b.dataset.card) await shareCard(Number(b.dataset.card));
  if (b.dataset.back) await takeGiftBack(Number(b.dataset.back));
  if (act === 'wrap-share') await shareStory();
  if (act === 'wrap-hide') { if (prefs.hideBalance) setPrefs({ hideBalance: false }); mask = mask || b.getAttribute('aria-pressed') === 'true' ? false : true; tell(); }
  if (b.dataset.copy) { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch { b.textContent = b.dataset.copy; } }
  if (b.dataset.send) navigator.share({ text: b.dataset.text ?? '', url: b.dataset.send }).catch(() => {});
  if (b.dataset.cheer) {
    const g = groups?.find(x => `#group-${x.id}` === location.hash), to = b.dataset.to!, kind = b.dataset.cheer as Cheer;
    if (g && store.sample) { g.reactions.unshift({ from: 'a', to, kind, at: Date.now() }); showGroups(); say(`${CHEERS[kind]} sent`); }
    else if (g && (await run('Sending it.', () => api.cheer(g.id, to, kind))).ok) { await fetchGroups(); say(`${CHEERS[kind]} sent`); }
  }
  if (b.dataset.kick) {
    const g = groups?.find(x => `#group-${x.id}` === location.hash), m = g?.members.find(x => x.id === b.dataset.kick);
    if (g && m && store.sample) say(NOT_HERE);
    else if (g && m && (await ask(`<h2>Remove ${esc(m.name)}?</h2><p>They leave the group and its total. Their vault and money aren’t affected.</p><div class="st"><button class="pill dark big full" data-x="no" autofocus>Keep them</button><button class="pill soft big full" data-x="yes">Remove</button></div>`)) === 'yes' && (await run('Removing them.', () => api.kick(g.id, m.id))).ok) { await fetchGroups(); say('Removed'); }
  }
  if (act === 'skip') await quick({ skip: true });
  if (act === 'quick') await quick();
  if (act === 'sign') await signIn();
  if (act === 'join' && (await join())) { location.hash = '#vaults'; route(); }
  if (act === 'mail') { await reminders(); refreshView(); }
  if (act === 'erase') await eraseAll();
  if (act === 'reset') { forgetPrefs(); refreshView(); say('Cleared'); }
  if (act === 'out') await goodbye();
  if (act === 'keep-copy') await keepCopy();
  if (act === 'again') await load();
  if (act === 'install') await putOnPhone();
  if (act === 'taps-on') await tapsOn();
  if (act === 'taps-off') { const r = await run('Turning them off.', stopTaps); refreshView(); if (r.ok) say('Notifications are off on this device'); }
  if (act === 'newer') { b.setAttribute('disabled', ''); refreshApp?.(); }
  if (act === 'tour') await tour();
  if (act === 'more') { page++; showInsights(); }
  if (act === 'copy') { try { await navigator.clipboard.writeText(store.address!); say('Copied'); } catch { say('Your browser didn’t allow copying. You can select it instead.'); } }
  if (act === 'csv' || act === 'pdf') {
    const s = scene(), [from, to] = dates(range, custom, s.moments ?? []), some = (s.moments ?? []).filter(m => m.at >= from && m.at < to), name = (id: number) => store.vaults.find(v => v.id === id)?.name ?? 'A vault', file = `Breakday history ${iso(today())}`;
    if (act === 'csv') save(`${file}.csv`, csv(some, name), 'text/csv;charset=utf-8');
    else save(`Breakday Statement ${iso(today())}.pdf`, pdf(some, name, store.sample ? 'Breakday sample history' : 'Your Breakday history', `${full(from)} to ${full(plus(to, -1))}${store.address ? `. Wallet ${store.address}` : ''}`), 'application/pdf');
  }
});

/* One vault */
let amount = units(5), typed = '';
/** The light always fits between the bar and the words below it, on any screen. The page grows when there isn't room for both. */
let room = { R: 0.3, cy: 0.1 };
const spot = () => room;
function fit(stage: HTMLElement, low: HTMLElement, mid: HTMLElement, most: number, least: number): void {
  const above = $('#bar').offsetTop + $('#bar').offsetHeight, words = low.offsetHeight;
  stage.style.minHeight = `${Math.ceil(above + words + least * 2.8)}px`;
  const box = stage.getBoundingClientRect(), small = Math.min(box.width, box.height), space = box.height - words - above, r = Math.min(most, space / 2.8);
  room = { R: r / small, cy: (box.height / 2 - above - space / 2) / small };
  mid.classList.add('fit');
  mid.style.setProperty('--r', `${r}px`);
  place(mid, room.cy, stage);
}
const fitVault = () => fit($('#sky-vault'), $('#vault-low'), $('#vault-mid'), innerWidth <= 600 ? 116 : innerWidth <= 900 ? 170 : 236, 100);
const place = (el: HTMLElement, cy: number, box: HTMLElement) => { const r = box.getBoundingClientRect(); el.style.top = 50 - cy * 100 * Math.min(r.width, r.height) / r.height + '%'; };
const current = () => store.vaults.find(v => `#vault-${v.id}` === location.hash);
const pose = (v: Vault): Look => ({ ...look(v), ...spot(), flare: isReady(v) ? 0.8 : 0 });

function vault(): void {
  // An async refresh can arrive after the hash changes but before its hashchange handler.
  // Do not let an obsolete vault render redirect a person away from their new page.
  if (!/^#vault-\d+$/.test(location.hash)) return;
  const mid = $('#vault-mid'), low = $('#vault-low'), side = $('#vault-side');
  $('#v-vault').classList.remove('lit');
  if (!loaded) { mid.innerHTML = low.innerHTML = ''; side.innerHTML = failed ? RETRY : WAIT; fitVault(); lead({ ...spot(), glow: 0.2, spread: 0.2 }); return; }
  const v = current();
  if (!v) { location.hash = '#vaults'; return; }
  const day = isReady(v), gone = opened?.id === v.id;
  mid.style.opacity = '1';
  if (v.closed) {
    $('#v-vault').classList.add('lit');
    mid.innerHTML = '';
    low.innerHTML = `<h2>${balance(gone ? opened!.amount : v.saved)} ${gone ? 'is yours.' : 'was yours.'}</h2><p>${gone ? 'It’s back in your wallet.' : 'You opened this vault and took the money out.'}</p><div class="row"><button class="pill white big" data-again>Start the next one</button><a class="pill glass big" href="#new">Save for something else</a></div>`;
    lead({ R: 0.5, cy: 0.1, glow: 2, spread: 1.2, blade: 1, iris: 1, flood: 1 }, 3);
    side.innerHTML = (log(v) || facts(v)) + addedCard(v, undefined, added, false) + friendCard(v);
    return;
  }
  mid.innerHTML = `<b>${balance(v.saved)}</b><span>${day ? 'The day has come' : `opens ${untilText(opensAt(v))}`}</span>`;
  low.innerHTML = day ? '<button class="hold" id="open-it" type="button"><i></i><span>Hold or tap to open</span></button>' : '';
  fitVault();
  lead(pose(v), 5);
  const f = share(v) * 100;
  const head = `<div class="card"><div class="top"><h1>${esc(v.name)}</h1>${eye()}</div>${badge(v.kind, 'lg')}<div class="prog" role="img" aria-label="${Math.floor(f)}% saved"><i style="width:${f}%;--w:${1e4 / Math.max(f, 1)}%"></i></div><p class="soft">${Math.floor(f)}% saved · ${full(opensAt(v))}<br>${left(v) ? `${balance(left(v))} to go, out of ${balance(v.target)}` : `You reached ${balance(v.target)}`}${referenceAmount(v.saved) ? `<br>${balance(v.saved)} is ${referenceAmount(v.saved)}` : ''}</p>${standing(v, day)}</div>`;
  const short = store.wallet === null || amount > store.wallet;
  const add = `<div class="card"><h3>Quick add from wallet</h3><div class="amts" role="group" aria-label="How much to add">${PRESETS.map(a => `<button type="button" data-amt="${a}" aria-pressed="${!typed && units(a) === amount}">$${a}</button>`).join('')}</div><input class="type" id="v-amt" inputmode="decimal" autocomplete="off" aria-label="Or type an amount in dollars" placeholder="Or type an amount" value="${esc(typed)}"><button class="pill dark big full" data-do="add" ${short ? 'disabled' : ''}>${addText()}</button>${store.sample ? '' : '<button type="button" class="quiet more" data-act="money-in">Put money in your wallet</button>'}</div>`;
  const early = v.earlyAt && !day ? `<div class="card"><h3>Opens early, ${esc(withTime(v.earlyAt))}</h3><p class="soft">You can still change your mind.</p><button class="pill dark" style="margin-top:14px" data-do="undo">Keep it shut</button></div>` : '';
  const accessLink=day||v.earlyAt||!canAsk(v)?'':'<button class="pill soft full" data-do="early">Ask to open it early</button>';
  const options=`<div class="card vault-actions"><h3>${RULES[v.rule].name}</h3><p class="soft">${day?'Your full balance is ready.':v.rule==='emergency' && v.shareUsed?'You used your emergency withdrawal. You can still ask to open the vault after a two-day wait.':esc(RULES[v.rule].long(v.percent))}</p>${transferButtons(store.wallet !== null && !day && !v.earlyAt)}${accessLink}</div>`;
  side.innerHTML = head + early + options + (serviceOn && !store.sample ? '<a class="pill soft full" href="#founding">Founding 100 · Progress & feedback</a>' : '') + (day ? `<div class="card"><h3>${v.earlyAt && v.openAt > Date.now() ? 'Your wait is over' : 'You made it'}</h3><p class="soft">Hold to open, or tap and confirm. All ${shown(v.saved)} goes straight to your wallet.</p></div>` : outCard(v) + add + autoOf(v) + planOf(v) + addedCard(v, pots.find(p => p.vaultId === v.id), added, store.sample || v.id >= SECOND) + friendCard(v) + facts(v)) + log(v)
    + (store.sample && !day ? `<p class="demo">Only in the sample: <button data-do="skip">${v.earlyAt ? 'skip the two days' : 'skip to the day'}</button></p>` : '');
  if (day) hold($('#open-it'), p => {
    nudge({ blade: Math.min(1, p * 4), iris: p * 0.42, flare: 0.8 + p * 0.4, glow: look(v).glow + p * 0.6, R: pose(v).R * (1 + p * 0.12) }, 14);
    mid.style.opacity = String(1 - clamp(p * 5));
  }, async () => {
    const r = await run(APPROVE, () => store.open(v.id));
    if (r.ok) { hearSoon(); if (store.sample) setTimeout(() => void celebrate(), 2600); opened = { id: v.id, amount: r.value }; scrollTo({ top: 0, behavior: 'smooth' }); }
    bar();
    vault();
  });
}
/** The moment someone changes their mind: the light flares, the days roll back and the date is named. */
function keptShut(): void {
  const v = current();
  if (!v) return say('Good. It stays shut.');
  say(`Good. It stays shut. Your date is back: ${full(opensAt(v))}.`, 4800, 'kept');
  if (calm()) return;
  scrollTo({ top: 0, behavior: 'smooth' });
  nudge({ glow: pose(v).glow + 1, flare: 2 }, 6);
  setTimeout(() => { if (current()?.id === v.id) lead(pose(v), 2.5); }, 700);
  const label = $('#vault-mid').querySelector('span'), last = label?.textContent ?? '', days = daysUntil(opensAt(v));
  if (!label || days <= 2 || !last.includes(`${days} days`)) return;
  const from = performance.now();
  const roll = (t: number) => {
    if (!label.isConnected) return;
    const p = clamp((t - from) / 1100);
    label.textContent = p < 1 ? last.replace(`${days} days`, `${Math.round(2 + (days - 2) * (1 - (1 - p) ** 3))} days`) : last;
    if (p < 1) requestAnimationFrame(roll);
  };
  requestAnimationFrame(roll);
}
const addText = () => store.wallet === null ? 'Balance unavailable' : (amount > store.wallet ? 'Not enough in your wallet' : `Add ${usd(amount)}`);
const facts = (v: Vault) => `<div class="card"><dl><div><dt>${v.closed ? 'Date you chose' : 'Opens'}</dt><dd>${full(v.openAt)}</dd></div>${left(v) && !v.closed ? `<div><dt>To get there</dt><dd>${balance(perWeek(left(v), daysUntil(v.openAt)))} a week</dd></div>` : ''}${v.closed ? '' : `<div><dt>Kind of lock</dt><dd>${RULES[v.rule].name}</dd></div>`}${v.giver ? `<div><dt>A gift from</dt><dd>${esc(brief(v.giver))}</dd></div>` : ''}<div><dt>Started</dt><dd>${full(v.createdAt)}</dd></div>${v.friend ? `<div><dt>Friend</dt><dd>${esc(v.friend)}</dd></div>` : ''}</dl></div>`;
function log(v: Vault): string {
  const history = extras.get(v.id)?.history;
  if (!store.sample && history?.length) return `<div class="card"><h3>What happened</h3><dl>${history.slice(0, 8).map(m => `<div><dt>${full(m.at * 1000)}</dt><dd>${esc(MOMENTS[m.type] ?? m.type)}${m.amount ? ` ${shown(BigInt(m.amount))}` : ''}</dd></div>`).join('')}</dl></div>`;
  if (!v.log) return '';
  const older = v.log.slice(4).reduce((a, x) => a + x.amount, 0n);
  return `<div class="card"><h3>What you put in</h3><dl>${v.log.slice(0, 4).map(x => `<div><dt>${full(x.at)}</dt><dd>${shown(x.amount)}</dd></div>`).join('')}${older ? `<div><dt>Before that</dt><dd>${shown(older)}</dd></div>` : ''}</dl></div>`;
}
$('#vault-side').addEventListener('change', async e => {
  const box = e.target as HTMLInputElement, v = current(), f = v && friends.get(v.id);
  if (!box.dataset.share || !v || !f) return;
  const next = { progress: box.dataset.share === 'progress' ? box.checked : f.shareProgress, amount: box.dataset.share === 'amount' ? box.checked : f.shareAmount }, r = await run('Saving.', () => api.share(v.id, next));
  if (r.ok) { friends.set(v.id, { ...f, shareProgress: next.progress, shareAmount: next.amount }); say('Saved'); }
  box.blur();
  vault();
});
$('#vault-side').addEventListener('input', e => {
  const field = e.target as HTMLInputElement;
  if (field.id !== 'v-amt') return;
  typed = field.value;
  const value = parseUsd(typed), button = $<HTMLButtonElement>('#vault-side [data-do=add]');
  if (value) amount = value;
  button.disabled = !value || store.wallet === null || value > store.wallet;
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
    if (store.wallet === null) return say(unavailable);
    const sum = amount, r = await run(APPROVE, () => store.deposit(v.id, sum));
    bar();
    vault();
    if (!r.ok) return;
    typed = '';
    vault();
    hearSoon();
    say(`${usd(sum)} is in`);
    want.stream = now.stream = 1;
    clearTimeout(rain);
    rain = window.setTimeout(() => { want.stream = 0; }, 1500);
    const logo = $('.logo');
    logo.classList.remove('fed');
    void logo.offsetWidth;
    logo.classList.add('fed');
  }
  if (action === 'auto') await setAuto(v);
  if (action === 'auto-stop') await stopAuto(v);
  if (action === 'plan') await makePlan(v);
  if (action === 'take') await takeOut(v);
  if (action === 'finish') await finishFlexible(v);
  if (action === 'accept-on') await letIn(v);
  if (action === 'pot') await sharePot(v);
  if (action === 'accept-off') { const r = await run(APPROVE, () => store.setAccepting(v.id, false)); vault(); if (r.ok) say('Turned off. Nobody else can add money.'); }
  if (action === 'turn') { const p = plans.find(x => x.vaultId === v.id); if (p) await quick({ into: v.id, amount: nextTurn(p, scene().moments ?? []).amount }); }
  if (action === 'pause' || action === 'resume') { const p = plans.find(x => x.vaultId === v.id); if (p && (await keepPlanFor({ ...p, paused: action === 'pause' }))) say(action === 'pause' ? 'Paused. No reminders until you resume.' : 'Your plan is running again'); }
  if (action === 'unplan') {
    const choice = await ask('<h2>Stop this plan?</h2><p>We’ll stop reminding you. What you’ve saved stays exactly where it is.</p><div class="st"><button class="pill dark big full" data-x="no" autofocus>Keep it</button><button class="pill soft big full" data-x="yes">Stop the plan</button></div>');
    if (choice === 'yes' && (store.sample || (await run('Stopping it.', () => api.dropPlan(v.id))).ok)) { plans = plans.filter(x => x.vaultId !== v.id); vault(); say('Stopped'); }
  }
  if (action === 'meet') void meet();
  if (action === 'friend') await chooseFriend(v);
  if (action === 'relink') { const f = friends.get(v.id); if (f?.link) await offer(`Send it to ${esc(f.firstName)}`, 'Only send it to them. Whoever opens it can answer.', `friend-${f.link}`, FRIEND_ASK(v)); }
  if (action === 'unfriend') {
    const name = friends.get(v.id)?.firstName ?? 'your friend';
    const choice = await ask(`<h2>Remove ${esc(name)}?</h2><p>They won’t hear about this vault any more, and their link stops working.</p><div class="st"><button class="pill dark big full" data-x="no" autofocus>Keep them</button><button class="pill soft big full" data-x="yes">Remove</button></div>`);
    if (choice === 'yes' && (await run('Removing them.', () => api.remove(v.id))).ok) { await meet(); say(`${name} is removed`); }
  }
  if (action === 'undo') { const r = await run(APPROVE, () => store.cancelEarly(v.id)); vault(); if (r.ok) keptShut(); }
  if (action === 'skip' && store instanceof SampleStore) { store.skip(v.id); vault(); scrollTo({ top: 0, behavior: 'smooth' }); }
  if (action === 'early') {
    const at = Math.min(Date.now() + 2 * DAY, v.openAt);
    const choice = await ask(`<h2>Open it early?</h2><p>It would open on ${esc(withTime(at))}${at < v.openAt ? ', two days from now' : ''}. You can change your mind until then.${!store.sample && friends.get(v.id)?.status === 'accepted' ? ` We’ll let ${esc(friends.get(v.id)!.firstName)} know.` : ''}</p><div class="st"><button class="pill dark big full" data-x="no" autofocus>Leave it shut</button><button class="pill soft big full" data-x="yes">Ask to open it</button></div>`);
    if (choice !== 'yes') return;
    const r = await run(APPROVE, () => store.askEarly(v.id));
    vault();
    if (r.ok) { say('Asked. It opens in two days unless you change your mind.', 3600, 'high'); scrollTo({ top: 0, behavior: 'smooth' }); }
  }
});

/* Start a vault: one question at a time, and the ring is the control */
/** `live` means someone wants a real vault, even if no wallet is connected yet. */
interface Draft { step: number; kind: Kind; name: string; target: bigint; open: Date; friend: string; first: bigint; planned: boolean; live: boolean; rule: Rule; percent: number; sure: boolean; plan?: Pick<Plan, 'amount' | 'step' | 'every' | 'gap'> }
const blank = (live = false): Draft => ({ step: 0, kind: 'rent', name: '', target: units(KINDS.rent.target), open: KINDS.rent.open(), friend: '', first: units(5), planned: false, live, rule: 'wait', percent: 25, sure: false });
const PLAN = 'breakday-plan', MOST = units(1_000_000);
/** Keeps a plan while someone gets a wallet, even if that takes them to another page. */
function keepPlan(): void { if (draft.live) try { localStorage.setItem(PLAN, JSON.stringify({ ...draft, target: draft.target.toString(), first: draft.first.toString(), open: iso(draft.open), at: Date.now(), ...(draft.plan ? { plan: { ...draft.plan, amount: draft.plan.amount.toString(), step: draft.plan.step.toString() } } : {}) })); } catch { /* private mode */ } }
const dropPlan = () => { try { localStorage.removeItem(PLAN); } catch { /* private mode */ } };
function oldTurns(raw: unknown): Pick<Draft, 'plan'> {
  const p = raw as { amount?: unknown; step?: unknown; every?: unknown; gap?: unknown } | undefined, number = (x: unknown) => /^\d{1,15}$/.test(String(x));
  if (!p || !number(p.amount) || !number(p.step) || !['day', 'week', '2weeks', 'month', 'days'].includes(String(p.every))) return {};
  return { plan: { amount: BigInt(String(p.amount)), step: BigInt(String(p.step)), every: p.every as Every, gap: Math.min(90, Math.max(1, Number(p.gap) || 1)) } };
}
function oldPlan(): Draft | null {
  try {
    const p = JSON.parse(localStorage.getItem(PLAN) ?? 'null') as Record<string, unknown> | null, open = p && fromIso(String(p.open));
    if (!p || !open || Date.now() - Number(p.at) > 14 * DAY || open <= today() || !KIND_ORDER.includes(p.kind as Kind) || !/^\d{1,15}$/.test(String(p.target)) || !/^\d{1,15}$/.test(String(p.first))) return null;
    return { ...blank(true), step: Math.min(5, Math.max(0, Number(p.step) || 0)), kind: p.kind as Kind, name: String(p.name ?? '').slice(0, 20), target: BigInt(String(p.target)), first: BigInt(String(p.first)), open, planned: true, rule: Object.keys(RULES).includes(String(p.rule)) ? p.rule as Rule : 'wait', percent: [10, 25, 50].includes(Number(p.percent)) ? Number(p.percent) : 25, ...oldTurns(p.plan) };
  } catch { return null; }
}
let draft = blank();
type Step = 'kind' | 'target' | 'date' | 'rule' | 'friend' | 'first' | 'lock';
/** With a real vault, the friend is chosen on its page afterwards, because that needs a sign-in. */
const steps = (): Step[] => (store.sample && !draft.live ? ['kind', 'target', 'date', 'rule', 'friend', 'first', 'lock'] : ['kind', 'target', 'date', 'rule', 'first', 'lock']);
/** What still has to happen before the button can lock it. */
const missing = (): 'wallet' | 'money' | 'unknown' | null => (!draft.live && store.sample ? null : store.sample ? 'wallet' : store.wallet === null ? 'unknown' : store.state !== 'ready' || store.wallet < draft.first ? 'money' : null);
const step = (): Step => steps()[Math.min(draft.step, steps().length - 1)]!;
const draftName = () => (draft.kind === 'other' ? draft.name.trim() : KINDS[draft.kind].name);
/** The last step has the most to read, so the ring makes room. */
const fitDraft = () => { const wordy = step() === 'lock' || step() === 'rule'; fit($('#sky-new'), $('#new-low'), $('#new-mid'), wordy ? (phone() ? 70 : 96) : phone() ? 122 : 170, wordy ? 54 : 78); };
const daysAway = () => daysUntil(draft.open.getTime());

function poseDraft(): void {
  const [hueA, hueB] = KINDS[draft.kind].hue, g = Math.sqrt(Math.min(1, dollars(draft.target) / 2000));
  const looks: Record<Step, Partial<Look>> = {
    kind: { glow: 0.7, spread: 0.5 },
    target: { glow: 0.2 + g, spread: 0.1 + g * 0.75 },
    date: { glow: 0.4, spread: 0.2, ticks: 1, lit: clamp(daysAway() / 365) },
    rule: { glow: 0.4, spread: 0.2, blade: 1, iris: { flexible: 0.6, emergency: 0.4, wait: 0.25, strict: 0 }[draft.rule] },
    friend: { glow: 0.5, spread: 0.35, moon: draft.friend.trim() ? 1 : 0.35 },
    first: { glow: 0.3 + Math.min(1, dollars(draft.first) / dollars(draft.target)), spread: 0.3 },
    lock: { glow: 0.35, spread: 0.25, blade: 1, iris: 0.5 },
  };
  lead({ ...spot(), hueA, hueB, ...looks[step()] }, 6);
}
function middle(): void {
  const d = draft;
  $('#new-mid').innerHTML = {
    kind: () => `<b class="s">${esc(draftName() || 'Name it')}</b>${badge(d.kind, 'xl')}`,
    target: () => `<b>${usd(d.target)}</b>${local(d.target) ? `<span>about ${local(d.target)}</span>` : ''}`,
    first: () => `<b>${usd(d.first)}</b>${firstCode === 'USD' ? '' : '<span>Test USDC · rounded to cents</span>'}`,
    date: () => `<b class="s">${short(d.open)}</b><span>${count(daysAway(), 'day')} away</span>`,
    rule: () => '',
    friend: () => `<b class="s">${esc(d.friend.trim() || 'Who?')}</b>`,
    lock: () => '',
  }[step()]();
}
function start(focus?: string): void {
  const d = draft;
  if (d.rule === 'strict' && daysAway() > STRICT_DAYS) d.rule = 'wait';
  const s = step(), low = $('#new-low'), all = steps(), at = all.indexOf(s);
  document.querySelector('.dial')?.remove();
  middle();
  const pressed = (on: boolean) => `aria-pressed="${on}"`;
  const naming = s === 'kind' && focus === '#d-name';
  const picking = s === 'kind' && !naming;
  low.classList.toggle('picking', picking);
  const fields:Record<string,Step>={'For':'kind','Goal':'target','Opens':'date','Goes in now':'first','Need it sooner?':'rule','Friend':'friend'};
  const [question, body] = {
    kind: () => picking ? ['What’s it for?', deck(KINDS)] : ['Name your goal', `<input type="text" id="d-name" aria-label="Give it a name" maxlength="20" placeholder="Give it a name" autocomplete="off" value="${esc(d.name)}"><div class="quick">${['Travel','Business','Emergency'].map(n=>`<button data-suggest="${n}">${n}</button>`).join('')}</div><p>Choose a name or type your own. Names on Stellar are public.</p>`],
    target: () => ['How much do you need?', `<input type="range" id="d-target" aria-label="How much you need, in dollars" min="10" max="2000" step="10" value="${dollars(d.target)}">${typeRow('goal', d.target)}<p>This is your goal, not a rule. You save in USDC, a digital dollar${local(d.target) ? `, so the ${prefs.currency} amount can change` : ''}.</p>`],
    date: () => ['When should it open?', `<div class="quick">${([[30, '1 month'], [91, '3 months'], [182, '6 months'], [365, '1 year']] as const).map(([n, t]) => `<button type="button" data-gap="${n}" ${pressed(n === daysAway())}>${t}</button>`).join('')}</div><label class="date-label">Choose a date<input type="date" id="d-open" aria-label="Or type the date" min="${iso(plus(today(), 1))}" max="${iso(plus(today(), 5 * 365 - 1))}" value="${iso(d.open)}"></label><p id="d-week"></p>`],
    rule: () => ['What if you need it sooner?', ruleStep(d.rule, d.percent, daysAway())],
    friend: () => ['Who’s your one friend?', `<input type="text" id="d-friend" aria-label="Your friend’s first name" placeholder="Their first name" maxlength="14" autocomplete="off" value="${esc(d.friend)}"><p>They’ll only hear from us if you ask to open it early. They can never touch the money.${mailOn ? '' : ' This part is coming soon.'}</p>`],
    first: () => ['How much goes in first?', `<div class="quick">${PRESETS.map(a => `<button type="button" data-first="${a}" ${pressed(units(a) === d.first)}>$${a}</button>`).join('')}</div>${firstInput(d.first)}`],
    lock: () => ['Review your vault', `<dl class="check">${([['For', esc(draftName())], ['Goal', usd(d.target)], ['Opens', full(d.open)], ['Goes in now', `${usd(d.first)}${firstCode === 'USD' ? '' : ` ≈ ${firstCode} ${decimal(equivalent(d.first,firstRate))}`}`], ...(d.plan ? [['Your plan', `${usd(d.plan.amount)} ${everyText(d.plan)}${d.plan.step ? `, growing by ${usd(d.plan.step)}` : ''}`]] as const : []), ...(all.includes('friend') ? [['Friend',esc(d.friend.trim() || 'None')]] as const : []), ['Need it sooner?', sooner(d.rule, d.percent)], ['Breakday’s fee', 'None']] as const).map(([t, x]) => `<div><dt>${fields[t]?`<button data-edit="${fields[t]}" aria-label="Edit ${t}">${t}</button>`:t}</dt><dd>${x}</dd></div>`).join('')}</dl>${d.rule === 'strict' ? `<label class="sure"><input type="checkbox" id="d-sure" ${d.sure ? 'checked' : ''}><span>I understand that nothing can come out before ${full(d.open)}, even in an emergency.</span></label>` : ''}<p>The date and withdrawal rule cannot be changed. Test money only. Vault names, dates and amounts are public on Stellar.</p>${{ unknown: `<p class="soon">${unavailable}</p>`, wallet: '<p class="soon">Your plan is saved. Joining takes a minute.</p>', money: `<p class="soon">Your wallet needs ${usd(d.first)} of test USDC first.</p>`, none: '' }[missing() ?? 'none']}`],
  }[s]() as [string, string];
  const need = missing(), next = s === 'lock' && need === 'unknown' ? '<button type="button" class="pill white big" disabled>Balance unavailable</button>' : s === 'lock' && need ? `<button type="button" class="pill white big" data-do="get">${need === 'wallet' ? 'Join to lock it' : 'Get test money'}</button>` : s === 'lock' ? `<button class="hold" id="shut-it" type="button" ${d.rule === 'strict' && !d.sure ? 'disabled' : ''}><i></i><span>Hold or tap to lock</span></button>` : `<button type="button" class="pill white big" data-do="next" ${s === 'kind' && !draftName() ? 'disabled' : ''}>${s === 'friend' && !d.friend.trim() ? 'Skip for now' : 'Next'}</button>`;
  low.innerHTML = `<h1 tabindex="-1">${question}</h1>${body}${picking ? '' : `<div class="nav2">${at || naming ? '<button type="button" class="pill glass big" data-do="back">Back</button>' : ''}${next}</div>`}<div class="steps">Step ${at+1} of ${all.length}</div>`;
  if (picking) mountDeck(low, d.kind, k => {
    if (d !== draft || step() !== 'kind' || busy) return;
    d.kind = k;
    if (!d.planned) { d.target = units(KINDS[k].target); d.open = KINDS[k].open(); }
    if (k !== 'other') d.step++;
    start(k === 'other' ? '#d-name' : undefined);
    if (k !== 'other') low.querySelector('h1')?.focus({preventScroll:true});
  });
  low.classList.remove('in');
  if (!focus) { if (scrollY) scrollTo({ top: 0, behavior: 'instant' }); void low.offsetWidth; low.classList.add('in'); }
  if (s === 'target') fill();
  if (s === 'date') { weekly(); dial(); }
  fitDraft();
  keepPlan();
  if (s === 'lock' && !need && !(d.rule === 'strict' && !d.sure)) hold($('#shut-it'), p => nudge({ iris: 0.5 * (1 - p), glow: 0.35 + p * 0.5 }, 16), shut);
  poseDraft();
  if (focus) low.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
}
const fill = () => $('#d-target').style.setProperty('--f', clamp((dollars(draft.target) - 10) / 1990) * 100 + '%');
/** Type an exact amount, in dollars or in the person's own currency. */
let mine = false;
let firstCode: Code = 'USD', firstRate = snapshot('USD');
function firstAmount(minor: bigint) {
  const cent = 100_000n;
  const sum = (converted(minor, firstRate) + cent / 2n) / cent * cent;
  return sum > 0n && sum <= MOST ? sum : null;
}
function firstInput(sum: bigint) {
  const label = firstCode === 'USD' ? 'dollars' : firstCode;
  return `<div class="exact"><input type="text" id="d-first" inputmode="decimal" autocomplete="off" aria-label="Or type the amount in ${label}" value="${decimal(equivalent(sum, firstRate))}">
    <select id="first-code" aria-label="Deposit currency">${(['USD','NGN','GHS'] as const).map(c => `<option value="${c}" ${c === firstCode ? 'selected' : ''}>${flags[c]} ${c}</option>`).join('')}</select></div>
    <p>${!store.sample || !draft.live ? `Available in wallet: ${store.wallet === null ? 'Unavailable' : balance(store.wallet)} · `:''}Simulated · 1 test USDC ≈ ${firstRate.label} ${firstCode}${firstRate.fallback ? ' (example rate)' : firstCode === 'USD' ? '' : ' · <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">ExchangeRate-API</a>'}. No bank payment.</p>`;
}
function typeRow(what: 'goal', now: bigint): string {
  const rate = rateFor(), other = prefs.currency !== 'USD' && !!rate, inMine = other && mine;
  return `<div class="exact"><input type="text" id="d-${what}" inputmode="decimal" autocomplete="off" aria-label="Or type the amount${inMine ? ` in ${prefs.currency}` : ' in dollars'}" value="${inMine ? Math.round(dollars(now) * rate!).toLocaleString('en') : usd(now).slice(1)}">${other ? `<div class="unit" role="group" aria-label="Which money to type in"><button type="button" data-unit="usd" aria-pressed="${!inMine}">${currencyButtonLabel('USD')}</button><button type="button" data-unit="mine" aria-pressed="${inMine}">${currencyButtonLabel(prefs.currency)}</button></div>` : '<span>dollars</span>'}</div>`;
}
const typedAmount = (text: string): bigint | null => { const n = parseUsd(text), rate = rateFor(); const a = n && mine && prefs.currency !== 'USD' && rate ? toUsd(dollars(n), rate) : n; return a && a <= MOST ? a : null; };
const weekly = () => { $('#d-week').textContent = `Or turn the ring. That’s about ${usd(perWeek(draft.target, daysAway()))} a week.`; };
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
  if (store.wallet === null) return say(unavailable);
  if (d.first > store.wallet) { say(`You have ${usd(store.wallet)} in your wallet. Pick a smaller amount.`); start(); return; }
  const friend = d.friend.trim();
  const r = await run(APPROVE, () => store.create({ kind: d.kind, name, target: d.target, openAt: d.open.getTime(), first: d.first, rule: d.rule, percent: d.rule === 'emergency' ? d.percent : 0, ...(friend ? { friend } : {}) }));
  bar();
  if (!r.ok) { start(); return; }
  nudge({ iris: 0 }, 16);
  dropPlan();
  hearSoon();
  const plan = d.plan;
  draft = blank();
  if (plan) {
    const made: Plan = { ...plan, vaultId: r.value, starts: iso(today()), paused: false };
    if (store.sample) plans = [...plans, made];
    else if (desk === 'in') void api.savePlan(made).then(() => { plans = [...plans, made]; }).catch(() => say('Your vault is safe, but we couldn’t save the plan. You can set it on the vault’s page.', 6000));
    else say('Sign in on the vault’s page to get reminders for your plan.', 6000);
  }
  if (store.sample) setTimeout(() => void celebrate(), calm() ? 1500 : 2800);
  $('#new-low').innerHTML = `<h1>It’s shut.</h1><p>See you on ${full(d.open)}.</p>`;
  $('#new-low').classList.add('in');
  fitDraft();
  nudge(spot(), 6);
  setTimeout(() => { if (location.hash === '#new') { const back = store.sample ? null : waitingJoin(); location.hash = back ? `#join-${back}` : `#vault-${r.value}`; } }, calm() ? 900 : 1900);
}
$('#new-low').addEventListener('input', e => {
  const field = e.target as HTMLInputElement, next = document.querySelector<HTMLButtonElement>('#new-low [data-do=next]');
  if (field.id === 'd-target') { draft.target = units(Number(field.value)); fill(); poseDraft(); $<HTMLInputElement>('#d-goal').value = mine && rateFor() ? Math.round(dollars(draft.target) * rateFor()!).toLocaleString('en') : usd(draft.target).slice(1); if (next) next.disabled = false; }
  if (field.id === 'd-goal' || field.id === 'd-first') {
    const minor = readMinor(field.value);
    const n = field.id === 'd-goal' ? typedAmount(field.value) : minor ? firstAmount(minor) : null;
    if (next) next.disabled = !n;
    if (n && field.id === 'd-goal') { draft.target = n; $<HTMLInputElement>('#d-target').value = String(dollars(n)); fill(); }
    if (n && field.id === 'd-first') { draft.first = n; for (const b of document.querySelectorAll<HTMLElement>('[data-first]')) b.setAttribute('aria-pressed', String(units(Number(b.dataset.first)) === n)); }
    if (n) { poseDraft(); keepPlan(); }
  }
  if (field.id === 'd-name') { draft.name = field.value; if (next) next.disabled = !draftName(); }
  if (field.id === 'd-friend') { draft.friend = field.value; if (next) next.textContent = field.value.trim() ? 'Next' : 'Skip for now'; poseDraft(); }
  if (field.id !== 'd-open') middle();
});
$('#new-low').addEventListener('change', e => {
  const field = e.target as HTMLInputElement, day = field.id === 'd-open' ? fromIso(field.value) : null;
  if (day) setDay(daysUntil(day.getTime()));
  if (field.id === 'first-code') {
    firstCode = field.value as Code;
    firstRate = snapshot(firstCode);
    start('#first-code');
  }
  if (field.id === 'd-sure') { draft.sure = field.checked; start('#d-sure'); }
});
$('#new-low').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as Element).matches('input[type=text]')) document.querySelector<HTMLElement>('#new-low [data-do=next]')?.click(); });
$('#new-low').addEventListener('click', e => {
  const data = (e.target as Element).closest('button')?.dataset;
  if (!data || busy) return;
  if(data.edit && step()==='lock'){
    const index=steps().indexOf(data.edit as Step);
    if(index>=0){draft.planned=true;draft.step=index;draft.sure=false;start()}
    return;
  }
  if(data.suggest){draft.name=data.suggest;start('#d-name');keepPlan();return}
  if (data.do === 'back' && step() === 'kind') { start(); return; }
  if (data.rule) { draft.rule = data.rule as Rule; draft.sure = false; start(`[data-rule=${data.rule}]`); }
  if (data.percent) { draft.percent = Number(data.percent); start(`[data-percent="${data.percent}"]`); }
  if (data.gap) setDay(Number(data.gap));
  if (data.first) { draft.first = units(Number(data.first)); start(`[data-first="${data.first}"]`); }
  if (data.unit) { mine = data.unit === 'mine'; start(`[data-unit=${data.unit}]`); }
  if (data.do === 'get') { void ready().then(ok => { if (location.hash !== '#new') return; if (ok && store.wallet !== null && store.wallet < draft.first) say(`You have ${usd(store.wallet)}. Go back and pick a smaller amount.`, 6000); start(); }); return; }
  if (data.do === 'back') { draft.step--; start(); }
  if (data.do === 'next') { draft.step++; start(); }
});
$('#p-go').addEventListener('click', () => {
  const p = planned();
  draft = { ...blank(true), target: units(Math.max(1, p.total)), open: plus(today(), p.days), planned: true };
});

/* Pages opened from an email. The friend has no account: the link is private to them. */
let link: { kind: string; token: string } | null = null, visit: Visit | null = null, note = '', finished = '';
const QUICK = ['Is everything okay?', 'Call me before you do anything.', 'You’re so close. Hold on.'];
async function arrive(kind: string, token: string): Promise<void> {
  if (link?.kind === kind && link.token === token) return guest();
  link = { kind, token };
  visit = null;
  note = finished = '';
  if (!serviceOn) finished = 'This link doesn’t work any more.';
  guest();
  if (finished) return;
  if (kind === 'join') {
    invite = null;
    try { const p = await api.preview(token); if (link.token === token) invite = p; } catch (error) { if (link.token === token) finished = error instanceof Shown ? error.message : 'Something went wrong. Please try the link again.'; }
    if (view === 'friend') afterPress(guest);
    return;
  }
  if (kind === 'add' || kind === 'gift') {
    potView = giftView = null;
    potDone = false;
    try { if (kind === 'add') { const p = await api.pot(token); if (link.token === token) potView = p; } else { const g = await api.card(token); if (link.token === token) giftView = g; } } catch (error) { if (link.token === token) finished = error instanceof Shown ? error.message : 'Something went wrong. Please try the link again.'; }
    if (view === 'friend') afterPress(guest);
    return;
  }
  if (kind !== 'friend') return;
  try {
    const v = await api.visit(token);
    if (link.token === token) visit = v;
  } catch (error) {
    if (link.token === token) finished = error instanceof Shown ? error.message : 'Something went wrong. Please try the link again.';
  }
  if (view === 'friend') afterPress(guest);
}
function guest(focus?: string): void {
  if (!link) return;
  const mid = $('#friend-mid'), low = $('#friend-low'), v = visit?.vault, name = visit ? esc(visit.friendFirstName) : '';
  mid.innerHTML = '';
  lead({ ...spot(), glow: 0.5, spread: 0.35, hueA: 0, hueB: 1, moon: link.kind === 'confirm' ? 0 : 1, ...(link.kind === 'join' ? { glow: 0.8, spread: 0.6 } : {}) }, 6);
  if (link.kind === 'join' && invite) mid.innerHTML = `<b class="s">${usd(invite.target)}</b><span>together</span>`;
  const button = (go: string, text: string, kind = 'white') => `<button type="button" class="pill ${kind} big" data-go="${go}">${text}</button>`;
  const stop = '<button type="button" class="quiet" data-go="stop">Stop these emails</button>';
  if (link.kind === 'add' && potView) { lead({ ...spot(), glow: 0.7, spread: 0.5, ...(potView.progress !== null ? { ticks: 1, lit: potView.progress / 100 } : {}) }, 6); mid.innerHTML = potView.progress !== null ? `<b class="s">${potView.progress}%</b><span>of the way there</span>` : `<b class="s">${esc(potView.name)}</b>`; }
  if (link.kind === 'gift' && giftView && giftView.state !== 'taken-back') { const o = OCCASIONS[giftView.occasion]; lead({ ...spot(), glow: 1, spread: 0.8, flare: 0.5, hueA: o.hue[0], hueB: o.hue[1] }, 6); mid.innerHTML = `<i class="face" aria-hidden="true">${o.face}</i><b class="s">${usd(giftView.amount)}</b><span>from ${esc(giftView.fromName)}</span>`; }
  if (link.kind === 'add') low.innerHTML = addPage(potView, finished, giving, !store.sample, potDone);
  else if (link.kind === 'gift') low.innerHTML = giftPage(giftView, finished, store.sample ? null : store.address);
  else if (link.kind === 'join') low.innerHTML = joinPage(invite, finished, joinStep());
  else if (finished) low.innerHTML = `<h1>${esc(finished)}</h1><a class="pill glass big" href="#home">What is Breakday?</a>`;
  else if (link.kind === 'confirm') low.innerHTML = `<h1>Turn on reminders?</h1><p>We’ll email you the day before a vault opens, and on the day.</p>${button('confirm', 'Confirm my email')}`;
  else if (link.kind === 'stop') low.innerHTML = `<h1>Stop these emails?</h1><p>You won’t hear about this vault again, and the person who chose you can’t ask you again for it.</p>${button('stop', 'Stop them')}`;
  else if (!visit || !v) low.innerHTML = '<span class="spin"></span><p>Opening your invitation</p>';
  else {
    const day = v.earlyAt && v.earlyAt < v.openAt ? v.earlyAt : v.openAt;
    if (v.state !== 'opened') mid.innerHTML = `<b class="s">${short(new Date(day * 1000))}</b><span>${v.state === 'openable' ? 'ready to open' : `opens ${untilText(day * 1000)}`}</span>`;
    if (visit.status === 'invited') low.innerHTML = `<h1>Will you be their one friend, ${name}?</h1><p>They’re saving for “${esc(v.name)}” and locked it until ${full(v.openAt * 1000)}. ${visit.alerts ? 'If they ask to open it early, we’ll email you, so you can check in.' : 'You can look in and write to them, so they’re not doing it alone.'} You can’t touch the money.</p><div class="row">${button('accept', 'Yes, I’m in')}${button('decline', 'No thanks', 'glass')}</div>`;
    else if (visit.status !== 'accepted') low.innerHTML = '<h1>You won’t hear from us.</h1><p>We’ve stopped emails about this vault.</p>';
    else if (v.state === 'opened') low.innerHTML = `<h1>They opened it.</h1><p>“${esc(v.name)}” is open, and the savings are back with them. Thanks for being there, ${name}.</p>`;
    else low.innerHTML = `<h1>${v.state === 'asked' ? 'They asked to open it early.' : 'You’re their one friend.'}</h1><p>${v.state === 'asked' ? `“${esc(v.name)}” opens on ${esc(withTime(v.earlyAt! * 1000))}, unless they change their mind. You can’t stop it, but you can talk to them.` : visit.alerts ? `We’ll email you if they ask to open “${esc(v.name)}” early.` : `They’re saving for “${esc(v.name)}”. Keep this link, so you can look in and write to them.`}${v.progress !== null ? ` They’re ${v.progress}% of the way there.` : ''}${v.amount !== null ? ` There’s ${usd(BigInt(v.amount))} in it.` : ''}</p><div class="quick">${QUICK.map((q, i) => `<button type="button" data-quick="${i}" aria-pressed="${note === q}">${q}</button>`).join('')}</div><input type="text" id="note" maxlength="280" aria-label="Your message" placeholder="Or write your own" autocomplete="off" value="${esc(note)}">${button('write', 'Send it to them')}${visit.alerts ? stop : mailOn ? '<button type="button" class="quiet" data-go="alerts">Email me if they ask to open early</button>' : ''}`;
  }
  fit($('#sky-friend'), low, mid, phone() ? 122 : 170, 78);
  nudge(spot(), 6);
  if (focus) low.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
}
$('#friend-low').addEventListener('input', e => {
  const field = e.target as HTMLInputElement;
  if (field.id === 'g-amount') { giving.amount = field.value; for (const b of document.querySelectorAll('#friend-low [data-give]')) b.setAttribute('aria-pressed', 'false'); }
  if (field.id === 'g-name') giving.name = field.value;
  if (field.id === 'g-text') giving.text = field.value;
  if (field.id !== 'note') return;
  note = (e.target as HTMLInputElement).value;
  for (const b of document.querySelectorAll('#friend-low [data-quick]')) b.setAttribute('aria-pressed', 'false');
});
$('#friend-low').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as Element).id === 'note') $('#friend-low [data-go=write]').click(); });
$('#friend-low').addEventListener('click', async e => {
  const data = (e.target as Element).closest('button')?.dataset, here = link;
  if (!data || !here || busy) return;
  if (data.quick) { note = QUICK[Number(data.quick)]!; return guest(`[data-quick="${data.quick}"]`); }
  const go = data.go;
  if (go === 'alerts') {
    let email = '';
    const x = await ask('<h2>Get an email</h2><p>We’ll write if they ask to open it early, change their mind, or open it. First we’ll send you a link, to check it’s really your address.</p><div class="form"><label>Your email<input class="type" name="email" type="email" maxlength="254" autocomplete="email"></label></div><p role="alert"></p><div class="st"><button class="pill dark big full" data-x="send">Send me the link</button><button class="pill soft big full" data-x="no">Not now</button></div>', pressed => { if (pressed !== 'send') return null; email = field('email').value.trim(); return goodEmail('email') ? null : 'Check your email address.'; });
    if (x === 'send' && (await run('Sending it.', () => api.alertMe(here.token, email))).ok) { finished = 'Check your inbox.'; guest(); say('Press “Answer” in the email to turn them on.', 6000); }
    return;
  }
  if (data.give) { giving.amount = data.give; return guest(`[data-give="${data.give}"]`); }
  if (go === 'more') { potDone = false; return guest(); }
  if (go === 'add') return addToPot(here.token);
  if (go === 'gift-wallet') { await join(); return guest(); }
  if (go === 'gift') return acceptGift(here.token);
  if (go === 'join') { await joining(here.token); return; }
  if (go === 'write' && !note.trim()) { say('Write something first, or pick one of the three.'); return; }
  const r = await run('One moment.', async () => {
    if (go === 'confirm') { await api.confirmEmail(here.token); finished = 'Reminders are on.'; }
    if (go === 'write') { await api.write(here.token, note.trim()); note = ''; }
    if (go === 'accept' || go === 'decline' || go === 'stop') {
      await api.answer(here.token, go);
      if (go === 'accept') visit = await api.visit(here.token);
      else finished = go === 'stop' ? 'We’ve stopped those emails.' : 'No problem. You won’t hear from us.';
    }
  });
  if (link !== here) return;
  if (r.ok) guest();
  if (r.ok && go === 'write') say('Sent. They’ll see it on their vault’s page.');
});

/* Pages */
const VIEWS = ['home', 'founding', 'vaults', 'vault', 'new', 'friend', 'insights', 'notices', 'friends', 'explore', 'profile', 'coach', 'ideas', 'groups', 'group', 'gifts', 'wrapped'] as const;
let view: (typeof VIEWS)[number] | '' = '', asked: number | null = null;
function route(): void {
  if ($<HTMLDialogElement>('#sheet').open) $<HTMLDialogElement>('#sheet').close();
  const hash = location.hash.slice(1) || 'home', site = hash === 'home' || hash === 'plan';
  if (view === 'founding') stopFounding();
  const referral = /^founding-([\w-]{32})$/.exec(hash);
  if (referral) { acceptReferral(referral[1]!); history.replaceState(null, '', '#founding'); return route(); }
  const mailed = /^(friend|stop|confirm|join|add|gift)-([\w-]{32})$/.exec(hash), club = /^group-([0-9a-f-]{36})$/.exec(hash), giveTo = /^give-(G[A-Z2-7]{55})$/.exec(hash), payTo = /^pay-(G[A-Z2-7]{55})$/.exec(hash);
  // Someone's own link for receiving a gift.
  if (payTo) { history.replaceState(null, '', '#vaults'); route(); void moneyOut(payTo[1]!); return; }
  if (giveTo) { history.replaceState(null, '', '#gifts'); route(); void giveGift(giveTo[1]!); return; }
  // A reminder's link opens the vault with the deposit ready to approve.
  const adding = /^vault-(\d+)-add$/.exec(hash);
  if (adding) { asked = Number(adding[1]); history.replaceState(null, '', `#vault-${asked}`); return route(); }
  const next = hash === 'founding' ? 'founding' : site ? 'home' : mailed ? 'friend' : /^vault-\d+$/.test(hash) ? 'vault' : hash === 'new' || hash === 'insights' || hash === 'notices' || hash === 'friends' || hash === 'explore' || hash === 'profile' || hash === 'coach' || hash === 'ideas' || hash === 'groups' || hash === 'gifts' || hash === 'wrapped' ? hash : club ? 'group' : 'vaults', changed = next !== view;
  view = next;
  for (const n of VIEWS) $(`#v-${n}`).hidden = n !== next;
  $('#nav-how').hidden = $('#nav-go').hidden = !site;
  $('#nav-vaults').hidden = next === 'friend' || next === 'wrapped';
  $('#nav-wallet').hidden = (next === 'founding' && store.sample) || site || next === 'friend' || next === 'wrapped';
  const inApp = !(next === 'founding' && store.sample) && !site && next !== 'friend' && next !== 'new' && next !== 'wrapped';
  for (const id of ['#nav-insights', '#nav-friends', '#nav-bell', '#nav-me', '#tabs']) $(id).hidden = !inApp;
  document.body.classList.toggle('in-app', inApp);
  document.body.dataset.view = next;
  if(next==='profile')$('#v-profile').before($('#stale'));
  else $('#newer').before($('#stale'));
  const up = $<HTMLAnchorElement>('#back');
  up.hidden = !HOME[next];
  up.href = next === 'group' ? '#groups' : '#vaults';
  up.lastChild!.textContent = next === 'group' ? 'Groups' : 'Vaults';
  tint();
  bar();
  const root = document.documentElement;
  root.style.scrollBehavior = 'auto';
  if (hash !== 'plan' && (changed || next === 'vault')) { scrollTo(0, 0); followScroll(true); }
  repaint();
  if (next === 'founding') founding({
    address: () => store.sample ? undefined : store.address ?? undefined,
    authenticate: async () => {
      await settled();
      if (!loaded || location.hash !== '#founding' || (store.sample && !(await join()))) return false;
      if (location.hash !== '#founding') return false;
      return signIn();
    },
    start: () => {
      draft = { ...blank(true), planned: true, target: units(10), open: plus(today(), 7) };
      location.hash = '#new';
    },
  });
  if (next === 'home') { hang('#sky-home'); showHome(); if (changed) Object.assign(now, want); if (hash === 'plan') $('#plan').scrollIntoView(); }
  if (next === 'vaults') { list(); if (loaded && !prefs.toured && !store.sample === !!store.address) setTimeout(() => { if (view === 'vaults' && !prefs.toured && !$<HTMLDialogElement>('#sheet').open) void tour(); }, 2500); }
  if (store.sample && next !== 'founding' && next !== 'home' && next !== 'new' && next !== 'coach' && next !== 'ideas') seenDemo = true;
  if (next === 'coach') showCoach();
  if (next === 'groups' || next === 'group') { showGroups(); void fetchGroups(); }
  if (next === 'gifts') showGifts();
  if (next === 'wrapped') { hang('#sky-wrapped'); story = 0; tell(); } else clearTimeout(turning);
  if (next === 'ideas') $('#v-ideas').innerHTML = ideasPage();
  if (next === 'vault' && loaded && asked !== null && !store.sample) { const id = asked; asked = null; setTimeout(() => { const p = plans.find(x => x.vaultId === id); void quick({ into: id, ...(p ? { amount: nextTurn(p, scene().moments ?? []).amount } : {}) }); }, desk === 'in' ? 600 : 2500); }
  if (next === 'insights') showInsights();
  if (next === 'friends') { $('#v-friends').innerHTML = friendsPage(scene()); if(desk==='in' && store.address)updateSocial(store.address); }
  if (next === 'explore') $('#v-explore').innerHTML = explore(scene());
  if (next === 'profile') renderProfile();
  if (next === 'notices') $('#v-notices').innerHTML = inbox(notices(scene(), letters),scene());
  if (next === 'vault') { hang('#sky-vault'); vault(); void lookUp(); }
  if (next === 'new' && changed) {
    mine=prefs.currency!=='USD' && !!rateFor();
    firstCode=mine && (prefs.currency==='NGN'||prefs.currency==='GHS')?prefs.currency:'USD';
    firstRate=snapshot(firstCode);
  }
  if (next === 'new') { hang('#sky-new'); start(); }
  if (next === 'friend') { hang('#sky-friend'); void arrive(mailed![1]!, mailed![2]!); }
  root.style.scrollBehavior = '';
}
addEventListener('hashchange', () => { if (location.hash !== '#sheet') route(); });
document.addEventListener('click', e => {
  const link = (e.target as Element).closest<HTMLAnchorElement>('a[href="#new"]');
  if (!link) return;
  // The sample's own "Start a vault" stays in the sample. Everywhere else it is a real plan, and the wallet comes last.
  if (store.sample && link.closest('#v-vaults, #v-vault')) { draft = blank(); return; }
  if (link.id !== 'p-go') draft = oldPlan() ?? blank(true);
  if (location.hash === '#new') route();
});
let resizing = 0, wide = innerWidth;
addEventListener('resize', () => {
  // A phone's address bar and keyboard come and go all the time. Only a new width needs a new layout.
  if (innerWidth === wide && matchMedia('(pointer: coarse)').matches) return;
  wide = innerWidth;
  clearTimeout(resizing);
  resizing = window.setTimeout(() => {
    if (view === 'home') scrub();
    if (view === 'vaults' || view === 'insights') refreshView();
    if (view === 'vault' && document.activeElement?.id !== 'v-amt') { const v = current(); if (v && !v.closed) { fitVault(); lead(pose(v), 5); } }
    if (view === 'new') { fitDraft(); poseDraft(); }
    if (view === 'friend' && !document.activeElement?.closest('#friend-low input')) guest();
    if (view === 'wrapped') tell();
  }, 150);
});
/** Countdowns move on, and a vault becomes ready, without a refresh. */
setInterval(() => {
  if (busy || document.hidden || $<HTMLDialogElement>('#sheet').open || document.activeElement?.id === 'v-amt') return;
  if(desk==='in' && store.address)updateSocial(store.address);
  if (view === 'vault' && loaded) { const v = current(); if (v && !v.closed && isReady(v) !== !!document.querySelector('#open-it')) afterPress(vault); else if (v && !v.closed && !isReady(v)) $('#vault-mid span').textContent = `opens ${untilText(opensAt(v))}`; }
}, 5000);

/** The browser's own bars take the colour of the page under them. */
function tint(): void { $<HTMLMetaElement>('meta[name=theme-color]').content = document.body.classList.contains('in-app') && view !== 'vault' ? getComputedStyle(document.body).backgroundColor : '#000000'; }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', tint);

applyTheme();
if (serviceOn) {
  api.rates().then(r => { setRates(r); redraw(); }).catch(() => {});
  api.features().then(f => { mailOn = f.emails; autoOn = Boolean(f.auto); document.body.classList.toggle('friends', mailOn); pushKey = f.push ?? null; redraw(); void lookAtTaps(pushKey).then(() => { if (desk === 'in') renewTaps().catch(() => {}); redraw(); }); }).catch(() => {});
}
startLight();
example();
startHome();
setTimeout(findVarial, 600);
try {
  const saved = JSON.parse(localStorage.getItem(SAVED) ?? 'null') as { name?: unknown; address?: unknown; credential?: unknown; backed?: unknown } | null;
  if (saved && (saved.name === 'varial' || saved.name === 'albedo' || (saved.name === 'passkey' && typeof saved.credential === 'string' && /^[\w-]{16,1400}$/.test(saved.credential))) && typeof saved.address === 'string' && /^G[A-Z2-7]{55}$/.test(saved.address)) {
    const { name, address } = saved, credential = saved.credential as string;
    backed = saved.backed === true;
    loaded = false;
    const back = name === 'passkey' ? import('./passkey').then(p => p.passkeyWallet(address, credential, nameOf)) : Promise.resolve(restore(name as 'varial' | 'albedo', address));
    void back.then(w => { wallet = w; return onChain(w); }).then(s => { store = s; example(); return load(); }).catch(() => { failed = !fallBack(); stale(); route(); });
  }
} catch { /* start fresh */ }
route();
if (import.meta.env.MODE === 'test') Object.assign(window, {
  useStore: (s: Store, sign?: Wallet['sign']) => { store = s; example(); wallet = sign ? { name: 'albedo', address: s.address!, sign } : null; loaded = true; route(); void meet(); },
  theWallet: () => wallet,
  useWallet: async (address: string, sign: Wallet['sign']) => { wallet = { name: 'albedo', address, sign }; store = await onChain(wallet); example(); await load(); },
});

// Pressing anywhere on the date field opens the calendar, not only its small icon.
document.addEventListener('click', e => {
  const field = (e.target as Element).closest<HTMLInputElement>('#d-open');
  try { field?.showPicker(); } catch { /* the field still works by typing */ }
});
