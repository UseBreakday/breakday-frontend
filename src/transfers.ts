import { $, ask, esc } from './dom';
import { currencyButtonLabel, prefs } from './prefs';
import { canAsk, RULES } from './rules';
import { opensAt } from './stats';
import { withTime } from './dates';
import type { Store, Vault } from './types';
import { access, codes, converted, decimal, equivalent, methods, readMinor, snapshot, usdc, type Code, type Direction } from './exchange';
import './transfers.css';

export const transferButtons = (canDeposit = true) => `<div class="fx-launch">
  <div><b>Test money</b><span>NGN · USD · GHS</span></div>
  <div class="pair"><button class="pill soft" data-act="fx-deposit" ${canDeposit ? '' : 'disabled'}>Add money</button><button class="pill soft" data-act="fx-withdraw">Withdraw</button></div>
</div>`;

const note = 'Simulation only. No bank or Mobile Money transfer. Only test USDC moves between your wallet and vault.';
const row = (name: string, value: string) => `<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`;
const stamp = (sample: boolean) => `<span class="fx-tag">${sample ? 'Sample' : 'Stellar Testnet'} · Simulation</span>`;
const button = (id: string, title: string, primary = false) => `<button class="pill ${primary ? 'dark' : 'soft'} full" data-x="${id}">${title}</button>`;
const format = (code: Code, sum: bigint) => code + ' ' + decimal(sum);
export interface Order {
  vault: Vault; direction: Direction; amount: bigint; kind: 'take' | 'deposit' | 'open';
  code: Code; rate: ReturnType<typeof snapshot>; method: string;
}

