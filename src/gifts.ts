import { local, shown } from './currency';
import { count, daysUntil, full, iso, plus, today } from './dates';
import { esc } from './dom';
import { usd } from './money';
import { PERCENTS, RULES, STRICT_DAYS, canAsk, takeable } from './rules';
import { firstName, type Scene } from './screens';
import type { Gift, Kind, Rule, Vault } from './types';

export type Occasion = 'birthday' | 'graduation' | 'wedding' | 'christmas' | 'child' | 'anniversary' | 'other';
export const OCCASIONS: Record<Occasion, { name: string; line: string; face: string; kind: Kind; hue: [number, number] }> = {
  birthday: { name: 'Birthday', line: 'Happy birthday', face: '🎂', kind: 'other', hue: [0.25, 0.6] },
  graduation: { name: 'Graduation', line: 'Congratulations', face: '🎓', kind: 'school', hue: [0.7, 1] },
  wedding: { name: 'Wedding', line: 'To the two of you', face: '💍', kind: 'other', hue: [0, 0.2] },
  christmas: { name: 'Christmas', line: 'Merry Christmas', face: '🎄', kind: 'december', hue: [0.3, 0.5] },
  child: { name: 'For a child’s future', line: 'For your future', face: '🌱', kind: 'other', hue: [0.6, 0.9] },
  anniversary: { name: 'Anniversary', line: 'Happy anniversary', face: '❤️', kind: 'other', hue: [0.3, 0.4] },
  other: { name: 'Something else', line: 'A gift for you', face: '🎁', kind: 'other', hue: [0, 1] },
};
export interface CardText { fromName: string; text: string; occasion: Occasion }
export interface Card extends CardText { giftId: number; link: string }
export interface Pot { vaultId: number; link: string; ownerName: string; showProgress: boolean }
export interface Added { vaultId: number; from: string; amount: bigint; at: number; txHash: string; name: string | null; text: string | null }
/** What someone sees when they open a link to add to a vault, or a gift. */
export interface PotView { owner: string; vaultId: number; ownerName: string; name: string; openAt: number; rule: Rule; percent: number; accepting: boolean; progress: number | null }
export interface GiftView extends CardText { giver: string; giftId: number; recipient: string; name: string; amount: bigint; openAt: number; rule: Rule; state: 'waiting' | 'accepted' | 'taken-back' }

export const brief = (address: string): string => `${address.slice(0, 4)}…${address.slice(-4)}`;
export const isAddress = (text: string): boolean => /^G[A-Z2-7]{55}$/.test(text);

/* Starting a vault */
export function ruleStep(rule: Rule, percent: number, days: number): string {
  return `<div class="rules" role="radiogroup" aria-label="What if you need it sooner?">${(Object.keys(RULES) as Rule[]).map(r => {
    const far = r === 'strict' && days > STRICT_DAYS;
    return `<button type="button" role="radio" data-rule="${r}" aria-checked="${r === rule}" ${far ? 'disabled' : ''}><b>${RULES[r].name}</b><span>${far ? 'Only for dates within a year' : RULES[r].short}</span></button>`;
  }).join('')}</div>${rule === 'emergency' ? `<div class="quick" role="group" aria-label="How much you can take at once">${PERCENTS.map(p => `<button type="button" data-percent="${p}" aria-pressed="${p === percent}">${p}%</button>`).join('')}</div>` : ''}<p>${RULES[rule].long(percent)} You can’t change this later.</p>`;
}
export const sooner = (rule: Rule, percent: number): string => ({ wait: 'Ask, then wait two days', emergency: `${percent}% once, or wait two days`, flexible: 'Take it any time', strict: 'Not possible' })[rule];

