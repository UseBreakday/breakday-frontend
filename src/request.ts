import { Address, FeeBumpTransaction, scValToNative, StrKey, TransactionBuilder, type Transaction, type xdr } from '@stellar/stellar-sdk';
import { config } from './config';
import { full } from './dates';
import { usd } from './money';
import { spaced } from './pay';
import { harmless } from './signin';
import { SECOND, Shown } from './types';

/**
 * With a passkey there is no wallet app to show people what they are approving, so Breakday has to.
 * The words come from the request itself, never from the page that made it, and anything that isn't
 * on this short list is refused. A broken page or a bad server can't dress one thing up as another.
 */
export interface Request { title: string; button: string; facts: [string, string][]; note: string }

const STRANGE = 'That request wasn’t one of ours, so we stopped it. Nothing was signed.';
const MOST_FEE = 100_000_000n; // 10 XLM. Stellar takes far less, and gives back what it doesn't use.
const sooner = ([tag, percent]: [string, number?]): string => ({ Flexible: 'Take it any time', Wait: 'Ask, then wait two days', Emergency: `${percent}% once, or wait two days`, Strict: 'Not possible' })[tag] ?? strange();
type Contract = Extract<xdr.HostFunction, { type: 'hostFunctionTypeInvokeContract' }>['invokeContract'];
const same = (a: { toXDR(): Uint8Array }, b: { toXDR(): Uint8Array }) => { const x = a.toXDR(), y = b.toXDR(); return x.length === y.length && x.every((n, i) => n === y[i]); };
const strange = (): never => { throw new Shown(STRANGE); };
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
/** Money that leaves with this request: `amount` from the person to the contract, and nothing else. */
interface Meaning extends Omit<Request, 'note'> { note?: string; pays?: bigint }

function meaning(method: string, args: unknown[], second: boolean, nameOf: (id: number) => string | undefined): Meaning {
  const id = (n: unknown) => Number(n) + (second ? SECOND : 0), vault = (n: unknown): [string, string] => ['Vault', nameOf(id(n)) ?? `Number ${Number(n) + 1}`], big = (n: unknown) => (typeof n === 'bigint' && n > 0n ? n : strange());
  const plan = (raw: unknown): [string, string][] => { const p = raw as { name: unknown; open_at: bigint; rule: [string, number?] }; return [['For', String(p.name)], ['Opens', full(Number(p.open_at) * 1000)], ['Need it sooner?', sooner(p.rule)]]; };
  const shape = `${method}/${args.length}`;
  if (shape === 'deposit/2') return { title: 'Add money', button: 'Add it', facts: [vault(args[0]), ['Goes in now', usd(big(args[1]))]], pays: big(args[1]) };
  if (shape === 'ask_early/1') return { title: 'Ask to open it early', button: 'Ask', facts: [vault(args[0])] };
  if (shape === 'cancel_early/1') return { title: 'Keep it shut', button: 'Keep it shut', facts: [vault(args[0])] };
  if (shape === 'open/1') return { title: 'Open it', button: 'Open it', facts: [vault(args[0]), ['The money goes to', 'You']] };
  if (!second) return strange();
  if (shape === 'create/2') return { title: 'Lock it', button: 'Lock it', facts: [...plan(args[0]), ['Goes in now', usd(big(args[1]))]], pays: big(args[1]) };
  if (shape === 'take/2') return { title: 'Take money out', button: 'Take it out', facts: [vault(args[0]), ['Comes to you', usd(big(args[1]))]] };
  if (shape === 'set_accepting/2') return { title: args[1] ? 'Let others add money' : 'Stop others adding money', button: args[1] ? 'Turn it on' : 'Turn it off', facts: [vault(args[0])] };
  if (shape === 'contribute/3') return { title: 'Add to someone’s vault', button: 'Add it', facts: [['Belongs to', short(String(args[0]))], ['They get', usd(big(args[2]))]], note: 'You can’t take this back.', pays: big(args[2]) };
  if (shape === 'give/3') return { title: 'Lock a gift', button: 'Lock the gift', facts: [['For', short(String(args[0]))], ...plan(args[1]).slice(1), ['They get', usd(big(args[2]))]], note: 'You can take it back until they accept it.', pays: big(args[2]) };
  if (shape === 'accept/2') return { title: 'Accept a gift', button: 'Accept it', facts: [['From', short(String(args[0]))]] };
  if (shape === 'take_back/1') return { title: 'Take a gift back', button: 'Take it back', facts: [['The money goes to', 'You']] };
  return strange();
}

const target = (c: Contract) => Address.fromScAddress(c.contractAddress).toString(), called = (c: Contract) => new TextDecoder().decode(c.functionName.bytes);

