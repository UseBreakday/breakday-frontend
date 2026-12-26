import { renderSVG } from 'uqr';
import { about, shown } from './currency';
import { count, daysUntil, fromIso, full, iso, plus, short, today } from './dates';
import { esc } from './dom';
import { dollars, usd } from './money';
import { firstName, type Scene } from './screens';

export type Cheer = 'clap' | 'fire' | 'heart' | 'star';
export const CHEERS: Record<Cheer, string> = { clap: '👏', fire: '🔥', heart: '❤️', star: '⭐' };
export interface Member { id: string; name: string; me: boolean; saved: bigint | null; vaultId: number | null; showAmount: boolean }
export interface GroupPlan { name: string; cover: number; target: bigint; deadline: string }
export interface Group extends GroupPlan { id: string; mine: boolean; saved: bigint; link: string | null; members: Member[]; reactions: { from: string; to: string; kind: Cheer; at: number }[]; milestones: { percent: number; at: number }[] }
export type Preview = GroupPlan & { people: number };

export const siteLink = (hash: string): string => `${location.origin}${location.pathname}#${hash}`;
export const whatsApp = (text: string): string => `https://wa.me/?text=${encodeURIComponent(text)}`;
/** Links to share a private address. The picture is made here, so no other service sees the link. */
export function shareBox(link: string, text: string): string {
  const url = siteLink(link);
  return `<div class="qr" role="img" aria-label="QR code with the link">${renderSVG(url, { border: 2, whiteColor: '#fff', blackColor: '#000' })}</div><div class="st"><a class="pill dark big full" href="${esc(whatsApp(`${text} ${url}`))}" target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>${typeof navigator.share === 'function' ? `<button type="button" class="pill soft big full" data-send="${esc(url)}" data-text="${esc(text)}">Share another way</button>` : ''}<button type="button" class="pill soft big full" data-copy="${esc(url)}">Copy the link</button></div>`;
}

const part = (g: Group) => Math.min(100, Math.floor(Number(g.saved * 1000n / g.target) / 10));
const wide = (g: Group) => `<div class="prog" role="img" aria-label="${part(g)}% saved"><i style="width:${Math.min(100, dollars(g.saved) / dollars(g.target) * 100)}%"></i></div>`;
export const until = (g: GroupPlan): string => { const d = fromIso(g.deadline)!; return d < today() ? `Ended on ${full(d)}` : d.getTime() === today().getTime() ? 'Today is the day' : `${count(daysUntil(d.getTime()), 'day')} to go, until ${full(d)}`; };
const face = (m: Member, i: number, size = '') => `<i class="ava a${(i * 5 + 1) % 12} ${size}" aria-hidden="true">${esc([...m.name][0]?.toUpperCase() ?? '?')}</i>`;

