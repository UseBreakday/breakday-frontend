import { ledger } from './ledger';
import { Account, Keypair, nativeToScVal, TransactionBuilder } from '@stellar/stellar-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChainStore } from '../src/chain';
import { config } from '../src/config';

const key = Keypair.random(), you = Keypair.random().publicKey(), lost = () => Promise.reject(new TypeError('fetch failed'));
const signer = { address: key.publicKey(), sign: async (x: string) => { const t = TransactionBuilder.fromXDR(x, config.passphrase); t.sign(key); return t.toXDR(); } };
type Answers = (() => Promise<unknown>)[];
/** Stellar, with a script for how badly the connection behaves. Once a script runs out, everything works. */
function stellar(script: { send?: Answers; look?: Answers; simulate?: Answers } = {}) {
  const sent: string[] = [], take = (list: Answers | undefined, ok: () => unknown) => (list?.length ? list.shift()!() : Promise.resolve(ok()));
  return { sent, server: {
    getLedgerEntries: async (...keys: import('@stellar/stellar-sdk').xdr.LedgerKey[]) => ledger(keys),
    getAccount: async () => new Account(key.publicKey(), '1'),
    simulateTransaction: () => take(script.simulate, () => ({ result: { retval: nativeToScVal(0, { type: 'u32' }) }, latestLedger: 1 })),
    prepareTransaction: lost,
    sendTransaction: (t: { hash(): Uint8Array }) => { sent.push([...t.hash()].join()); return take(script.send, () => ({ status: 'PENDING', hash: 'x' })); },
    getTransaction: () => take(script.look, () => ({ status: 'SUCCESS', txHash: 'done', latestLedgerCloseTime: 0 })),
  } };
}
const store = (s: ReturnType<typeof stellar>) => new ChainStore(signer, s.server as never, async () => {});
const missing = async () => ({ status: 'NOT_FOUND', latestLedgerCloseTime: 0 }), late = async () => ({ status: 'NOT_FOUND', latestLedgerCloseTime: Math.floor(Date.now() / 1000) + 999 });
beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('sending on a bad connection', () => {
  it('goes through when nothing goes wrong', async () => { const s = stellar(), c = store(s); expect(await c.pay(you, 10_000_000n)).toBe('done'); expect(c.wallet).toBe(70_000_000n); expect(s.sent).toHaveLength(1); });
  it('never calls a finished payment a failure because the look afterwards failed', async () => {
    const failure = stellar();
    const read = failure.server.getLedgerEntries;
    failure.server.getLedgerEntries = (...keys) => keys.length === 3 ? read(...keys) : lost();
    await expect(store(failure).pay(you, 10_000_000n)).resolves.toBe('done');
    await expect(store(stellar({ simulate: Array.from({ length: 40 }, () => lost) })).pay(you, 10_000_000n)).resolves.toBe('done');
  });
  it('keeps asking when the connection drops while waiting', async () => { await expect(store(stellar({ look: [missing, lost, lost, missing, lost] })).pay(you, 10_000_000n)).resolves.toBe('done'); });
  it('sends the very same request again, never a new one', async () => {
    const s = stellar({ send: [lost, lost] });
    await expect(store(s).pay(you, 10_000_000n)).resolves.toBe('done');
    expect(s.sent).toHaveLength(3);
    expect(new Set(s.sent).size).toBe(1);
  });
  it('doesn’t take a refusal for an answer when the first try may have worked', async () => { await expect(store(stellar({ send: [lost, async () => ({ status: 'ERROR' })] })).pay(you, 10_000_000n)).resolves.toBe('done'); });
  it('says plainly when nothing moved', async () => {
    await expect(store(stellar({ send: [async () => ({ status: 'ERROR' })] })).pay(you, 1n)).rejects.toThrow('Nothing was taken');
    await expect(store(stellar({ look: [async () => ({ status: 'FAILED' })] })).pay(you, 1n)).rejects.toThrow('hasn’t moved');
    await expect(store(stellar({ look: [missing, late] })).pay(you, 1n)).rejects.toThrow('in time');
  });
  it('says so when it can’t know, and never invites a second try', async () => { await expect(store(stellar({ send: Array.from({ length: 9 }, () => lost), look: Array.from({ length: 200 }, () => lost) })).pay(you, 1n)).rejects.toThrow('not sure that went through. Look at your vaults'); });
});
