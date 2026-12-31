import { config } from './config';
import type { Rates } from './currency';
import type { Category, Plan, Skip } from './habits';
import type { Prefs } from './prefs';
import type { Added, Card, CardText, GiftView, Pot, PotView } from './gifts';
import type { Rule } from './types';
import type { Cheer, Group, GroupPlan, Member, Preview } from './together';
import type { Moment as Happened } from './stats';
import { Shown } from './types';
import type { Wallet } from './wallet';

export type Answer = 'invited' | 'accepted' | 'declined' | 'stopped';
export interface Friend { firstName: string; status: Answer; shareProgress: boolean; shareAmount: boolean; alerts: boolean; link: string | null }
export interface Me { address: string; email: string | null; emailVerified: boolean }
export interface Moment { type: string; amount: string | null; at: number; txHash: string }
export interface Note { text: string; at: number; from: string }
export interface Visit {
  status: Answer;
  friendFirstName: string;
  alerts: boolean;
  vault: { name: string; openAt: number; earlyAt: number | null; progress: number | null; amount: string | null; state: 'shut' | 'asked' | 'openable' | 'opened' };
}

/** History, settings, friends and reminders. Saving and opening never depend on any of this. */
export const serviceOn = config.apiUrl !== '';

interface RawRule { tag: string; percent: number | null }
const rule = (r: RawRule) => ({ rule: r.tag.toLowerCase() as Rule, percent: r.percent ?? 0 });
/** How someone appears in a group. */
export interface InGroup { displayName: string; vaultId: number; showAmount: boolean }

export class SignedOut extends Shown {}

