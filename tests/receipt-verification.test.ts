import { Account, BASE_FEE, Networks, Operation, TransactionBuilder, rpc } from '@stellar/stellar-sdk';
import { describe, expect, it, vi } from 'vitest';
import { PROOF_OWNER, verifyReceipt } from '../src/receipt-verification';
const tx = new TransactionBuilder(new Account(PROOF_OWNER, '0'), { networkPassphrase: Networks.TESTNET, fee: BASE_FEE })
  .addOperation(Operation.manageData({ name: 'test', value: 'fixture' })).setTimeout(60).build();
const expected = { hash: Array.from(tx.hash(), b => b.toString(16).padStart(2, '0')).join(''), ledger: 42, owner: PROOF_OWNER };
const horizon = { successful: true, hash: expected.hash, ledger: expected.ledger, source_account: expected.owner };
const response = { status: rpc.Api.GetTransactionStatus.SUCCESS, txHash: expected.hash, ledger: expected.ledger, envelopeXdr: tx.toEnvelope() } as rpc.Api.GetSuccessfulTransactionResponse;
const unavailable = async () => { throw new Error('HTTP 500'); };
describe('receipt verification', () => {
  it('checks all Horizon fields and does not hide a mismatch with a fallback', async () => {
    const fallback = vi.fn(async () => response);
    expect(await verifyReceipt(expected, async () => horizon, fallback)).toEqual({ status: 'verified', source: 'Horizon' });
    expect(await verifyReceipt(expected, async () => ({ ...horizon, ledger: 43 }), fallback)).toEqual({ status: 'mismatch', source: 'Horizon' });
    expect(await verifyReceipt(expected, async () => ({ hash: 'wrong' }), fallback)).toEqual({ status: 'mismatch', source: 'Horizon' });
    expect(fallback).not.toHaveBeenCalled();
  });
  it('uses RPC on Horizon outage and recomputes the envelope hash on Testnet', async () => {
    expect(await verifyReceipt(expected, unavailable, async () => response)).toEqual({ status: 'verified', source: 'Soroban RPC' });
    expect(await verifyReceipt({ ...expected, hash: 'wrong' }, unavailable, async () => response)).toEqual({ status: 'mismatch', source: 'Soroban RPC' });
    expect(await verifyReceipt({ ...expected, owner: 'wrong' }, unavailable, async () => response)).toEqual({ status: 'mismatch', source: 'Soroban RPC' });
  });
  it('distinguishes failed, missing and unreachable transactions', async () => {
    const notFound = { status: rpc.Api.GetTransactionStatus.NOT_FOUND } as rpc.Api.GetMissingTransactionResponse;
    const failed = { ...response, status: rpc.Api.GetTransactionStatus.FAILED } as rpc.Api.GetFailedTransactionResponse;
    expect(await verifyReceipt(expected, unavailable, async () => notFound)).toEqual({ status: 'unavailable' });
    expect(await verifyReceipt(expected, unavailable, unavailable)).toEqual({ status: 'unavailable' });
    expect(await verifyReceipt(expected, unavailable, async () => failed)).toEqual({ status: 'mismatch', source: 'Soroban RPC' });
  });
});
