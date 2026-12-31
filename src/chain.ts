import {
  Account, Address, Asset, BASE_FEE, Contract, Memo as StellarMemo, StrKey, nativeToScVal, Operation, rpc, scValToNative,
  Keypair, TransactionBuilder, type Transaction, xdr,
} from '@stellar/stellar-sdk';
import { config } from './config';
import { UNIT } from './money';
import type { Memo, Payee } from './pay';
import { KIND_ORDER, SECOND, Shown, type AutoSave, type Gift, type NewGift, type NewVault, type Rule, type Store, type Vault, type WalletState } from './types';

const PAGE = 20;
const TEST_USDC = 50n;
/** How long a token approval lasts: just under the network's longest, about six months. */
const APPROVAL_LEDGERS = 3_110_000;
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
  wallet: bigint | null = null;
  state: WalletState = 'unavailable';
  vaults: Vault[] = [];
  gifts: Gift[] = [];
  private readonly me: xdr.ScVal;

  constructor(private readonly signer: Signer, private readonly server: Pick<rpc.Server, 'getLedgerEntries' | 'getAccount' | 'simulateTransaction' | 'prepareTransaction' | 'sendTransaction' | 'getTransaction'> = new rpc.Server(config.rpcUrl), private readonly pause = (ms: number): Promise<void> => new Promise(r => { setTimeout(r, ms); })) {
    this.address = signer.address;
    this.me = new Address(signer.address).toScVal();
  }

  private builder(source: Account) {
    return new TransactionBuilder(source, { fee: (Number(BASE_FEE) * 10).toString(), networkPassphrase: config.passphrase });
  }

  private async read<T>(contract: string, method: string, ...args: xdr.ScVal[]): Promise<T> {
    const tx = this.builder(new Account(READER, '0')).addOperation(new Contract(contract).call(method, ...args)).setTimeout(60).build();
    const sim = await this.again(() => this.server.simulateTransaction(tx));
    if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
    if (!sim.result) throw new Error('The network sent an empty answer.');
    return scValToNative(sim.result.retval) as T;
  }

  /** Asks the wallet to approve, sends it, and waits until it is really done. */
  private async send(tx: Transaction): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
    const signed = TransactionBuilder.fromXDR(await this.signer.sign(tx.toXDR()), config.passphrase) as Transaction;
    if (!sameBytes(signed.hash(), tx.hash())) throw new Shown('Your wallet changed the request, so we stopped it. Nothing was sent.');
    // Sending the same signed request again is safe: Stellar takes it once at most.
    let unsure = false;
    for (let i = 0; ; i++) {
      try {
        const sent = await this.server.sendTransaction(signed);
        // After an answer that got lost, a refusal can simply mean that it is already done.
        if (sent.status === 'ERROR' && !unsure) throw new Shown('Stellar refused that. Nothing was taken. Please try again.');
        if (sent.status !== 'TRY_AGAIN_LATER') break;
        if (i > 3) { if (unsure) break; throw new Shown('Stellar is busy. Nothing was taken. Try again in a minute.'); }
      } catch (error) {
        if (error instanceof Shown) throw error;
        unsure = true;
        if (i > 3) break;
      }
      await this.pause(1000 * (i + 1));
    }
    return this.outcome([...signed.hash()].map(b => b.toString(16).padStart(2, '0')).join(''), Number(signed.timeBounds?.maxTime ?? 0));
  }

  /** Asks until Stellar says what happened. A lost connection on the way is never taken for an answer. */
  private async outcome(hash: string, until: number): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
    for (let i = 0; i < 110; i++) {
      const r = await this.server.getTransaction(hash).catch(() => null);
      if (r?.status === rpc.Api.GetTransactionStatus.SUCCESS) return r;
      if (r?.status === rpc.Api.GetTransactionStatus.FAILED) throw new Shown('It didn’t go through. Your money hasn’t moved.');
      // Every request has a last moment. Once Stellar is past it, this one can never happen.
      if (r && until && Number(r.latestLedgerCloseTime) > until) throw new Shown('It didn’t go through in time. Your money hasn’t moved. Please try again.');
      await this.pause(1500);
    }
    throw new Shown('We lost the connection, so we’re not sure that went through. Look at your vaults in a few minutes before you try again.');
  }

  /** For questions, which can be asked again as often as needed. */
  private async again<T>(ask: () => Promise<T>): Promise<T> {
    for (let i = 0; ; i++) try { return await ask(); } catch (error) { if (i > 2 || error instanceof Shown) throw error; await this.pause(700 * (i + 1)); }
  }
  /** After something is done, looking at the new state must never make it seem undone. */
  private async catchUp(): Promise<void> { await this.refresh().catch(async () => { await this.pause(3000); await this.refresh().catch(error => { console.warn('Stellar has it, but we couldn’t look again yet.', error); }); }); }

  /** Stellar's id for the last thing that was confirmed. */
  private last = '';
  private async call<T>(id: string, method: string, ...args: xdr.ScVal[]): Promise<T> {
    const source = await this.again(() => this.server.getAccount(this.address));
    const tx = this.builder(source).addOperation(new Contract(id).call(method, this.me, ...args)).setTimeout(120).build();
    const sim = await this.again(() => this.server.simulateTransaction(tx));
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
    const [first, second, gifts] = await Promise.all([
      this.pages(config.contractId, 'count', 'list'),
      this.pages(config.vaultsId, 'count', 'list'),
      this.pages(config.vaultsId, 'count_gifts', 'list_gifts'),
      this.refreshBalance(),
    ]);
    this.vaults = [...first.map(v => toVault(v)), ...second.map(v => toVault(v, true))];
    this.gifts = gifts.map(toGift).toReversed();
  }

  private async pages(contract: string, count: string, list: string) {
    const total = Number(await this.read<number>(contract, count, this.me));
    const pages = await Promise.all(Array.from({ length: Math.ceil(total / PAGE) }, (_, i) =>
      this.read<Record<string, unknown>[]>(contract, list, this.me, u32(i * PAGE), u32(PAGE))));
    return pages.flat();
  }

  // A single ledger snapshot avoids mixing a trustline and memo policy from
  // different ledgers. Only an omitted key in a successful read means absence.
  private async accountSnapshot(address: string, checkMemo = false) {
    const accountId = Keypair.fromPublicKey(address).xdrAccountId();
    const asset = new Asset('USDC', config.usdcIssuer).toTrustLineXdrObject();
    const dataName = 'config.memo_required';
    const keys: xdr.LedgerKey[] = [
      xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })),
      xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({ accountId, asset })),
    ];
    if (checkMemo) keys.push(xdr.LedgerKey.data(new xdr.LedgerKeyData({ accountId, dataName })));
    const read = this.server.getLedgerEntries(...keys);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error('Ledger read timed out')), 10000);
    });
    const { entries, latestLedger } = await Promise.race([read, timeout])
      .finally(() => clearTimeout(timer));
    if (!Number.isSafeInteger(latestLedger) || latestLedger <= 0 || !Array.isArray(entries)) throw Error('Invalid ledger response');
    let exists = false, line: xdr.TrustLineEntry | undefined, needsMemo = false;
    for (const { key, val } of entries) {
      const index = keys.findIndex(k => k.equals(key));
      if (index < 0 || key.type !== val.type) throw Error('Unexpected ledger entry');
      keys.splice(index, 1);
      if (val.type === 'account' && val.value.accountId.equals(accountId)) exists = true;
      else if (val.type === 'trustline' && val.value.accountId.equals(accountId) && val.value.asset.equals(asset)
        && typeof val.value.balance === 'bigint' && Number.isInteger(val.value.flags)) line = val.value;
      else if (val.type === 'data' && val.value.accountId.equals(accountId) && val.value.dataName.toString() === dataName) {
        const bytes = val.value.dataValue.toXdrObject();
        needsMemo = bytes.length === 1 && bytes[0] === 49; // SEP-29 ASCII "1"
      } else throw Error('Mismatched ledger value');
    }
    if (!exists && (line || needsMemo)) throw Error('Incomplete account response');
    return { exists, line, needsMemo };
  }

  private balanceVersion = 0;
  async refreshBalance() {
    const version = ++this.balanceVersion;
    try {
      const { exists, line } = await this.accountSnapshot(this.address);
      if (version !== this.balanceVersion) return;
      this.wallet = line?.balance ?? 0n;
      this.state = !exists ? 'needs-account' : !line ? 'needs-usdc' : 'ready';
    } catch {
      if (version !== this.balanceVersion) return;
      this.wallet = null;
      this.state = 'unavailable';
    }
  }

  /** Which contract a vault is in, and its number there. */
  private at(id: number): [string, xdr.ScVal] { return id >= SECOND ? [config.vaultsId, u32(id - SECOND)] : [config.contractId, u32(id)]; }
  private async change<T>(id: number, method: string, ...args: xdr.ScVal[]): Promise<T> {
    const [contract, n] = this.at(id), value = await this.call<T>(contract, method, n, ...args);
    await this.catchUp();
    return value;
  }
  async create(v: NewVault) {
    const id = await this.call<number>(config.vaultsId, 'create', planOf(v), i128(v.first));
    await this.catchUp();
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
    await this.catchUp();
    return tx;
  }
  async autoSave(id: number): Promise<AutoSave | null> {
    const a = await this.read<Record<string, unknown> | null | undefined>(config.autoId, 'get', this.me, u32(id - SECOND));
    return a ? { amount: BigInt(a.amount as bigint), every: Number(a.every), next: Number(a.next) * 1000, left: Number(a.left) } : null;
  }
  /** Always as far ahead as allowed, so that setting one vault up never cuts short the approval another relies on. */
  private async approveUntil() {
    const { latestLedger } = await this.again(() => this.server.getLedgerEntries(xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(this.address).xdrAccountId() }))));
    return u32(latestLedger + APPROVAL_LEDGERS);
  }
  async startAuto(id: number, amount: bigint, every: number, times: number) {
    // The saving arrives as a contribution, so the vault has to take money from outside first.
    if (!this.vaults.find(v => v.id === id)?.accepting) await this.setAccepting(id, true);
    await this.call(config.autoId, 'start', u32(id - SECOND), i128(amount), nativeToScVal(BigInt(every), { type: 'u64' }), u32(times), await this.approveUntil());
    await this.catchUp();
  }
  async stopAuto(id: number) {
    await this.call(config.autoId, 'stop', u32(id - SECOND), await this.approveUntil());
    await this.catchUp();
  }
  async give(g: NewGift) {
    const id = await this.call<number>(config.vaultsId, 'give', who(g.recipient), planOf({ ...g, target: g.amount }), i128(g.amount));
    await this.catchUp();
    return Number(id);
  }
  async accept(giver: string, gift: number) {
    const id = await this.call<number>(config.vaultsId, 'accept', who(giver), u32(gift));
    await this.catchUp();
    return Number(id) + SECOND;
  }
  async takeBack(gift: number) { await this.call(config.vaultsId, 'take_back', u32(gift)); await this.catchUp(); }
  async canHold(address: string) {
    if (!StrKey.isValidEd25519PublicKey(address) || address === config.usdcIssuer) return false;
    return (await this.payee(address)).usdc;
  }

  async payee(address: string): Promise<Payee> {
    if (!StrKey.isValidEd25519PublicKey(address)) throw new Shown('That address has a mistake in it. Copy it again.');
    if (address === config.usdcIssuer) throw new Shown('That address belongs to the company that makes USDC. Money sent there is gone for good.');
    try {
      const { line, needsMemo } = await this.accountSnapshot(address, true);
      return { usdc: !!line && (line.flags & 1) !== 0, needsMemo };
    } catch {
      throw new Shown('We couldn’t check that wallet just now. Nothing was sent. Please try again.');
    }
  }
  async pay(to: string, amount: bigint, memo?: Memo) {
    // Recheck at the signing boundary, including callers outside the send form.
    const recipient = await this.payee(to);
    if (!recipient.usdc) throw new Shown('This wallet cannot receive USDC. Nothing was sent.');
    if (recipient.needsMemo && !memo?.value.trim()) throw new Shown('This wallet requires a memo. Nothing was sent.');
    const whole = amount / UNIT, part = String(amount % UNIT).padStart(7, '0');
    const b = this.builder(await this.again(() => this.server.getAccount(this.address))).addOperation(Operation.payment({ destination: to, asset: new Asset('USDC', config.usdcIssuer), amount: `${whole}.${part}` })).setTimeout(120);
    if (memo) b.addMemo(memo.type === 'id' ? StellarMemo.id(memo.value) : StellarMemo.text(memo.value));
    const done = await this.send(b.build());
    await this.catchUp();
    return done.txHash;
  }

  /** Testnet only: free test XLM, then a swap of some of it for test USDC. */
  async getTestMoney() {
    // The wallet may have been funded elsewhere since the last refresh.
    if (this.state === 'needs-account' || this.state === 'unavailable') await this.refreshBalance();
    if (this.state === 'unavailable') throw new Shown('Wallet balance unavailable. Try again shortly.');
    if (this.state === 'needs-account') {
      const res = await fetch(`${config.friendbotUrl}/?addr=${encodeURIComponent(this.address)}`);
      if (!res.ok) throw new Shown('The free test money service is busy. Try again in a minute.');
    }
    const usdc = new Asset('USDC', config.usdcIssuer);
    const url = `${config.horizonUrl}/paths/strict-receive?source_assets=native&destination_asset_type=credit_alphanum4&destination_asset_code=USDC&destination_asset_issuer=${config.usdcIssuer}&destination_amount=${TEST_USDC}`;
    let cost: bigint | undefined;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw Error();
      const data = await res.json();
      const quote = data._embedded.records.find((r: { path: unknown[] }) => Array.isArray(r.path) && !r.path.length);
      if (quote) {
        if (typeof quote.source_amount !== 'string' || !/^\d{1,13}(?:\.\d{1,7})?$/.test(quote.source_amount)) throw Error();
        const [whole, fraction = ''] = quote.source_amount.split('.');
        cost = BigInt(whole) * UNIT + BigInt(fraction.padEnd(7, '0'));
      }
    } catch {
      throw new Shown('Test USDC quotes are temporarily unavailable. Try again later. Your vaults are still available.');
    }
    if (!cost || cost > 2000n * UNIT) throw new Shown('Test USDC isn’t available to swap right now. You can get some free at faucet.circle.com.');
    // Allow 5% slippage, rounding up to a whole stroop.
    const max = (cost * 105n + 99n) / 100n;
    const source = await this.server.getAccount(this.address);
    const tx = this.builder(source)
      .addOperation(Operation.changeTrust({ asset: usdc }))
      .addOperation(Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: `${max / UNIT}.${String(max % UNIT).padStart(7, '0')}`, destination: this.address, destAsset: usdc, destAmount: TEST_USDC.toString() }))
      .setTimeout(120).build();
    await this.send(tx);
    await this.catchUp();
  }
}
