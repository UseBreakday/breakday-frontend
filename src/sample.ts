import { DAY, nextDate, plus, today } from './dates';
import { units } from './money';
import type { Moment } from './stats';
import { takeable } from './rules';
import { Shown, type Gift, type NewVault, type Store, type Vault } from './types';

const past = (amounts: number[]) => amounts.map((a, i) => ({ amount: units(a), at: plus(today(), -3 - i * 7).getTime() + 18.4 * 3_600_000 }));
const ONLY_REAL = 'This is the sample. Press Join to do it for real.';
const PLAIN = { rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null } as const;
const make = (id: number, v: Pick<Vault, 'kind' | 'name' | 'openAt' | 'friend'> & Partial<Vault>, target: number, amounts: number[]): Vault => {
  const log = past(amounts), asked = v.asked ?? [];
  return { ...PLAIN, ...v, id, target: units(target), saved: units(amounts.reduce((a, b) => a + b, 0)), createdAt: log.at(-1)!.at, earlyAt: null, closed: false, log, asked };
};

/** Sample vaults, so anyone can try the app without a wallet. Nothing is saved or sent. */
export class SampleStore implements Store {
  readonly sample = true;
  readonly address = null;
  readonly state = 'ready' as const;
  wallet = units(312);
  vaults: Vault[] = [
    make(0, { kind: 'rent', name: 'Rent', openAt: nextDate(7, 31).getTime(), friend: 'Tobi' }, 900, [25, 40, 15, 60, 50, 100, 250]),
    make(1, { kind: 'laptop', name: 'New laptop', openAt: today().getTime(), friend: 'Kemi' }, 700, [50, 75, 75, 100, 150, 250]),
    make(2, { kind: 'school', name: 'School fees', openAt: nextDate(8, 6).getTime(), friend: 'Mum', rule: 'emergency', percent: 25 }, 600, [30, 30, 50, 100]),
    make(3, { kind: 'december', name: 'December', openAt: nextDate(11, 15).getTime(), friend: 'Ify' }, 400, [20, 40]),
  ];
  gifts: Gift[] = [{ id: 0, recipient: 'GDKEMI000000000000000000000000000000000000000000000000AMPL', name: 'Birthday', kind: 'other', amount: units(50), openAt: plus(today(), 40).getTime(), rule: 'wait', state: 'waiting', createdAt: plus(today(), -2).getTime() }];
  private get(id: number) {
    const v = this.vaults.find(x => x.id === id);
    if (!v) throw new Shown('We couldn’t find that vault.');
    return v;
  }
  private spend(amount: bigint) {
    if (amount > this.wallet) throw new Shown('There isn’t enough in your wallet for that.');
    this.wallet -= amount;
  }
  async refresh() {}
  async getTestMoney() {}
  async create(v: NewVault) {
    this.spend(v.first);
    const id = this.vaults.length;
    const { first, ...rest } = v;
    this.vaults.push({ ...PLAIN, ...rest, id, saved: first, createdAt: Date.now(), earlyAt: null, closed: false, log: [{ amount: first, at: Date.now() }], asked: [] });
    return id;
  }
  async deposit(id: number, amount: bigint) {
    const v = this.get(id);
    this.spend(amount);
    v.log!.unshift({ amount, at: Date.now() });
    v.saved += amount;
    return '';
  }
  async askEarly(id: number) { const v = this.get(id); v.earlyAt = Math.min(Date.now() + 2 * DAY, v.openAt); v.asked!.push({ type: 'early_asked', at: Date.now() }); }
  async cancelEarly(id: number) { const v = this.get(id); v.earlyAt = null; v.asked!.push({ type: 'early_cancelled', at: Date.now() }); }
  async open(id: number) { const v = this.get(id); v.closed = true; v.asked!.push({ type: 'opened', at: Date.now() }); this.wallet += v.saved; return v.saved; }
  async take(id: number, amount: bigint) {
    const v = this.get(id);
    if (amount > takeable(v)) throw new Shown('That’s more than you can take now.');
    if (v.rule === 'emergency') v.shareUsed = true;
    v.saved -= amount;
    this.wallet += amount;
    v.asked!.push({ type: 'taken', at: Date.now(), amount });
  }
  async setAccepting(id: number, on: boolean) { this.get(id).accepting = on; }
  /** These need two real wallets. The app says so before it gets here. */
  async contribute(): Promise<string> { throw new Shown(ONLY_REAL); }
  async give(): Promise<number> { throw new Shown(ONLY_REAL); }
  async accept(): Promise<number> { throw new Shown(ONLY_REAL); }
  async takeBack(): Promise<void> { throw new Shown(ONLY_REAL); }
  async canHold() { return false; }
  async payee(): Promise<never> { throw new Shown(ONLY_REAL); }
  async pay(): Promise<never> { throw new Shown(ONLY_REAL); }
  /** The same shape as real history, so every screen works in the sample too. */
  moments(): Moment[] {
    return this.vaults.flatMap(v => [
      { vaultId: v.id, type: 'created', amount: null, at: v.createdAt - 1, txHash: '' },
      ...v.log!.map(x => ({ vaultId: v.id, type: 'deposited', amount: x.amount, at: x.at, txHash: '' })),
      ...v.asked!.map(x => ({ vaultId: v.id, type: x.type, amount: x.amount ?? (x.type === 'opened' ? v.saved : null), at: x.at, txHash: '' })),
    ]).toSorted((a, b) => a.at - b.at);
  }
  /** Sample data only: jumps to the moment a vault can be opened. */
  skip(id: number) { const v = this.get(id); if (v.earlyAt) v.earlyAt = Date.now() - 1; else v.openAt = Date.now() - 1; }
}