export function groupsPage(s: Scene, groups: Group[] | null): string {
  const top = '<h1>Groups</h1><p class="lead">Save towards one thing, each in your own vault.</p>';
  if (!s.store.sample && !s.signedIn) return `${top}${s.canSignIn ? '<div class="card sign"><h3>See your groups</h3><p class="soft">Sign in with your wallet. It’s free and can’t move money.</p><button type="button" class="pill soft" data-act="sign">Sign in</button></div>' : '<div class="card"><h3>Not available right now</h3><p class="soft">Your own vaults work as usual.</p></div>'}`;
  if (!groups) return `${top}<div class="wait"><span class="spin"></span><p>Getting your groups</p></div>`;
  return `${top}<div class="row go"><button type="button" class="pill dark big" data-act="group-new">Start a group</button></div>
    ${groups.length ? `<div class="ideas">${groups.map(g => `<a class="card grp" href="#group-${g.id}"><span class="cover a${g.cover}"></span><h2>${esc(g.name)}</h2><p class="soft">${shown(g.saved)} of ${shown(g.target)}</p>${wide(g)}<div class="faces2">${g.members.slice(0, 6).map((m, i) => face(m, i, 'sm')).join('')}</div><p class="soft">${until(g)}</p></a>`).join('')}</div>` : '<div class="empty"><h2>Better together.</h2><p>A trip, a wedding, a family December. Everyone keeps their own money, and you all watch one light grow.</p></div>'}
    <p class="fine">A group never holds money. Everyone’s savings stay in their own vault, and only they can open it.</p>`;
}
export function groupPage(g: Group): string {
  const names = new Map(g.members.map(m => [m.id, m.me ? 'You' : m.name])), me = g.members.find(m => m.me);
  const row = (m: Member, i: number) => `<div class="mem">${face(m, i)}<span class="who"><b>${esc(m.name)}${m.me && m.name !== 'You' ? ' (you)' : ''}</b><small>${m.saved === null ? 'Keeps their amount private' : `${shown(m.saved)}${m.me && !m.showAmount ? ', only you see this' : ''}`}</small></span>${m.me ? '' : `<span class="cheers" role="group" aria-label="Cheer ${esc(m.name)} on">${(Object.keys(CHEERS) as Cheer[]).map(k => `<button type="button" data-cheer="${k}" data-to="${m.id}" aria-label="Send ${k}">${CHEERS[k]}</button>`).join('')}${g.mine ? `<button type="button" class="out" data-kick="${m.id}" aria-label="Remove ${esc(m.name)}">×</button>` : ''}</span>`}</div>`;
  return `<div class="cover big a${g.cover}"></div><div class="top"><h1>${esc(g.name)}</h1></div><p class="lead">${until(g)}</p>
    <div class="two"><div class="card answer"><span class="soft">Together you have</span><b>${shown(g.saved)}</b><span class="soft">of ${shown(g.target)}${about(g.target) ? `, ${about(g.target)}` : ''}</span>${wide(g)}<div class="quarters">${[25, 50, 75, 100].map(p => { const m = g.milestones.find(x => x.percent === p); return `<span class="${m ? 'on' : ''}">${p === 100 ? 'All of it' : `${p}%`}<small>${m ? short(m.at) : 'Not yet'}</small></span>`; }).join('')}</div>
      ${me ? '<button type="button" class="pill dark" data-act="group-add">Add to your vault</button>' : ''}</div>
    <div class="card"><h3>${count(g.members.length, 'person', 'people')}</h3><div class="mems">${g.members.map(row).join('')}</div><div class="row">${g.link ? '<button type="button" class="pill dark" data-act="group-invite">Invite people</button>' : ''}<button type="button" class="pill soft" data-act="group-me">Your settings</button></div></div></div>
    ${g.reactions.length ? `<h2 class="sec">Cheers</h2><div class="list">${g.reactions.slice(0, 12).map(r => `<div><span class="big1">${CHEERS[r.kind]}</span><b>${esc(names.get(r.from) ?? 'Someone')}</b><span>${r.to === me?.id ? 'cheered you on' : `cheered ${esc(names.get(r.to) ?? 'someone')} on`}, ${full(r.at)}</span></div>`).join('')}</div>` : ''}
    <div class="row sec">${g.mine ? '<button type="button" class="pill card2" data-act="group-edit">Change the goal</button>' : ''}<button type="button" class="pill card2" data-act="group-leave">Leave the group</button><a class="pill card2" href="#groups">All groups</a></div>
    <p class="fine">A group never holds money. ${g.members.length === 2 && me && !me.showAmount ? 'With only two of you, the total gives away how much each person has.' : 'Everyone sees the total. They see your own amount only if you show it.'}</p>`;
}
const COVERS = (now: number) => `<fieldset class="faces"><legend>Pick a colour</legend>${Array.from({ length: 12 }, (_, i) => `<label class="ava a${i}"><input type="radio" name="cover" value="${i}" ${i === now ? 'checked' : ''} aria-label="Colour ${i + 1}"></label>`).join('')}</fieldset>`;
export const planFields = (g?: GroupPlan): string => `<label>What’s it for?<input class="type" name="gname" maxlength="40" autocomplete="off" value="${esc(g?.name ?? '')}" placeholder="Family December"></label><label>How much altogether, in dollars?<input class="type" name="gtarget" inputmode="decimal" autocomplete="off" value="${g ? usd(g.target).slice(1) : '1,000'}"></label><label>By when?<input class="type" name="gday" type="date" min="${iso(plus(today(), 1))}" value="${g?.deadline ?? iso(plus(today(), 182))}"></label>${COVERS(g?.cover ?? 0)}`;
export function myFields(s: Scene, m?: Member): string {
  const open = s.store.vaults.filter(v => !v.closed);
  return `<label>Your name in the group<input class="type" name="dname" maxlength="30" autocomplete="given-name" value="${esc(m?.name ?? firstName())}"></label><label>Which of your vaults counts?<select class="type" name="gvault">${open.map(v => `<option value="${v.id}" ${v.id === m?.vaultId ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label><label class="tog"><span><b>Show my amount</b><small>Otherwise people only see the total</small></span><input type="checkbox" name="gshow" ${m?.showAmount ? 'checked' : ''}></label>`;
}
export function joinPage(p: Preview | null, problem: string, step: 'wallet' | 'sign' | 'vault' | 'ready'): string {
  if (problem) return `<h1>${esc(problem)}</h1><a class="pill glass big" href="#home">What is Breakday?</a>`;
  if (!p) return '<span class="spin"></span><p>Opening your invitation</p>';
  return `<h1>Join “${esc(p.name)}”?</h1><p>${count(p.people, 'person is', 'people are')} saving ${usd(p.target)} together by ${full(fromIso(p.deadline)!)}. Your money stays in your own vault, and only you can open it.</p>${step === 'vault' ? '<p class="soon">You need a vault first. We’ll bring you back here after.</p>' : ''}<button type="button" class="pill white big" data-go="join">${{ wallet: 'Connect a wallet', sign: 'Sign in to join', vault: 'Start a vault', ready: 'Join' }[step]}</button><p class="tiny">${step === 'wallet' ? 'It’s test money on Stellar’s test network.' : ''}</p>`;
}
