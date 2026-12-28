import { Shown, type Store, type Vault, type Gift, type WalletState } from './types';

/** The last thing we saw on Stellar for one wallet, so people can look at their vaults without internet. It is all public there anyway. */
const KEY = 'breakday-seen';
interface Seen { address: string; at: number; wallet: bigint | null; state: WalletState; vaults: Vault[]; gifts: Gift[] }
const pack = (_: string, x: unknown) => (typeof x === 'bigint' ? { $n: x.toString() } : x);
const unpack = (_: string, x: unknown) => (x && typeof x === 'object' && '$n' in x ? BigInt(String(x.$n)) : x);

export function keep(s: Store, at = Date.now()): void {
  if (s.sample || !s.address) return;
  try { localStorage.setItem(KEY, JSON.stringify({ address: s.address, at, wallet: s.wallet, state: s.state, vaults: s.vaults, gifts: s.gifts } satisfies Seen, pack)); } catch { /* full, or private mode */ }
}
export function drop(): void { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }
/** Nothing at all is better than half of something, so anything that looks wrong is ignored. */
export function seen(address: string): Seen | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null', unpack) as Seen | null;
    const good = s && s.address === address && Number.isFinite(s.at) && (s.state === 'unavailable' ? s.wallet === null : typeof s.wallet === 'bigint') && Array.isArray(s.vaults) && Array.isArray(s.gifts)
      && s.vaults.every(v => Number.isInteger(v.id) && typeof v.name === 'string' && typeof v.saved === 'bigint' && typeof v.target === 'bigint' && v.target > 0n && Number.isFinite(v.openAt));
    return good ? s : null;
  } catch { return null; }
}

/** What we saw last, to look at. Nothing can be changed, because Stellar has to hear about every change. */
export class SeenStore implements Store {
  readonly sample = false;
  readonly address: string;
  readonly at: number;
  wallet: bigint | null;
  state: WalletState;
  vaults: Vault[];
  gifts: Gift[];
  constructor(s: Seen) { this.address = s.address; this.at = s.at; this.wallet = s.wallet; this.state = s.state; this.vaults = s.vaults; this.gifts = s.gifts; }
  private no(): Promise<never> { return Promise.reject(new Shown('You can look, but you can’t change anything until we reach Stellar again.')); }
  async refresh() { /* `load` looks for the connection */ }
  create() { return this.no(); }
  deposit() { return this.no(); }
  askEarly() { return this.no(); }
  cancelEarly() { return this.no(); }
  open() { return this.no(); }
  take() { return this.no(); }
  setAccepting() { return this.no(); }
  contribute() { return this.no(); }
  give() { return this.no(); }
  accept() { return this.no(); }
  takeBack() { return this.no(); }
  canHold() { return this.no(); }
  payee() { return this.no(); }
  pay() { return this.no(); }
  getTestMoney() { return this.no(); }
}
