import { call, serviceOn, SignedOut } from './api';
import { $, esc } from './dom';
import './founding.css';

type Member = { code: string; referrals: number; vaults: number; finished: boolean; answered: boolean };
type Account = { address: string; member: Member | null };
const labels = {
  enrolled: 'Joined', active: 'Funded a new vault', topped: 'Added more', repeat: 'Funded another vault',
  asked: 'Asked to open early', cancelled: 'Cancelled a request', finished: 'Opened on or after goal date',
  invited: 'Invited a friend', referred: 'Activated by referral', responses: 'Gave feedback',
};
type Stats = Record<keyof typeof labels, number> & { synced: number | null; gap: boolean; rating: number | null };
type Actions = { address: () => string | undefined; authenticate: () => Promise<boolean>; start: () => void };
const linkKey = 'breakday-founding-ref';
let ref = '';
export function acceptReferral(code: string) {
  ref = code;
  try { sessionStorage.setItem(linkKey, code); } catch { /* Keep in memory. */ }
}
let timer = 0, generation = 0, joining = false;
export function stopFounding() {
  generation++;
  clearInterval(timer);
  $('#v-founding').onclick = null;
  $('#v-founding').replaceChildren();
}

const intro = `<div class="fd-hero">
  <div><span class="fd-label">Founding 100 · Stellar Testnet</span>
  <h1>Save for<br>seven days.</h1>
  <p>Try a week of saving with free practice dollars. Help us find out what makes it easier to leave money alone.</p>
  <div class="row" id="fd-actions"></div><p id="fd-status" role="status"></p></div>
  <div class="fd-count"><div class="fd-sun"><strong id="fd-total">—</strong><span>of 100 wallets</span></div>
  <progress id="fd-progress" max="100" aria-label="Funded wallets"></progress>
  <p>One count per enrolled wallet after a new vault receives its first confirmed test deposit.</p></div>
</div>
<div class="fd-steps">
  <div><b>01　Join</b><p>Use your screen lock on supported devices or a test wallet. Approve a free sign-in. Never share a recovery key.</p></div>
  <div><b>02　Try a vault</b><p>Choose a goal and review the seven-day plan. Get free test funds when prompted. Vault names and amounts are public on Stellar.</p></div>
  <div><b>03　Come back</b><p>Try a top-up, then open the vault on your chosen date. Find Founding 100 in your profile to share feedback.</p></div>
</div>
<div id="fd-tools"></div>
<section class="fd-data"><h2>Campaign activity</h2><p id="fd-sync" role="status">Checking the latest totals…</p><div id="fd-metrics"></div>
<p>Each figure counts distinct enrolled wallets since joining. A person can have multiple wallets. Sample vaults are excluded. Ratings appear after five responses.</p></section>`;

