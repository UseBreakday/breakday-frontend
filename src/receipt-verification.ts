import { Networks, TransactionBuilder, rpc } from '@stellar/stellar-sdk';

export const PROOF_OWNER = 'GAQ3VIECYEJ7NAFK7KAJPU3BDRQKONBK5CP5XV6JCLE5CSQHGGS7HDRM';
export type ExpectedReceipt = { hash: string; ledger: number; owner: string };
export type ReceiptResult = { status: 'verified' | 'mismatch' | 'unavailable'; source?: 'Horizon' | 'Soroban RPC' };

/** An absent or unreachable receipt is not evidence of a failed transaction. A definite mismatch never falls back. */
export async function verifyReceipt(expected: ExpectedReceipt,
  horizon: (hash: string) => Promise<unknown>,
  getTransaction: (hash: string) => Promise<rpc.Api.GetTransactionResponse>): Promise<ReceiptResult> {
  try {
    const raw = await horizon(expected.hash);
    if (typeof raw !== 'object' || raw === null) throw new Error('Missing receipt');
    const r = raw as Record<string, unknown>;
    if ((typeof r.successful === 'boolean' && !r.successful) ||
        (typeof r.hash === 'string' && r.hash !== expected.hash) ||
        (typeof r.ledger === 'number' && r.ledger !== expected.ledger) ||
        (typeof r.source_account === 'string' && r.source_account !== expected.owner)) {
      return { status: 'mismatch', source: 'Horizon' };
    }
    if (typeof r.successful !== 'boolean' || typeof r.hash !== 'string' || typeof r.ledger !== 'number' || typeof r.source_account !== 'string') {
      throw new Error('Incomplete receipt');
    }
    return { status: r.successful && r.hash === expected.hash && r.ledger === expected.ledger && r.source_account === expected.owner
      ? 'verified' : 'mismatch', source: 'Horizon' };
  } catch {
    try {
      const r = await getTransaction(expected.hash);
      if (r.status === rpc.Api.GetTransactionStatus.NOT_FOUND) return { status: 'unavailable' };
      if (r.status === rpc.Api.GetTransactionStatus.FAILED) return { status: 'mismatch', source: 'Soroban RPC' };
      if (r.status !== rpc.Api.GetTransactionStatus.SUCCESS || !r.envelopeXdr) return { status: 'unavailable' };
      const tx = TransactionBuilder.fromXDR(r.envelopeXdr, Networks.TESTNET);
      const source = 'innerTransaction' in tx ? tx.innerTransaction.source : tx.source;
      const matches = r.txHash === expected.hash && Array.from(tx.hash(), b => b.toString(16).padStart(2, '0')).join('') === expected.hash &&
        r.ledger === expected.ledger && source === expected.owner;
      return { status: matches ? 'verified' : 'mismatch', source: 'Soroban RPC' };
    } catch {
      return { status: 'unavailable' };
    }
  }
}
