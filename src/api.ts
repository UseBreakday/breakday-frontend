import { config } from './config';
import type { Rates } from './currency';
import type { Category, Plan, Skip } from './habits';
import type { Prefs } from './prefs';
import type { Moment as Happened } from './stats';
import { Shown } from './types';
import type { Wallet } from './wallet';

export type Answer = 'invited' | 'accepted' | 'declined' | 'stopped';
export interface Friend { firstName: string; status: Answer }
export interface Me { address: string; email: string | null; emailVerified: boolean }
export interface Moment { type: string; amount: string | null; at: number; txHash: string }
export interface Note { text: string; at: number; from: string }
export interface Visit {
  status: Answer;
  friendFirstName: string;
  vault: { name: string; openAt: number; earlyAt: number | null; state: 'shut' | 'asked' | 'openable' | 'opened' };
}

/** History, settings, friends and reminders. Saving and opening never depend on any of this. */
export const serviceOn = config.apiUrl !== '';

export class SignedOut extends Shown {}

async function call<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<T> {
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
  const message = typeof answer?.error?.message === 'string' ? answer.error.message : 'Our message service isn’t answering right now. Your vaults still work as usual.';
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
  dropPlan: (id: number) => call<void>('DELETE', `/vaults/${id}/plan`),
  skips: async (): Promise<Skip[]> => (await call<{ items: { category: Category; vaultId: number; amount: string; at: number }[] }>('GET', '/skips')).items.map(x => ({ category: x.category, vaultId: x.vaultId, amount: BigInt(x.amount), at: x.at * 1000 })),
  skip: (txHash: string, category: Category) => call<void>('POST', '/skips', { txHash, category }),
  features: () => call<{ emails: boolean }>('GET', '/features'),
  rates: () => call<Rates>('GET', '/rates'),
  async activity(): Promise<{ moments: Happened[]; partial: boolean }> {
    const r = await call<{ items: (Moment & { vaultId: number })[]; complete: boolean; gap: boolean }>('GET', '/activity');
    return { partial: r.gap || !r.complete, moments: r.items.map(m => ({ vaultId: m.vaultId, type: m.type, amount: m.amount === null ? null : BigInt(m.amount), at: m.at * 1000, txHash: m.txHash })) };
  },
  notes: async (id: number) => (await call<{ messages: Note[] }>('GET', `/vaults/${id}/messages`)).messages,
  invite: (id: number, friend: { firstName: string; email: string; ownerName: string }) => call<void>('PUT', `/vaults/${id}/friend`, friend),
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
