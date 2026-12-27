import {
  Account, Address, Asset, BASE_FEE, Contract, Memo as StellarMemo, StrKey, nativeToScVal, Operation, rpc, scValToNative,
  TransactionBuilder, type Transaction, type xdr,
} from '@stellar/stellar-sdk';
import { config } from './config';
import { UNIT } from './money';
import type { Memo, Payee } from './pay';
import { KIND_ORDER, SECOND, Shown, type Gift, type NewGift, type NewVault, type Rule, type Store, type Vault, type WalletState } from './types';

const PAGE = 20;
const TEST_USDC = 50n;
/** Any valid address works as the source of a read, because reads are never sent. */
const READER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

const SAYS: Record<number, string> = {
  1: 'We couldn’t find that vault.',
  2: 'That amount doesn’t work. Try one above zero.',
  3: 'Pick a date from tomorrow up to five years away.',
  4: 'Give it a shorter name.',
  5: 'It’s still shut. If the time has just passed, wait a few seconds and try again.',
  6: 'This vault can already be opened.',
  7: 'This vault has already been opened.',
  8: 'You’ve already asked to open this one early.',
  9: 'You haven’t asked to open this one early.',
  // USDC's own contract also answers with 10 when a balance is too low, which is by far the likelier cause.
  10: 'There isn’t enough USDC in your wallet for that.',
  12: 'This vault’s rule doesn’t allow that.',
  13: 'Your wallet isn’t set up for USDC yet.',
  14: 'You’ve already used this vault’s emergency share.',
  15: 'That’s more than you can take now.',
  16: 'This vault isn’t taking money from other people right now.',
  17: 'The smallest amount is $1.',
  18: 'We couldn’t find that gift.',
  19: 'This gift has already been accepted or taken back.',
  20: 'This gift is for another wallet.',
};