export async function drawer(store: Store, direction: Direction, ready: (v: Vault) => boolean, selected?: Vault): Promise<Order | 'fund' | 'new' | { visit: number } | null> {
  const deposit = direction === 'deposit', title = deposit ? 'Deposit' : 'Withdraw';
  const options = store.vaults.filter(v => !v.closed && (!deposit || (!ready(v) && v.earlyAt === null)));
  if (!options.length) {
    const answer = await ask(`${stamp(store.sample)}<h2>${title}</h2><p>${deposit ? 'Start a new vault to make your first deposit. Choose NGN, USD or GHS when you set the amount.' : 'You need an open vault to withdraw.'}</p><div class="st">${button('new','Start a vault',true)}${button('cancel','Cancel')}</div>`);
    return answer === 'new' ? 'new' : null;
  }
  let vault = options.find(v => v.id === selected?.id) ?? options[0]!;
  let code: Code = prefs.currency === 'NGN' || prefs.currency === 'GHS' ? prefs.currency : 'USD';
  const rates = { USD: snapshot('USD'), GHS: snapshot('GHS'), NGN: snapshot('NGN') };
  let method = 0, text = '', maximum = false;
  for (;;) {
    const quote = rates[code], { kind, max } = access(vault, direction, store.wallet, ready(vault));
    const full = kind === 'open', blocked = max <= 0n;
    const emergency = kind === 'take' && vault.rule === 'emergency';
    const rule = full ? 'Opening returns the full balance and closes this vault.' :
      emergency && !blocked ? 'A withdrawal of any size uses your one emergency allowance.' :
      vault.earlyAt ? 'Early opening requested. Available ' + withTime(opensAt(vault)) + '.' :
      emergency && vault.shareUsed ? 'Emergency share used. Request early opening for the rest.' : RULES[vault.rule].long(vault.percent);
    const rate = `1 test USDC ≈ ${quote.label} ${code} · ${quote.fallback ? 'Example rate' : code === 'USD' ? 'Test dollars' : '<a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">ExchangeRate-API estimate</a>'}`;

    const limit = format(code, equivalent(max, quote));
    const action = blocked ? (deposit ? button('fund',store.sample ? 'How to refill' : 'Get test money',true) :
      button('visit', canAsk(vault) && !vault.earlyAt ? 'View vault to request early opening' : 'View vault',true)) :
      button('review', deposit ? 'Review deposit' : 'Review withdrawal', true);
    const pending = ask(`<div class="fx">${stamp(store.sample)}<h2>${title}</h2>
      <button hidden data-x="switch"></button><div class="form"><label>Vault<select class="type" id="fx-vault">${options.map(v => `<option value="${v.id}" ${v === vault ? 'selected' : ''}>${esc(v.name)} · #${v.id}</option>`).join('')}</select></label>
      <div class="fx-codes" role="group" aria-label="Currency">${codes.map(c => `<button data-x="${c}" aria-pressed="${c === code}">${currencyButtonLabel(c)}</button>`).join('')}</div>
      ${!deposit ? `<p class="fx-rule">${esc(rule)}</p>` : ''}
      ${blocked ? (deposit ? '<p>Fund your test wallet before depositing.</p>' : '') : `
      <label>${deposit ? 'From' : 'To'} · simulated<select class="type" id="fx-method">${methods[code].map((m,i) => `<option ${method === i ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <label>Amount in ${code}<span class="fx-input"><input class="type" id="fx-amount" inputmode="decimal" autocomplete="off" placeholder="0.00" maxlength="19" ${full ? 'readonly' : ''} value="${full || maximum ? decimal(equivalent(max, quote)) : esc(text)}">${full ? '' : '<button id="fx-max" type="button">Max</button>'}</span></label>
      <p>${deposit ? 'In wallet' : 'Available'} · ${prefs.hideBalance && !full ? '••••' : limit}</p>
      <div class="fx-total"><b id="fx-value" aria-live="polite"></b><span>${rate}</span></div>`}</div>
      <small>${note}</small><div class="st">${action}${button('cancel','Cancel')}</div></div>`);
    const select = $<HTMLSelectElement>('#fx-vault');
    select.onchange = () => { $('#sheet [data-x=switch]').click(); };
    let amount = 0n;
    if (!blocked) {
      const field = $<HTMLInputElement>('#fx-amount'), review = $<HTMLButtonElement>('[data-x=review]');
      const update = () => {
        const minor = readMinor(field.value);
        amount = full || maximum ? max : minor ? converted(minor, quote) : 0n;
        const invalid = amount <= 0n || amount > max;
        review.disabled = invalid;
        $('#fx-value').classList.toggle('over', !!field.value.trim() && invalid);
        $('#fx-value').textContent = !field.value.trim() ? '' : invalid ? (amount > max ? `Too much. You can ${deposit ? 'add' : 'take out'} up to ${prefs.hideBalance && !full ? 'your balance' : limit}.` : 'Enter a positive amount with up to 2 decimals') : usdc(amount);
      };
      field.oninput = () => { maximum = false; text = field.value; update(); };
      if (!full) $('#fx-max').onclick = () => { maximum = true; field.value = decimal(equivalent(max, quote)); update(); };
      $<HTMLSelectElement>('#fx-method').onchange = e => { method = (e.target as HTMLSelectElement).selectedIndex; };
      update();
    }
    const choice = await pending;
    if (choice === 'switch') { vault = options.find(v => v.id === Number(select.value))!; text = ''; maximum = false; continue; }
    if (codes.some(c => c === choice)) {
      if (choice !== code) { code = choice as Code; method = 0; text = ''; maximum = false; }
      continue;
    }
    if (choice === 'visit') return { visit: vault.id };
    if (choice === 'fund') return 'fund';
    if (choice !== 'review' || !amount || amount > max || kind === 'closed') return null;
    const route = methods[code][method]!;
    const confirm = await ask(`<div class="fx">${stamp(store.sample)}<h2>Review ${deposit ? 'deposit' : 'withdrawal'}</h2>
      <dl class="facts">${row('Vault',vault.name + ' · #' + vault.id)}${row(deposit ? 'From' : 'To', route + ' (simulated)')}
      ${row('Local estimate', format(code, equivalent(amount,quote)))}${row(deposit ? 'Into vault' : 'To wallet',usdc(amount))}
      ${row('Breakday fee','0.00 ' + code)}</dl><p>${rate}</p>
      ${!deposit ? `<p class="fx-rule">${esc(rule)}</p>` : ''}
      <small>${note}</small><div class="st">${button('confirm',full ? 'Confirm and close vault' : deposit ? 'Confirm deposit' : 'Confirm withdrawal',true)}${button('back','Edit')}${button('cancel','Cancel')}</div></div>`);
    if (confirm === 'back') continue;
    if (confirm !== 'confirm') return null;
    return { vault, direction, amount, kind, code, rate: quote, method: route };
  }
}

export function receipt(order: Order, actual: bigint, sample: boolean) {
  const deposit = order.direction === 'deposit';
  return ask(`<div class="fx">${stamp(sample)}<h2>${deposit ? 'Deposit' : 'Withdrawal'} complete</h2>
    <p>${usdc(actual)} ${deposit ? 'added to ' + esc(order.vault.name) : 'returned to your wallet'}.</p>
    <dl class="facts">${row('Simulated amount',format(order.code,equivalent(actual,order.rate)))}${row('Method',order.method)}${row('Breakday fee','0.00 ' + order.code)}</dl>
    <small>${note}</small><div class="st">${button('done','Done',true)}</div></div>`);
}
