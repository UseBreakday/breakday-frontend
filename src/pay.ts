import { renderSVG } from 'uqr';
import { balance, local, shown } from './currency';
import { esc } from './dom';
import { usd } from './money';
import { siteLink, whatsApp } from './together';

/** Money coming in from outside, and going out. Only ever USDC, and only on the test network for now. */
export interface Memo { type: 'text' | 'id'; value: string }
/** What we can find out about a wallet before anything is sent to it. */
export interface Payee { usdc: boolean; needsMemo: boolean }

/** Four letters at a time, so two people can compare it. */
export const spaced = (a: string): string => a.match(/.{1,4}/g)!.join(' ');
/** Takes an address on its own, or any Breakday link with one in it. */
export const addressIn = (text: string): string => /(?<![A-Z0-9])G[A-Z2-7]{55}(?![A-Z0-9])/.exec(text.replace(/\s+/g, ''))?.[0] ?? '';
export const memoBytes = (text: string): number => new TextEncoder().encode(text).length;
/** A number too big for Stellar would silently become another one, so it is refused. */
export const goodId = (text: string): boolean => /^\d{1,20}$/.test(text) && BigInt(text) <= 18_446_744_073_709_551_615n;

export function receiveSheet(address: string): string {
  const url = siteLink(`pay-${address}`);
  return `<h2>Receive money</h2><p>Scan this from another wallet, or send someone your link.</p><p class="came" role="status" data-came></p><div class="qr" role="img" aria-label="QR code with your address">${renderSVG(address, { border: 2, whiteColor: '#fff', blackColor: '#000' })}</div><p class="secret small" translate="no">${esc(spaced(address))}</p>
    <div class="st"><button type="button" class="pill dark big full" data-copy="${esc(address)}">Copy my address</button><a class="pill soft big full" href="${esc(whatsApp(`You can send me USDC on Breakday with this link: ${url}`))}" target="_blank" rel="noopener noreferrer">Send my link on WhatsApp</a><button type="button" class="pill soft big full" data-x="ok">Done</button></div><small>Only USDC on Stellar’s test network. Anything else could be lost for good. Don’t send real money here.</small>`;
}
export function sendForm(free: bigint, to = ''): string {
  return `<h2>Send money</h2><p>You have ${shown(free)} to send.</p><div class="form"><label>Who gets it? Paste their address or link<input class="type" name="to" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(to)}"></label><label>How much, in dollars?<input class="type" name="amount" inputmode="decimal" autocomplete="off"></label><p class="hint" data-hint></p>
    <label>Memo, only if they gave you one<input class="type" name="memo" maxlength="28" autocomplete="off" autocapitalize="off" spellcheck="false"></label><label data-memo-kind hidden>What did they call it?<select class="type" name="kind"><option value="id">Memo ID</option><option value="text">Memo text</option></select></label></div><p role="alert"></p><div class="st"><button class="pill dark big full" data-x="next">Next</button><button class="pill soft big full" data-x="no">Not now</button></div>`;
}
export function confirmSheet(to: string, amount: bigint, memo?: Memo): string {
  const mine = local(amount);
  return `<h2>Send ${usd(amount)}?</h2><dl class="facts"><div><dt>They get</dt><dd>${usd(amount)}${mine ? `, about ${mine}` : ''}</dd></div>${memo ? `<div><dt>${memo.type === 'id' ? 'Memo ID' : 'Memo text'}</dt><dd>${esc(memo.value)}</dd></div>` : ''}</dl><p>To this address. Check the first and last letters.</p><p class="secret small" translate="no">${esc(spaced(to))}</p><p>You can’t take it back.</p><div class="st"><button class="pill dark big full" data-x="yes">Send it</button><button class="pill soft big full" data-x="no">Not now</button></div>`;
}
/** Shown on the dashboard, next to what is locked. */
export const purse = (free: bigint): string => `<div class="card purse"><div><span class="soft">In your wallet</span><b>${balance(free)}</b></div><div class="row"><button type="button" class="pill soft" data-act="money-in">Receive</button><button type="button" class="pill soft" data-act="money-out">Send</button></div></div>`;