export function founding(actions: Actions) {
  const root = $('#v-founding'), current = generation;
  root.innerHTML = intro;
  const alive = () => current === generation;
  const status = (text: string) => { if (alive()) $('#fd-status').textContent = text; };
  let member: Member | null = null, loading = false;
  try { ref ||= sessionStorage.getItem(linkKey) || ''; } catch { /* private browsing */ }
  if (!/^[\w-]{32}$/.test(ref)) ref = '';
  const buttons = () => {
    $('#fd-actions').innerHTML = member
      ? '<button class="pill white big" id="fd-start">Start a 7-day vault</button><a href="#vaults">Your vaults →</a>'
      : `<button class="pill white big" id="fd-join" ${serviceOn ? '' : 'disabled'}>Join Founding 100</button><a href="#vaults">Explore vaults →</a>`;
    if (!member) status(serviceOn ? 'Joining includes your activity in public totals.' + (ref ? ' Your inviter can see a referral count only.' : '') : 'Joining requires the connected Breakday service.');
    else status(member.vaults ? 'Your wallet counts toward the goal.' : 'Joined. Fund a new vault to count. Confirmation may take a few minutes.');
  };
  function update(account: Account) {
    if (!alive()) return;
    if (account.address !== actions.address()) { $('#fd-tools').replaceChildren(); member = null; buttons(); return; }
    const before = member;
    member = account.member;
    if (before?.code !== member?.code || before?.vaults !== member?.vaults) buttons();
    if (!member) { $('#fd-tools').replaceChildren(); return; }
    const url = location.origin + location.pathname + '#founding-' + member.code;
    if (!before || before.code !== member.code) {
      $('#fd-tools').innerHTML = `<section><h2>Invite a tester</h2><p id="fd-referred"></p>
        <input class="type" readonly aria-label="Your referral link" value="${esc(url)}">
        <div class="row"><button class="pill dark" id="fd-copy">Copy invite link</button>
        <button class="pill soft" id="fd-share" hidden>Share progress card</button></div><p id="fd-shared" role="status"></p>
        <canvas id="fd-card" width="1080" height="720" hidden aria-label="Achievement preview"></canvas></section>
        <form id="fd-form" class="form"><h2>How was it?</h2>
        <label>How easy was Breakday to use?<select class="type" name="rating" required><option value="">Choose a score</option>
          <option value="1">1 · Very difficult</option><option value="2">2 · Difficult</option><option value="3">3 · Okay</option><option value="4">4 · Easy</option><option value="5">5 · Very easy</option></select></label>
        <label>What helped or got in the way?<textarea class="type" rows="3" name="comment" maxlength="1000" placeholder="Optional. Leave out personal details and keys."></textarea></label>
        <p>We email your score and comment to the Breakday team, without your wallet address. Sending again replaces your answer. Erasing your account can’t take back an email already sent.</p>
        <button class="pill dark">Send feedback</button><p role="status" id="fd-sent">${member.answered ? 'Your previous response is saved.' : ''}</p></form>`;
      $('#fd-copy').onclick = async () => {
        try { await navigator.clipboard.writeText(url); if (alive()) $('#fd-shared').textContent = 'Link copied.'; }
        catch { if (alive()) { $<HTMLInputElement>('#fd-tools input').select(); $('#fd-shared').textContent = 'Copy the selected link.'; } }
      };
      const form = $<HTMLFormElement>('#fd-form');
      form.onsubmit = async e => {
        e.preventDefault();
        const send = $<HTMLButtonElement>('button', form), fields = new FormData(form);
        send.disabled = true;
        try {
          await call<void>('PUT','/me/founding/feedback',{ address: account.address, rating: Number(fields.get('rating')), comment: fields.get('comment') });
          form.reset();
          if (alive()) { $('#fd-sent').textContent = 'Feedback saved. Thank you!'; void refresh(); }
        } catch { if (alive()) $('#fd-sent').textContent = 'Could not save. Check your connection and sign in again.'; }
        finally { send.disabled = false; }
      };
    }
    $('#fd-referred').textContent = member.referrals + (member.referrals === 1 ? ' referred wallet' : ' referred wallets') + ' funded a new vault.';
    if (member.vaults && (!before?.vaults || member.finished !== before.finished)) {
      const card = $<HTMLCanvasElement>('#fd-card');
      draw(card, member.finished);
      card.hidden = $('#fd-share').hidden = false;
      $('#fd-share').onclick = () => void share(card).catch(() => { if (alive()) $('#fd-shared').textContent = 'Sharing failed. Try saving the image directly.'; });
    }
  }
  async function refresh() {
    if (loading || !serviceOn || document.hidden) return;
    loading = true;
    try {
      const data = await call<Stats>('GET','/founding');
      if (!alive()) return;
      $('#fd-total').textContent = String(data.active);
      $<HTMLProgressElement>('#fd-progress').value = data.active;
      $('#fd-sync').textContent = (data.synced ? 'Last network sync ' + new Date(data.synced * 1000).toLocaleString() : 'Waiting for the first network sync.')
        + (data.gap ? ' Some network history is missing.' : '') + (data.rating !== null ? ' · Ease of use ' + data.rating + '/5' : '');
      $('#fd-metrics').innerHTML = (Object.keys(labels) as (keyof typeof labels)[]).map(k => `<div><b>${esc(data[k])}</b>${labels[k]}</div>`).join('');
    } catch { if (alive()) {
      $('#fd-sync').textContent = 'Live totals unavailable. Retrying in 30 seconds.';
      $('#fd-total').textContent = '—';
      $('#fd-progress').removeAttribute('value');
      $('#fd-metrics').replaceChildren();
    } }
    finally { loading = false; }
  }
  async function personal() {
    if (!actions.address() || !serviceOn || joining) return;
    try { update(await call<Account>('GET','/me/founding')); }
    catch (error) { if (error instanceof SignedOut && alive() && member) { member = null; $('#fd-tools').replaceChildren(); buttons(); status('Sign in again to see your progress.'); } }
  }
  root.onclick = async e => {
    const button = (e.target as Element).closest('button');
    if (button?.id === 'fd-start') { actions.start(); return; }
    if (button?.id !== 'fd-join' || joining) return;
    joining = true;
    button.disabled = true;
    try {
      if (!await actions.authenticate() || !actions.address() || location.hash !== '#founding') return;
      const result = await call<Account>('POST','/me/founding',{ address: actions.address(), referral: ref || undefined });
      ref = '';
      try { sessionStorage.removeItem(linkKey); } catch { /* private browsing */ }
      // Connecting a wallet can remount this page.
      if (alive()) { update(result); void refresh(); }
      else if (location.hash === '#founding') { joining = false; stopFounding(); founding(actions); }
    } catch { if (location.hash === '#founding') $('#fd-status').textContent = 'Joining failed. Please check your connection and try again.'; }
    finally { joining = false; button.disabled = false; }
  };
  buttons();
  if (!serviceOn) { $('#fd-sync').textContent = 'Campaign service is offline.'; return; }
  void refresh(); void personal();
  timer = window.setInterval(() => { if (!document.hidden) { void refresh(); void personal(); } }, 30000);
}

function draw(canvas: HTMLCanvasElement, finished: boolean) {
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#101022'; c.fillRect(0,0,1080,720);
  const sun = c.createLinearGradient(700,0,990,520);
  ['#ffe492','#ff7158','#c347cb','#5555ff'].forEach((v,i) => sun.addColorStop(i/3,v));
  c.fillStyle = sun; c.beginPath(); c.arc(882,168,294,0,Math.PI*2); c.fill();
  c.fillStyle = '#101022'; c.beginPath(); c.arc(918,115,250,0,Math.PI*2); c.fill();
  c.fillStyle = '#fff'; c.font = 'bold 46px sans-serif'; c.fillText('Breakday',64,96);
  c.font = 'bold 88px sans-serif'; c.fillText(finished ? 'I reached' : 'I started',64,410);
  c.fillText(finished ? 'my savings day.' : 'a savings vault.',64,508);
  c.font = '32px sans-serif'; c.fillText('Founding 100    /    Stellar Testnet    /    Practice funds',64,650);
}
async function share(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
  if (!blob) throw new Error('Image unavailable');
  const file = new File([blob], 'breakday-milestone.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (error) { if ((error as Error).name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.download = file.name; a.href = URL.createObjectURL(file); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
