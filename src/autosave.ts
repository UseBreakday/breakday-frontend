import { full } from './dates';
import { shown } from './currency';
import { usd } from './money';
import type { AutoSave, Vault } from './types';

export const DAY_SECONDS = 86_400;
const each = (every: number) => (every === DAY_SECONDS ? 'every day' : every === 7 * DAY_SECONDS ? 'every week' : `every ${Math.round(every / DAY_SECONDS)} days`);

/** `auto` is undefined while we are still asking Stellar. */
export function autoCard(auto: AutoSave | null | undefined): string {
  if (auto === undefined) return '';
  if (!auto) return '<div class="card"><h3>Auto-save</h3><p class="soft">Approve once, and a set amount moves from your wallet into this vault by itself.</p><button class="pill soft" data-do="auto">Set up auto-save</button></div>';
  return `<div class="card"><h3>Auto-save: ${shown(auto.amount)} ${each(auto.every)}</h3><p class="soft">${auto.left} to go. ${auto.next <= Date.now() ? 'The next one is due now' : `The next one is from ${full(auto.next)}`}. If your wallet is short that day, nothing moves.</p><div class="row"><button class="pill soft" data-do="auto">Change</button><button class="pill soft" data-do="auto-stop">Stop auto-save</button></div></div>`;
}

export function autoForm(v: Vault, auto: AutoSave | null): string {
  const weekly = auto?.every === 7 * DAY_SECONDS;
  return `<h2>Auto-save into ${v.name.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)}</h2><p>Your wallet asks you to approve the total once. After that it moves by itself, into this vault only, and you can stop it any time.</p><div class="form">
    <label>How much each time, in dollars?<input class="type" name="amount" inputmode="decimal" autocomplete="off" value="${auto ? usd(auto.amount).slice(1) : '1'}"></label><p class="hint" data-hint></p>
    <label>How often?<select class="type" name="every"><option value="${DAY_SECONDS}" ${weekly ? '' : 'selected'}>Every day</option><option value="${7 * DAY_SECONDS}" ${weekly ? 'selected' : ''}>Every week</option></select></label>
    <label>How many times?<input class="type" name="times" type="number" min="1" max="180" value="${auto?.left ?? (weekly ? 12 : 30)}"></label></div>
    ${v.accepting ? '' : '<p class="soft">Your wallet will ask twice. The first turns on money from outside for this vault, so anyone with its link can add to it too.</p>'}
    <p role="alert"></p><div class="st"><button class="pill dark big full" data-x="save">Start auto-save</button><button class="pill soft big full" data-x="no">Not now</button></div>`;
}

/** What is wrong with these choices, in words, or nothing. The contract checks them again. */
export function autoProblem(v: Vault, amount: bigint | null, every: number, times: number, now = Date.now()): string | null {
  if (!amount || amount < 10_000_000n) return 'Type an amount of $1 or more.';
  if (!Number.isInteger(times) || times < 1) return 'How many times should it save?';
  if (times * every > 180 * DAY_SECONDS) return `Up to ${Math.floor((180 * DAY_SECONDS) / every)} times at this pace. You can set it up again after.`;
  if (now + (times - 1) * every * 1000 >= v.openAt) return 'That runs past the day the vault opens. Choose fewer times.';
  return null;
}