/* On a vault's page */
export function outCard(v: Vault): string {
  const most = takeable(v);
  if (v.rule === 'strict') return `<div class="card"><h3>This one stays shut</h3><p class="soft">You chose Strict. Nothing comes out before ${full(v.openAt)}, and nobody can change that.</p></div>`;
  if (v.rule === 'flexible') return `<div class="card"><h3>Take some out</h3><p class="soft">This is a flexible vault. The date is only a goal.</p><div class="row"><button type="button" class="pill soft" data-do="take" ${most ? '' : 'disabled'}>Take money out</button><button type="button" class="pill soft" data-do="finish">Finish this vault</button></div></div>`;
  if (v.rule === 'emergency') return `<div class="card"><h3>In an emergency</h3><p class="soft">${v.shareUsed ? 'You’ve used your one time. The rest still needs the two-day wait.' : `One time, you can take up to ${v.percent}% straight away. That’s ${shown(most)} now.`}</p>${v.shareUsed ? '' : `<button type="button" class="pill soft" data-do="take" ${most ? '' : 'disabled'}>Take money out</button>`}</div>`;
  return '';
}
export function addedCard(v: Vault, pot: Pot | undefined, added: Added[], second: boolean): string {
  const mine = added.filter(a => a.vaultId === v.id), list = mine.length ? `<ul class="notes">${mine.slice(0, 6).map(a => `<li><b>${esc(a.name ?? brief(a.from))} added ${shown(a.amount)}</b>${a.text ? `<br>${esc(a.text)}` : ''}<small>${full(a.at)}</small></li>`).join('')}</ul>` : '';
  if (!second || v.closed) return list && `<div class="card"><h3>From other people</h3>${list}</div>`;
  if (!v.accepting) return `<div class="card"><h3>Let others add money</h3><p class="soft">Share a link so family and friends can put money in this vault. Whatever they add is yours.</p>${list}<button type="button" class="pill soft" data-do="accept-on">Turn it on</button></div>`;
  return `<div class="card"><h3>Others can add money</h3><p class="soft">${v.earlyAt ? 'Not while you’re waiting to open it early.' : 'Whatever they add is yours. They can’t take it back or open the vault.'}</p>${list}<div class="row">${v.earlyAt ? '' : `<button type="button" class="pill dark" data-do="pot">${pot ? 'Share the link' : 'Make a link'}</button>`}<button type="button" class="pill soft" data-do="accept-off">Turn it off</button></div></div>`;
}

/* Someone else's vault */
export const ways = (rule: Rule, name: string): string => (rule === 'flexible' ? `${name} can take it out at any time.` : rule === 'strict' ? 'Nobody can take it out before then.' : `It can open sooner, two days after ${name} asks.`);
export function addPage(p: PotView | null, problem: string, d: { amount: string; name: string; text: string }, wallet: boolean, done: boolean): string {
  if (problem) return `<h1>${esc(problem)}</h1><a class="pill glass big" href="#home">What is Breakday?</a>`;
  if (!p) return '<span class="spin"></span><p>Opening the link</p>';
  const name = esc(p.ownerName);
  if (done) return `<h1>Thank you.</h1><p>It’s in “${esc(p.name)}”, and ${name} will see it.</p><div class="row"><button type="button" class="pill white big" data-go="more">Add more</button><a class="pill glass big" href="#home">What is Breakday?</a></div>`;
  if (!p.accepting) return `<h1>${name} isn’t taking money for this right now.</h1><p>Ask them, or try the link again later.</p><a class="pill glass big" href="#home">What is Breakday?</a>`;
  return `<h1>Add to ${name}’s “${esc(p.name)}”?</h1><p>It belongs to ${name} as soon as you add it, and you can’t take it back. It opens on ${full(p.openAt)}. ${ways(p.rule, name)}</p>
    <div class="quick">${['5', '10', '25', '50'].map(a => `<button type="button" data-give="${a}" aria-pressed="${d.amount === a}">$${a}</button>`).join('')}</div>
    <input type="text" id="g-amount" inputmode="decimal" autocomplete="off" aria-label="Or type an amount in dollars" placeholder="Or type an amount" value="${esc(d.amount)}">
    <input type="text" id="g-name" maxlength="40" autocomplete="name" aria-label="Your name, or a nickname" placeholder="Your name (optional)" value="${esc(d.name)}">
    <input type="text" id="g-text" maxlength="280" autocomplete="off" aria-label="A message" placeholder="A message (optional)" value="${esc(d.text)}">
    <button type="button" class="pill white big" data-go="add">${wallet ? 'Add it' : 'Connect a wallet to add'}</button><p class="tiny">Test money only. Your wallet’s address and the amount are public on Stellar.</p>`;
}

