import { Account, Address, Asset, Contract, Keypair, Memo, nativeToScVal, Operation, TransactionBuilder, xdr } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { understand } from '../src/request';

const key = Keypair.random(), me = key.publicKey(), other = Keypair.random().publicKey(), NET = config.passphrase, USDC = new Asset('USDC', config.usdcIssuer);
const who = (a: string) => new Address(a).toScVal(), u32 = (n: number) => nativeToScVal(n, { type: 'u32' }), i128 = (n: bigint) => nativeToScVal(n, { type: 'i128' }), $5 = 50_000_000n;
type Op = xdr.Operation;
const made = (ops: Op[], { source = me, fee = '1000', late = false } = {}) => { const b = new TransactionBuilder(new Account(source, '1'), { fee, networkPassphrase: NET, ...(late ? { timebounds: { minTime: 0, maxTime: 1000 } } : {}) }); ops.forEach(o => b.addOperation(o)); return (late ? b : b.setTimeout(60)).build().toXDR(); };
const args = (contract: string, method: string, ...a: xdr.ScVal[]) => { const op = new Contract(contract).call(method, ...a); return op; };
/** What Stellar is told may happen: the call, and any payment inside it. */
const leave = (contract: string, method: string, a: xdr.ScVal[], inside: [string, string, xdr.ScVal[]][] = []) => {
  return new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: invocation(contract, method, a), subInvocations: inside.map(([c, m, x]) => new xdr.SorobanAuthorizedInvocation({ function: invocation(c, m, x), subInvocations: [] })) }) });
};
const invocation = (c: string, m: string, x: xdr.ScVal[]) => xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(c).toScAddress(), functionName: m, args: x }));
const withAuth = (contract: string, method: string, a: xdr.ScVal[], auth: xdr.SorobanAuthorizationEntry[]) => Operation.invokeContractFunction({ contract, function: method, args: a, auth });
const deposit = [who(me), u32(3), i128($5)], pay = (to = config.vaultsId, amount = $5, from = me): [string, string, xdr.ScVal[]] => [config.usdcId, 'transfer', [who(from), who(to), i128(amount)]];
const refuses = (x: string) => expect(() => understand(x, me)).toThrow('wasn’t one of ours');

describe('what a passkey will sign', () => {
  it('says what a deposit is, from the request itself', () => {
    const r = understand(made([withAuth(config.vaultsId, 'deposit', deposit, [leave(config.vaultsId, 'deposit', deposit, [pay()])])]), me, id => (id === 1_000_000_003 ? 'Rent' : undefined));
    expect(r.title).toBe('Add money');
    expect(r.facts).toEqual([['Vault', 'Rent'], ['Goes in now', '$5']]);
  });
  it('says what is being locked, until when, and how it comes out', () => {
    const plan = nativeToScVal({ kind: u32(0), name: nativeToScVal('Rent', { type: 'string' }), open_at: nativeToScVal(1_830_000_000n, { type: 'u64' }), rule: nativeToScVal([nativeToScVal('Strict', { type: 'symbol' })]), target: i128(9n) }, { type: { kind: ['symbol', null], name: ['symbol', null], open_at: ['symbol', null], rule: ['symbol', null], target: ['symbol', null] } });
    const r = understand(made([args(config.vaultsId, 'create', who(me), plan, i128($5))]), me);
    expect(r.facts.map(f => f[1])).toEqual(['Rent', expect.stringMatching(/2027|2028/), 'Not possible', '$5']);
  });
  it('allows getting test money, into the same account only', () => {
    const swap = (to: string, asset = USDC) => made([Operation.changeTrust({ asset }), Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: '900', destination: to, destAsset: asset, destAmount: '50' })]);
    expect(understand(swap(me), me).title).toBe('Get test money');
    refuses(swap(other));
    refuses(swap(me, new Asset('USDC', other)));
  });
  it('shows who gets a payment, how much, and the memo', () => {
    const pay = (o: object = {}, memo?: Memo) => { const b = new TransactionBuilder(new Account(me, '1'), { fee: '1000', networkPassphrase: NET }).addOperation(Operation.payment({ destination: other, asset: USDC, amount: '12.5', ...o })).setTimeout(60); if (memo) b.addMemo(memo); return b.build().toXDR(); };
    const r = understand(pay({}, Memo.id('77')), me);
    expect(r.title).toBe('Send $12.50');
    expect(r.facts.map(f => f[1].replaceAll(' ', ''))).toEqual(['$12.50', other, '77']);
    expect(understand(pay({}, Memo.text('rent <b>')), me).facts.at(-1)).toEqual(['Memo text', 'rent <b>']);
    refuses(pay({ asset: Asset.native() }));
    refuses(pay({ asset: new Asset('USDC', other) }));
    refuses(pay({ destination: config.usdcIssuer }));
    refuses(pay({ destination: me }));
    refuses(pay({ amount: '12.5000001' }));
    refuses(pay({}, Memo.hash('ab'.repeat(32))));
    refuses(made([Operation.payment({ destination: other, asset: USDC, amount: '1' }), Operation.payment({ destination: other, asset: USDC, amount: '900' })]));
  });
  it('refuses anything that would change the account or use money another way', () => {
    refuses(made([Operation.createAccount({ destination: other, startingBalance: '5' })]));
    refuses(made([Operation.accountMerge({ destination: other })]));
    refuses(made([Operation.setOptions({ signer: { ed25519PublicKey: other, weight: 1 } })]));
    refuses(made([args(config.usdcId, 'transfer', who(me), who(other), i128($5))]));
    refuses(made([args(config.usdcId, 'approve', who(me), who(other), i128($5), u32(9))]));
    refuses(made([args(config.vaultsId, 'something_else', who(me))]));
    refuses('not a request');
  });
  it('refuses a good request with something extra in it', () => {
    const good = args(config.vaultsId, 'open', who(me), u32(0));
    expect(understand(made([good]), me).title).toBe('Open it');
    refuses(made([good, Operation.payment({ destination: other, asset: Asset.native(), amount: '5' })]));
    refuses(made([good], { source: other }));
    refuses(made([good], { fee: '900000000' }));
    refuses(made([args(config.vaultsId, 'open', who(other), u32(0))]));
  });
  it('refuses a payment that isn’t the one shown', () => {
    const try1 = (inside: [string, string, xdr.ScVal[]][], root = deposit) => made([withAuth(config.vaultsId, 'deposit', deposit, [leave(config.vaultsId, 'deposit', root, inside)])]);
    refuses(try1([pay(config.vaultsId, 90_000_000n)]));
    refuses(try1([pay(other)]));
    refuses(try1([pay(), pay()]));
    refuses(try1([[config.usdcId, 'approve', pay()[2]]]));
    refuses(try1([pay()], [who(me), u32(3), i128(60_000_000n)]));
    refuses(made([withAuth(config.vaultsId, 'open', [who(me), u32(0)], [leave(config.vaultsId, 'open', [who(me), u32(0)], [pay()])])]));
  });
  it('won’t sign something that is too old', () => { expect(() => understand(made([args(config.vaultsId, 'open', who(me), u32(0))], { late: true }), me)).toThrow('too long'); });
});