export function explain(raw: string): string {
  const code = /Error\(Contract, #(\d+)\)/.exec(raw)?.[1];
  if (/trustline|balance is not sufficient|resulting balance/i.test(raw)) return 'There isn’t enough USDC in your wallet for that.';
  if (code && SAYS[Number(code)]) return SAYS[Number(code)]!;
  return 'Stellar couldn’t do that just now. Nothing was taken. Please try again.';
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

export interface Signer { address: string; sign(xdr: string): Promise<string> }

const TAGS: Record<Rule, string> = { flexible: 'Flexible', wait: 'Wait', emergency: 'Emergency', strict: 'Strict' };
function toRule(raw: unknown): Pick<Vault, 'rule' | 'percent'> {
  const [tag, percent] = Array.isArray(raw) ? raw as unknown[] : [], rule = (Object.keys(TAGS) as Rule[]).find(r => TAGS[r] === tag);
  if (!rule) throw new Error('Unknown rule');
  return { rule, percent: Number(percent ?? 0) };
}
const u32 = (n: number) => nativeToScVal(n, { type: 'u32' }), i128 = (n: bigint) => nativeToScVal(n, { type: 'i128' }), who = (address: string) => new Address(address).toScVal();
/** Written the way the second contract reads it: fields in alphabetical order, and the rule as a list. */
function planOf(p: Pick<NewVault, 'kind' | 'name' | 'target' | 'openAt' | 'rule'> & { percent?: number }): xdr.ScVal {
  const rule = nativeToScVal([nativeToScVal(TAGS[p.rule], { type: 'symbol' }), ...(p.rule === 'emergency' ? [u32(p.percent ?? 25)] : [])]);
  return nativeToScVal({ kind: u32(KIND_ORDER.indexOf(p.kind)), name: nativeToScVal(p.name, { type: 'string' }), open_at: nativeToScVal(BigInt(Math.floor(p.openAt / 1000)), { type: 'u64' }), rule, target: i128(p.target) },
    { type: { kind: ['symbol', null], name: ['symbol', null], open_at: ['symbol', null], rule: ['symbol', null], target: ['symbol', null] } });
}
export function toGift(raw: Record<string, unknown>): Gift {
  const plan = raw.plan as Record<string, unknown>, state = String((raw.state as unknown[])[0]);
  return {
    id: Number(raw.id), recipient: String(raw.recipient), name: String(plan.name), kind: KIND_ORDER[Number(plan.kind)] ?? 'other', amount: BigInt(raw.amount as bigint),
    openAt: Number(plan.open_at) * 1000, rule: toRule(plan.rule).rule, createdAt: Number(raw.created_at) * 1000, state: state === 'Waiting' ? 'waiting' : state === 'Accepted' ? 'accepted' : 'taken-back',
  };
}

/** `second` says which contract it came from. The first one has only one rule. */
export function toVault(raw: Record<string, unknown>, second = false): Vault {
  const plan = (second ? raw.plan : raw) as Record<string, unknown>;
  const closed = Boolean(raw.closed);
  const early = raw.early_at === undefined || raw.early_at === null ? null : Number(raw.early_at) * 1000;
  return {
    id: Number(raw.id) + (second ? SECOND : 0),
    kind: KIND_ORDER[Number(plan.kind)] ?? 'other',
    name: String(plan.name),
    target: BigInt(plan.target as bigint),
    saved: BigInt((closed ? raw.total_saved : raw.balance) as bigint),
    createdAt: Number(raw.created_at) * 1000,
    openAt: Number(plan.open_at) * 1000,
    earlyAt: early,
    closed,
    ...(second ? toRule(plan.rule) : { rule: 'wait' as const, percent: 0 }),
    shareUsed: Boolean(raw.share_used),
    accepting: Boolean(raw.accepting),
    giver: raw.giver ? String(raw.giver) : null,
  };
}

export class ChainStore implements Store {
  readonly sample = false;
  readonly address: string;
  wallet = 0n;
  state: WalletState = 'ready';
  vaults: Vault[] = [];
  gifts: Gift[] = [];
  private readonly server = new rpc.Server(config.rpcUrl);
  private readonly me: xdr.ScVal;

  constructor(private readonly signer: Signer) {
    this.address = signer.address;
    this.me = new Address(signer.address).toScVal();
  }

  private builder(source: Account) {
    return new TransactionBuilder(source, { fee: (Number(BASE_FEE) * 10).toString(), networkPassphrase: config.passphrase });
  }

  private async read<T>(contract: string, method: string, ...args: xdr.ScVal[]): Promise<T> {
    const tx = this.builder(new Account(READER, '0')).addOperation(new Contract(contract).call(method, ...args)).setTimeout(60).build();
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
    if (!sim.result) throw new Error('The network sent an empty answer.');
    return scValToNative(sim.result.retval) as T;
  }

  /** Asks the wallet to approve, sends it, and waits until it is really done. */
  private async send(tx: Transaction): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
    const signed = TransactionBuilder.fromXDR(await this.signer.sign(tx.toXDR()), config.passphrase) as Transaction;
    if (!sameBytes(signed.hash(), tx.hash())) throw new Shown('Your wallet changed the request, so we stopped it. Nothing was sent.');
    const sent = await this.server.sendTransaction(signed);
    if (sent.status === 'ERROR') throw new Shown('Stellar refused that. Nothing was taken. Please try again.');
    if (sent.status === 'TRY_AGAIN_LATER') throw new Shown('Stellar is busy. Nothing was taken. Try again in a minute.');
    const result = await this.server.pollTransaction(sent.hash, { attempts: 45, sleepStrategy: () => 1500 });
    if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) return result;
    if (result.status === rpc.Api.GetTransactionStatus.FAILED) throw new Shown('It didn’t go through. Your money hasn’t moved.');
    throw new Shown('We’re not sure that went through yet. Wait two minutes and refresh before you try again.');
  }

  /** Stellar's id for the last thing that was confirmed. */
  private last = '';
  private async call<T>(id: string, method: string, ...args: xdr.ScVal[]): Promise<T> {
    const source = await this.server.getAccount(this.address);
    const tx = this.builder(source).addOperation(new Contract(id).call(method, this.me, ...args)).setTimeout(120).build();
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Shown(explain(sim.error));
    if (rpc.Api.isSimulationRestore(sim)) await this.restore(source, sim);
    const ready = rpc.Api.isSimulationRestore(sim) ? await this.server.prepareTransaction(
      this.builder(await this.server.getAccount(this.address)).addOperation(new Contract(id).call(method, this.me, ...args)).setTimeout(120).build(),
    ) : rpc.assembleTransaction(tx, sim).build();
    const done = await this.send(ready);
    this.last = done.txHash;
    return (done.returnValue ? scValToNative(done.returnValue) : undefined) as T;
  }

  /** A vault nobody touched for months is archived by Stellar. This brings it back. */
  private async restore(source: Account, sim: rpc.Api.SimulateTransactionRestoreResponse) {
    const fresh = await this.server.getAccount(source.accountId());
    const tx = new TransactionBuilder(fresh, { fee: (Number(BASE_FEE) + Number(sim.restorePreamble.minResourceFee)).toString(), networkPassphrase: config.passphrase })
      .setSorobanData(sim.restorePreamble.transactionData.build()).addOperation(Operation.restoreFootprint({})).setTimeout(120).build();
    await this.send(tx);
  }

  async refresh() {
    const [first, second, gifts] = await Promise.all([this.pages(config.contractId, 'count', 'list'), this.pages(config.vaultsId, 'count', 'list'), this.pages(config.vaultsId, 'count_gifts', 'list_gifts'), this.readWallet()]);
    this.vaults = [...first.map(v => toVault(v)), ...second.map(v => toVault(v, true))];
    this.gifts = gifts.map(toGift).toReversed();
  }

  private async pages(contract: string, count: string, list: string) {
    const total = Number(await this.read<number>(contract, count, this.me));
    const pages = await Promise.all(Array.from({ length: Math.ceil(total / PAGE) }, (_, i) =>
      this.read<Record<string, unknown>[]>(contract, list, this.me, u32(i * PAGE), u32(PAGE))));
    return pages.flat();
  }

  private async readWallet() {
    const res = await fetch(`${config.horizonUrl}/accounts/${this.address}`);
    if (res.status === 404) { this.wallet = 0n; this.state = 'needs-account'; return; }
    if (!res.ok) throw new Error('Could not read the wallet.');
    const { balances } = (await res.json()) as { balances: { asset_code?: string; asset_issuer?: string; balance: string }[] };
    const line = balances.find(b => b.asset_code === 'USDC' && b.asset_issuer === config.usdcIssuer);
    if (!line) { this.wallet = 0n; this.state = 'needs-usdc'; return; }
    const [whole = '0', part = ''] = line.balance.split('.');
    this.wallet = BigInt(whole) * UNIT + BigInt(part.padEnd(7, '0'));
    this.state = 'ready';
  }

  /** Which contract a vault is in, and its number there. */
  private at(id: number): [string, xdr.ScVal] { return id >= SECOND ? [config.vaultsId, u32(id - SECOND)] : [config.contractId, u32(id)]; }
  private async change<T>(id: number, method: string, ...args: xdr.ScVal[]): Promise<T> {
    const [contract, n] = this.at(id), value = await this.call<T>(contract, method, n, ...args);
    await this.refresh();
    return value;
  }
  async create(v: NewVault) {
    const id = await this.call<number>(config.vaultsId, 'create', planOf(v), i128(v.first));
    await this.refresh();
    return Number(id) + SECOND;
  }
  async deposit(id: number, amount: bigint) { await this.change(id, 'deposit', i128(amount)); return this.last; }
  async askEarly(id: number) { await this.change(id, 'ask_early'); }
  async cancelEarly(id: number) { await this.change(id, 'cancel_early'); }
  async open(id: number) { return BigInt(await this.change<bigint>(id, 'open')); }
  async take(id: number, amount: bigint) { await this.change(id, 'take', i128(amount)); }
  async setAccepting(id: number, on: boolean) { await this.change(id, 'set_accepting', nativeToScVal(on)); }
  async contribute(owner: string, id: number, amount: bigint) {
    await this.call(config.vaultsId, 'contribute', who(owner), u32(id - SECOND), i128(amount));
    const tx = this.last;
    await this.refresh();
    return tx;
  }
  async give(g: NewGift) {
    const id = await this.call<number>(config.vaultsId, 'give', who(g.recipient), planOf({ ...g, target: g.amount }), i128(g.amount));
    await this.refresh();
    return Number(id);
  }
  async accept(giver: string, gift: number) {
    const id = await this.call<number>(config.vaultsId, 'accept', who(giver), u32(gift));
    await this.refresh();
    return Number(id) + SECOND;
  }
  async takeBack(gift: number) { await this.call(config.vaultsId, 'take_back', u32(gift)); await this.refresh(); }
  async canHold(address: string) {
    const res = await fetch(`${config.horizonUrl}/accounts/${address}`);
    if (res.status === 404 || res.status === 400) return false;
    if (!res.ok) throw new Error('Could not read that wallet.');
    return ((await res.json()) as { balances: { asset_code?: string; asset_issuer?: string }[] }).balances.some(b => b.asset_code === 'USDC' && b.asset_issuer === config.usdcIssuer);
  }

  async payee(address: string): Promise<Payee> {
    if (!StrKey.isValidEd25519PublicKey(address)) throw new Shown('That address has a mistake in it. Copy it again.');
    if (address === config.usdcIssuer) throw new Shown('That address belongs to the company that makes USDC. Money sent there is gone for good.');
    const res = await fetch(`${config.horizonUrl}/accounts/${address}`);
    if (res.status === 404) return { usdc: false, needsMemo: false };
    if (!res.ok) throw new Shown('We couldn’t check that wallet just now. Nothing was sent. Please try again.');
    const { balances, data } = (await res.json()) as { balances: { asset_code?: string; asset_issuer?: string; is_authorized?: boolean }[]; data?: Record<string, string> };
    // Exchanges share one address between many people, and mark it so nobody forgets the memo (SEP-29).
    return { usdc: balances.some(b => b.asset_code === 'USDC' && b.asset_issuer === config.usdcIssuer && b.is_authorized !== false), needsMemo: data?.['config.memo_required'] === 'MQ==' };
  }
  async pay(to: string, amount: bigint, memo?: Memo) {
    const whole = amount / UNIT, part = String(amount % UNIT).padStart(7, '0');
    const b = this.builder(await this.server.getAccount(this.address)).addOperation(Operation.payment({ destination: to, asset: new Asset('USDC', config.usdcIssuer), amount: `${whole}.${part}` })).setTimeout(120);
    if (memo) b.addMemo(memo.type === 'id' ? StellarMemo.id(memo.value) : StellarMemo.text(memo.value));
    const done = await this.send(b.build());
    await this.refresh();
    return done.txHash;
  }

  /** Testnet only: free test XLM, then a swap of some of it for test USDC. */
  async getTestMoney() {
    if (this.state === 'needs-account') {
      const res = await fetch(`${config.friendbotUrl}/?addr=${encodeURIComponent(this.address)}`);
      if (!res.ok) throw new Shown('The free test money service is busy. Try again in a minute.');
    }
    const usdc = new Asset('USDC', config.usdcIssuer);
    const url = `${config.horizonUrl}/paths/strict-receive?source_assets=native&destination_asset_type=credit_alphanum4&destination_asset_code=USDC&destination_asset_issuer=${config.usdcIssuer}&destination_amount=${TEST_USDC}`;
    const res = await fetch(url);
    const quote = res.ok ? ((await res.json()) as { _embedded: { records: { source_amount: string; path: unknown[] }[] } })._embedded.records.find(r => !r.path.length) : undefined;
    if (!quote || Number(quote.source_amount) > 2000) throw new Shown('Test USDC isn’t available to swap right now. You can get some free at faucet.circle.com.');
    const source = await this.server.getAccount(this.address);
    const tx = this.builder(source)
      .addOperation(Operation.changeTrust({ asset: usdc }))
      .addOperation(Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: (Number(quote.source_amount) * 1.05).toFixed(7), destination: this.address, destAsset: usdc, destAmount: TEST_USDC.toString() }))
      .setTimeout(120).build();
    await this.send(tx);
    await this.refresh();
  }
}