/* Gifts */
export function giftsPage(s: Scene, cards: Card[]): string {
  const state = (g: Gift) => ({ waiting: 'Waiting for them to accept', accepted: 'Accepted. It’s theirs now', 'taken-back': 'You took it back' })[g.state];
  const list = s.store.gifts.map(g => { const c = cards.find(x => x.giftId === g.id); return `<div class="card gift"><span class="big1" aria-hidden="true">${OCCASIONS[c?.occasion ?? 'other'].face}</span><h2>${esc(g.name)}</h2><p class="soft">${shown(g.amount)} for ${esc(brief(g.recipient))}, opens ${full(g.openAt)}</p><p>${state(g)}</p>${g.state === 'waiting' ? `<div class="row"><button type="button" class="pill dark" data-card="${g.id}">${c ? 'Share the card' : 'Make the card'}</button><button type="button" class="pill soft" data-back="${g.id}">Take it back</button></div>` : ''}</div>`; }).join('');
  return `<h1>Gifts</h1><p class="lead">Lock money for someone, until their day.</p><div class="row go"><button type="button" class="pill dark big" data-act="give">Give a gift</button><button type="button" class="pill card2 big" data-act="receive">Receive a gift</button></div>
    ${list ? `<div class="ideas">${list}</div>` : '<div class="empty"><h2>Something to look forward to.</h2><p>A birthday, a graduation, a wedding. You choose the day, and it opens for them then.</p></div>'}
    <p class="fine">You can take a gift back until they accept it. After that it’s theirs, and only their wallet can open it.</p>`;
}
export const giftForm = (to: string, d?: Partial<CardText> & { amount?: string }): string => `<div class="form"><label>Who is it for? Their wallet address<input class="type" name="to" maxlength="56" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="It starts with G" value="${esc(to)}"></label><label>What’s it for?<select class="type" name="occasion">${Object.entries(OCCASIONS).map(([k, o]) => `<option value="${k}" ${k === (d?.occasion ?? 'birthday') ? 'selected' : ''}>${o.name}</option>`).join('')}</select></label><label>How much, in dollars?<input class="type" name="amount" inputmode="decimal" autocomplete="off" value="${esc(d?.amount ?? '10')}"></label><label>When does it open?<input class="type" name="day" type="date" min="${iso(plus(today(), 1))}" max="${iso(plus(today(), 5 * 365 - 1))}" value="${iso(plus(today(), 30))}"></label><label>What if they need it sooner?<select class="type" name="rule"><option value="wait">They can ask, then wait two days</option><option value="strict">They can’t open it before the day</option></select></label><label>From<input class="type" name="from" maxlength="40" autocomplete="given-name" value="${esc(d?.fromName ?? firstName())}"></label><label>A message, if you like<input class="type" name="text" maxlength="280" autocomplete="off" value="${esc(d?.text ?? '')}"></label></div>`;
export function giftPage(g: GiftView | null, problem: string, me: string | null): string {
  if (problem) return `<h1>${esc(problem)}</h1><a class="pill glass big" href="#home">What is Breakday?</a>`;
  if (!g) return '<span class="spin"></span><p>Opening your gift</p>';
  const o = OCCASIONS[g.occasion], from = esc(g.fromName), when = daysUntil(g.openAt) > 0 ? `It opens on ${full(g.openAt)}, in ${count(daysUntil(g.openAt), 'day')}.` : 'It can be opened now.';
  const words = g.text ? `<p class="said">“${esc(g.text)}”</p>` : '';
  if (g.state === 'taken-back') return `<h1>This gift isn’t here any more.</h1><p>${from} took it back before it was accepted. It’s best to ask them.</p>`;
  if (g.state === 'accepted') return `<h1>${o.line}</h1>${words}<p>From ${from}. It’s been accepted. ${when}</p><a class="pill white big" href="#vaults">See your vaults</a>`;
  const wrong = me !== null && me !== g.recipient;
  return `<h1>${o.line}</h1>${words}<p>${from} locked ${usd(g.amount)}${local(g.amount) ? `, about ${local(g.amount)},` : ''} for you. ${when} ${g.rule === 'strict' ? 'It can’t be opened before then.' : 'If you need it sooner, you ask and wait two days.'}</p>
    ${wrong ? `<p class="soon">This gift is for the wallet ${esc(brief(g.recipient))}. You’re using ${esc(brief(me))}.</p>` : ''}<button type="button" class="pill white big" data-go="${me === null ? 'gift-wallet' : 'gift'}" ${wrong ? 'disabled' : ''}>${me === null ? 'Connect your wallet' : 'Accept it'}</button><p class="tiny">Once you accept, it’s yours, and only your wallet can open it. It’s test money.</p>`;
}
export const early = (v: Vault): boolean => canAsk(v) && !v.earlyAt;