export async function call<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}/v1${path}`, {
      method, credentials: 'include', signal: AbortSignal.timeout(20_000),
      ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}),
    });
  } catch {
    throw new Shown('We couldn’t reach our message service. Your vaults still work as usual.');
  }
  if (res.status === 204) return undefined as T;
  const answer = await res.json().catch(() => null) as { error?: { message?: unknown } } | null;
  if (res.ok && answer) return answer as T;
  const message = typeof answer?.error?.message === 'string' ? answer.error.message.replace(/'/g, '’') : 'Our message service isn’t answering right now. Your vaults still work as usual.';
  throw res.status === 401 ? new SignedOut(message) : new Shown(message);
}

export const api = {
  me: () => call<Me>('GET', '/me'),
  friends: async () => new Map((await call<{ vaults: { id: number; friend: Friend | null }[] }>('GET', '/vaults')).vaults.flatMap(v => (v.friend ? [[v.id, v.friend] as const] : []))),
  history: async (id: number) => (await call<{ items: Moment[] }>('GET', `/vaults/${id}/history`)).items,
  settings: async () => (await call<{ settings: Prefs | null }>('GET', '/me/settings')).settings,
  saveSettings: (p: Prefs) => call<void>('PUT', '/me/settings', p),
  plans: async () => (await call<{ plans: (Omit<Plan, 'amount' | 'step'> & { amount: string; step: string })[] }>('GET', '/plans')).plans.map(p => ({ ...p, amount: BigInt(p.amount), step: BigInt(p.step) })),
  savePlan: ({ vaultId, ...p }: Plan) => call<void>('PUT', `/vaults/${vaultId}/plan`, { ...p, amount: p.amount.toString(), step: p.step.toString() }),
  /** Has the service look at the contract again, after automatic saving is started or stopped. */
  watchAuto: (id: number) => call<void>('PUT', `/vaults/${id}/auto`),
  dropPlan: (id: number) => call<void>('DELETE', `/vaults/${id}/plan`),
  skips: async (): Promise<Skip[]> => (await call<{ items: { category: Category; vaultId: number; amount: string; at: number }[] }>('GET', '/skips')).items.map(x => ({ category: x.category, vaultId: x.vaultId, amount: BigInt(x.amount), at: x.at * 1000 })),
  skip: (txHash: string, category: Category) => call<void>('POST', '/skips', { txHash, category }),
  features: () => call<{ emails: boolean; push?: string | null; auto?: boolean }>('GET', '/features'),
  addDevice: (d: { endpoint: string; keys: { p256dh: string; auth: string } }) => call<void>('PUT', '/devices', d),
  forgetDevice: (endpoint: string) => call<void>('POST', '/devices/forget', { endpoint }),
  rates: () => call<Rates>('GET', '/rates'),
  async activity(): Promise<{ moments: Happened[]; partial: boolean }> {
    const r = await call<{ items: (Moment & { vaultId: number })[]; complete: boolean; gap: boolean }>('GET', '/activity');
    return { partial: r.gap || !r.complete, moments: r.items.map(m => ({ vaultId: m.vaultId, type: m.type, amount: m.amount === null ? null : BigInt(m.amount), at: m.at * 1000, txHash: m.txHash })) };
  },
  notes: async (id: number) => (await call<{ messages: Note[] }>('GET', `/vaults/${id}/messages`)).messages,
  invite: (id: number, friend: { firstName: string; email: string; ownerName: string }) => call<void>('PUT', `/vaults/${id}/friend`, friend),
  inviteLink: async (id: number, friend: { firstName: string; ownerName: string }) => (await call<{ link: string }>('POST', `/vaults/${id}/friend/link`, friend)).link,
  share: (id: number, what: { progress: boolean; amount: boolean }) => call<void>('PUT', `/vaults/${id}/friend/share`, what),
  alertMe: (token: string, email: string) => call<void>('POST', `/friend/${token}/email`, { email }),
  groups: async (): Promise<Group[]> => (await call<{ groups: (Omit<Group, 'target' | 'saved' | 'members'> & { target: string; saved: string; members: (Omit<Member, 'saved'> & { saved: string | null })[] })[] }>('GET', '/groups')).groups
    .map(g => ({ ...g, target: BigInt(g.target), saved: BigInt(g.saved), members: g.members.map(m => ({ ...m, saved: m.saved === null ? null : BigInt(m.saved) })), reactions: g.reactions.map(r => ({ ...r, at: r.at * 1000 })), milestones: g.milestones.map(m => ({ ...m, at: m.at * 1000 })) })),
  startGroup: async (g: GroupPlan, me: InGroup) => (await call<{ id: string }>('POST', '/groups', { ...g, target: g.target.toString(), ...me })).id,
  editGroup: (id: string, g: GroupPlan) => call<void>('PUT', `/groups/${id}`, { ...g, target: g.target.toString() }),
  newGroupLink: async (id: string) => (await call<{ link: string }>('POST', `/groups/${id}/link`)).link,
  preview: async (token: string): Promise<Preview> => { const g = await call<Omit<Preview, 'target'> & { target: string }>('GET', `/groups/join/${token}`); return { ...g, target: BigInt(g.target) }; },
  joinGroup: async (token: string, me: InGroup) => (await call<{ id: string }>('POST', `/groups/join/${token}`, me)).id,
  groupMe: (id: string, me: InGroup) => call<void>('PUT', `/groups/${id}/me`, me),
  leaveGroup: (id: string) => call<void>('DELETE', `/groups/${id}/me`),
  kick: (id: string, member: string) => call<void>('DELETE', `/groups/${id}/members/${member}`),
  cheer: (id: string, to: string, kind: Cheer) => call<void>('POST', `/groups/${id}/react`, { to, kind }),
  pots: async () => (await call<{ pots: Pot[] }>('GET', '/pots')).pots,
  makePot: async (id: number, p: { ownerName: string; showProgress: boolean }) => (await call<{ link: string }>('PUT', `/vaults/${id}/pot`, p)).link,
  stopPot: (id: number) => call<void>('DELETE', `/vaults/${id}/pot`),
  pot: async (token: string): Promise<PotView> => { const p = await call<Omit<PotView, 'rule' | 'percent'> & { rule: RawRule }>('GET', `/pot/${token}`); return { ...p, ...rule(p.rule), openAt: p.openAt * 1000 }; },
  added: async (): Promise<Added[]> => (await call<{ items: (Omit<Added, 'amount'> & { amount: string })[] }>('GET', '/added')).items.map(a => ({ ...a, amount: BigInt(a.amount), at: a.at * 1000 })),
  note: (n: { txHash: string; name: string; text: string }) => call<void>('POST', '/notes', n),
  cards: async () => (await call<{ cards: Card[] }>('GET', '/cards')).cards,
  makeCard: async (giftId: number, c: CardText) => (await call<{ link: string }>('POST', '/cards', { giftId, ...c })).link,
  card: async (token: string): Promise<GiftView> => {
    const g = await call<Omit<GiftView, 'rule' | 'amount' | 'state'> & { rule: RawRule; amount: string; state: string }>('GET', `/card/${token}`);
    return { ...g, rule: rule(g.rule).rule, amount: BigInt(g.amount), openAt: g.openAt * 1000, state: g.state === 'Waiting' ? 'waiting' : g.state === 'Accepted' ? 'accepted' : 'taken-back' };
  },
  remove: (id: number) => call<void>('DELETE', `/vaults/${id}/friend`),
  setEmail: (email: string) => call<void>('PUT', '/me/email', { email }),
  clearEmail: () => call<void>('DELETE', '/me/email'),
  confirmEmail: (token: string) => call<void>('POST', '/email/confirm', { token }),
  erase: () => call<void>('DELETE', '/me'),
  signOut: () => call<void>('POST', '/auth/signout'),
  async signIn(wallet: Wallet) {
    const { transaction } = await call<{ transaction: string }>('GET', `/auth/challenge?address=${wallet.address}`);
    const { harmless } = await import('./signin');
    if (!harmless(transaction, wallet.address)) throw new Shown('That sign-in request didn’t look right, so we stopped it. Nothing was signed.');
    await call('POST', '/auth/verify', { transaction: await wallet.sign(transaction) });
  },
  visit: (token: string) => call<Visit>('GET', `/friend/${token}`),
  answer: (token: string, answer: 'accept' | 'decline' | 'stop') => call<void>('POST', `/friend/${token}/${answer}`),
  write: (token: string, text: string) => call<void>('POST', `/friend/${token}/messages`, { text }),
};
