import { DAY, nextDate, plus, today } from './dates';
import { units } from './money';
import type { Moment } from './stats';
import { Shown, type NewVault, type Store, type Vault } from './types';

const past = (amounts: number[]) => amounts.map((a, i) => ({ amount: units(a), at: plus(today(), -3 - i * 7).getTime() + 18.4 * 3_600_000 }));
const sum = (v: Vault) => v.log!.reduce((a, x) => a + x.amount, 0n);
const make = (id: number, v: Pick<Vault, 'kind' | 'name' | 'openAt' | 'friend'>, target: number, amounts: number[]): Vault => {
  const log = past(amounts);
  return { ...v, id, target: units(target), saved: units(amounts.reduce((a, b) => a + b, 0)), createdAt: log.at(-1)!.at, earlyAt: null, closed: false, log, asked: [] };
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
    make(2, { kind: 'school', name: 'School fees', openAt: nextDate(8, 6).getTime(), friend: 'Mum' }, 600, [30, 30, 50, 100]),
    make(3, { kind: 'december', name: 'December', openAt: nextDate(11, 15).getTime(), friend: 'Ify' }, 400, [20, 40]),
  ];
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
    this.vaults.push({ ...rest, id, saved: first, createdAt: Date.now(), earlyAt: null, closed: false, log: [{ amount: first, at: Date.now() }], asked: [] });
    return id;
  }
  async deposit(id: number, amount: bigint) {
    const v = this.get(id);
    this.spend(amount);
    v.log!.unshift({ amount, at: Date.now() });
    v.saved = sum(v);
    return '';
  }
  async askEarly(id: number) { const v = this.get(id); v.earlyAt = Math.min(Date.now() + 2 * DAY, v.openAt); v.asked!.push({ type: 'early_asked', at: Date.now() }); }
  async cancelEarly(id: number) { const v = this.get(id); v.earlyAt = null; v.asked!.push({ type: 'early_cancelled', at: Date.now() }); }
  async open(id: number) { const v = this.get(id); v.closed = true; v.asked!.push({ type: 'opened', at: Date.now() }); this.wallet += v.saved; return v.saved; }
  /** The same shape as real history, so every screen works in the sample too. */
  moments(): Moment[] {
    return this.vaults.flatMap(v => [
      { vaultId: v.id, type: 'created', amount: null, at: v.createdAt - 1, txHash: '' },
      ...v.log!.map(x => ({ vaultId: v.id, type: 'deposited', amount: x.amount, at: x.at, txHash: '' })),
      ...v.asked!.map(x => ({ vaultId: v.id, type: x.type, amount: x.type === 'opened' ? v.saved : null, at: x.at, txHash: '' })),
    ]).toSorted((a, b) => a.at - b.at);
  }
  /** Sample data only: jumps to the moment a vault can be opened. */
  skip(id: number) { const v = this.get(id); if (v.earlyAt) v.earlyAt = Date.now() - 1; else v.openAt = Date.now() - 1; }
}