/** Stellar is told everything a contract may do in someone's name. This checks there is nothing in it but the payment they were shown. */
function onlyPays(auth: readonly xdr.SorobanAuthorizationEntry[], call: Contract, me: string, pays?: bigint): boolean {
  return auth.length <= 1 && auth.every(a => {
    const root = a.rootInvocation;
    if (a.credentials.type !== 'sorobanCredentialsSourceAccount' || root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn' || !same(root.function.contractFn, call) || root.subInvocations.length > (pays ? 1 : 0)) return false;
    return root.subInvocations.every(s => {
      if (s.function.type !== 'sorobanAuthorizedFunctionTypeContractFn' || s.subInvocations.length) return false;
      const [from, to, amount, ...more] = s.function.contractFn.args.map(x => scValToNative(x) as unknown);
      return target(s.function.contractFn) === config.usdcId && called(s.function.contractFn) === 'transfer' && !more.length && from === me && to === target(call) && amount === pays;
    });
  });
}

/** Automatic saving: the only thing beneath it may be an approval for the auto-save contract to take the owner's USDC. */
function auto(method: string, args: unknown[], auth: readonly xdr.SorobanAuthorizationEntry[], call: Contract, me: string, nameOf: (id: number) => string | undefined): Request {
  const [entry, ...others] = auth;
  if (!entry || others.length) return strange();
  const root = entry.rootInvocation, [sub, ...more] = root.subInvocations;
  if (entry.credentials.type !== 'sorobanCredentialsSourceAccount' || root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn' || !same(root.function.contractFn, call) || !sub || more.length) return strange();
  if (sub.function.type !== 'sorobanAuthorizedFunctionTypeContractFn' || sub.subInvocations.length || target(sub.function.contractFn) !== config.usdcId || called(sub.function.contractFn) !== 'approve') return strange();
  const [from, spender, allowed, ...rest] = sub.function.contractFn.args.map(x => scValToNative(x) as unknown);
  if (from !== me || spender !== target(call) || typeof allowed !== 'bigint' || allowed < 0n || rest.length !== 1) return strange();
  const vault: [string, string] = ['Vault', nameOf(Number(args[0]) + SECOND) ?? `Number ${Number(args[0]) + 1}`];
  if (method === 'stop' && args.length === 2) return { title: 'Stop auto-save', button: 'Stop it', facts: [vault, ['Still approved for other vaults', usd(allowed)]], note: '' };
  if (method !== 'start' || args.length !== 5) return strange();
  const [, amount, every, times] = args;
  if (typeof amount !== 'bigint' || amount <= 0n || typeof every !== 'bigint' || typeof times !== 'number' || allowed < amount * BigInt(times)) return strange();
  return { title: 'Start auto-save', button: 'Start it', facts: [vault, ['Each time', usd(amount)], ['How often', every === 86_400n ? 'Every day' : `Every ${Number(every / 86_400n)} days`], ['Times', String(times)], ['Approved for auto-save, in all', usd(allowed)]], note: 'It moves only from your wallet into your own vaults, and you can stop it.' };
}

export function understand(envelope: string, me: string, nameOf: (id: number) => string | undefined = () => undefined, now = Date.now()): Request {
  let tx: Transaction | FeeBumpTransaction;
  try { tx = TransactionBuilder.fromXDR(envelope, config.passphrase); } catch { return strange(); }
  if (harmless(envelope, me)) return { title: 'Sign in', button: 'Sign in', facts: [], note: 'This proves it’s you. It can’t move money, and it costs nothing.' };
  if (tx instanceof FeeBumpTransaction || tx.source !== me || BigInt(tx.fee) > MOST_FEE || tx.operations.some(o => o.source && o.source !== me)) return strange();
  if (tx.timeBounds?.maxTime && Number(tx.timeBounds.maxTime) * 1000 < now) throw new Shown('That took a little too long, so nothing was sent. Please try again.');
  const [first, next] = tx.operations;
  if (tx.operations.length === 1 && first!.type === 'payment') {
    const { asset, destination, amount } = first!;
    if (asset.isNative() || asset.code !== 'USDC' || asset.issuer !== config.usdcIssuer || destination === me || destination === config.usdcIssuer || !StrKey.isValidEd25519PublicKey(destination) || !(Number(amount) > 0)) return strange();
    const { type, value } = tx.memo;
    if (type !== 'none' && type !== 'text' && type !== 'id') return strange();
    const [whole = '0', part = ''] = amount.split('.'), money = usd(BigInt(whole) * 10_000_000n + BigInt(part.padEnd(7, '0')));
    // Less than a cent can't be shown, so it can't be approved either.
    if (/[1-9]/.test(part.slice(2))) return strange();
    return { title: `Send ${money}`, button: 'Send it', facts: [['They get', money], ['Goes to', spaced(destination)], ...(type === 'none' ? [] : [[type === 'id' ? 'Memo ID' : 'Memo text', typeof value === 'string' ? value : new TextDecoder().decode(value as Uint8Array)] as [string, string]])], note: 'Check the first and last letters. You can’t take it back.' };
  }
  if (tx.memo.type !== 'none') return strange();
  if (tx.operations.length === 1 && first!.type === 'restoreFootprint') return { title: 'Wake up an old vault', button: 'Wake it up', facts: [], note: 'Nobody has touched it for months, so Stellar put it away. This brings it back. No savings move.' };
  if (tx.operations.length === 2 && first!.type === 'changeTrust' && next!.type === 'pathPaymentStrictReceive') {
    const line = first!.line, ours = (a: unknown) => { const x = a as { code?: string; issuer?: string }; return x.code === 'USDC' && x.issuer === config.usdcIssuer; };
    if (!ours(line) || !ours(next!.destAsset) || next!.destination !== me || !next!.sendAsset.isNative()) return strange();
    return { title: 'Get test money', button: 'Get it', facts: [['You get', `$${Number(next!.destAmount)}`]], note: 'We set up your account and swap free test money for it. It isn’t real, and can’t be spent anywhere.' };
  }
  if (tx.operations.length !== 1 || first!.type !== 'invokeHostFunction' || first!.func.type !== 'hostFunctionTypeInvokeContract') return strange();
  const call = first!.func.invokeContract, contract = target(call);
  const saving = Boolean(config.autoId) && contract === config.autoId;
  if (!saving && contract !== config.contractId && contract !== config.vaultsId) return strange();
  const [who, ...args] = call.args.map(x => scValToNative(x) as unknown);
  if (who !== me) return strange();
  if (saving) return auto(called(call), args, first!.auth ?? [], call, me, nameOf);
  const { pays, note = '', ...rest } = meaning(called(call), args, contract === config.vaultsId, nameOf);
  if (!onlyPays(first!.auth ?? [], call, me, pays)) return strange();
  return { ...rest, note };
}
