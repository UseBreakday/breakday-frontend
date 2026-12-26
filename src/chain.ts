import {
  Account, Address, Asset, BASE_FEE, Contract, nativeToScVal, Operation, rpc, scValToNative,
  TransactionBuilder, type Transaction, type xdr,
} from '@stellar/stellar-sdk';
import { config } from './config';
import { UNIT } from './money';
import { KIND_ORDER, Shown, type NewVault, type Store, type Vault, type WalletState } from './types';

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
  13: 'Your wallet isn’t set up for USDC yet.',
};

export function explain(raw: string): string {
  const code = /Error\(Contract, #(\d+)\)/.exec(raw)?.[1];
  if (/trustline|balance is not sufficient|resulting balance/i.test(raw)) return 'There isn’t enough USDC in your wallet for that.';
  if (code && SAYS[Number(code)]) return SAYS[Number(code)]!;
  return 'Stellar couldn’t do that just now. Nothing was taken. Please try again.';
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

export interface Signer { address: string; sign(xdr: string): Promise<string> }

export function toVault(raw: Record<string, unknown>): Vault {
  const closed = Boolean(raw.closed);
  const early = raw.early_at === undefined || raw.early_at === null ? null : Number(raw.early_at) * 1000;
  return {
    id: Number(raw.id),
    kind: KIND_ORDER[Number(raw.kind)] ?? 'other',
    name: String(raw.name),
    target: BigInt(raw.target as bigint),
    saved: BigInt((closed ? raw.total_saved : raw.balance) as bigint),
    createdAt: Number(raw.created_at) * 1000,
    openAt: Number(raw.open_at) * 1000,
    earlyAt: early,
    closed,
  };
}

export class ChainStore implements Store {
  readonly sample = false;
  readonly address: string;
  wallet = 0n;
  state: WalletState = 'ready';
  vaults: Vault[] = [];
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
    throw new Shown('We’re not sure that went through yet. Wait a minute and refresh before you try again.');
  }

  /** Stellar's id for the last thing that was confirmed. */
  private last = '';
  private async call<T>(method: string, ...args: xdr.ScVal[]): Promise<T> {
    const source = await this.server.getAccount(this.address);
    const tx = this.builder(source).addOperation(new Contract(config.contractId).call(method, this.me, ...args)).setTimeout(60).build();
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Shown(explain(sim.error));
    if (rpc.Api.isSimulationRestore(sim)) await this.restore(source, sim);
    const ready = rpc.Api.isSimulationRestore(sim) ? await this.server.prepareTransaction(
      this.builder(await this.server.getAccount(this.address)).addOperation(new Contract(config.contractId).call(method, this.me, ...args)).setTimeout(60).build(),
    ) : rpc.assembleTransaction(tx, sim).build();
    const done = await this.send(ready);
    this.last = done.txHash;
    return (done.returnValue ? scValToNative(done.returnValue) : undefined) as T;
  }

  /** A vault nobody touched for months is archived by Stellar. This brings it back. */
  private async restore(source: Account, sim: rpc.Api.SimulateTransactionRestoreResponse) {
    const fresh = await this.server.getAccount(source.accountId());
    const tx = new TransactionBuilder(fresh, { fee: (Number(BASE_FEE) + Number(sim.restorePreamble.minResourceFee)).toString(), networkPassphrase: config.passphrase })
      .setSorobanData(sim.restorePreamble.transactionData.build()).addOperation(Operation.restoreFootprint({})).setTimeout(60).build();
    await this.send(tx);
  }

  async refresh() {
    const [vaults] = await Promise.all([this.readVaults(), this.readWallet()]);
    this.vaults = vaults;
  }

  private async readVaults() {
    const total = Number(await this.read<number>(config.contractId, 'count', this.me));
    const pages = await Promise.all(Array.from({ length: Math.ceil(total / PAGE) }, (_, i) =>
      this.read<Record<string, unknown>[]>(config.contractId, 'list', this.me, nativeToScVal(i * PAGE, { type: 'u32' }), nativeToScVal(PAGE, { type: 'u32' }))));
    return pages.flat().map(toVault);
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

  async create(v: NewVault) {
    const id = await this.call<number>('create', nativeToScVal(v.name, { type: 'string' }), nativeToScVal(KIND_ORDER.indexOf(v.kind), { type: 'u32' }),
      nativeToScVal(v.target, { type: 'i128' }), nativeToScVal(BigInt(Math.floor(v.openAt / 1000)), { type: 'u64' }), nativeToScVal(v.first, { type: 'i128' }));
    await this.refresh();
    return Number(id);
  }
  async deposit(id: number, amount: bigint) {
    await this.call('deposit', nativeToScVal(id, { type: 'u32' }), nativeToScVal(amount, { type: 'i128' }));
    const tx = this.last;
    await this.refresh();
    return tx;
  }
  async askEarly(id: number) { await this.call('ask_early', nativeToScVal(id, { type: 'u32' })); await this.refresh(); }
  async cancelEarly(id: number) { await this.call('cancel_early', nativeToScVal(id, { type: 'u32' })); await this.refresh(); }
  async open(id: number) {
    const amount = await this.call<bigint>('open', nativeToScVal(id, { type: 'u32' }));
    await this.refresh();
    return BigInt(amount);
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
