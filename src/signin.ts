import { Transaction, TransactionBuilder } from '@stellar/stellar-sdk';
import { config } from './config';

/**
 * True only for a sign-in request that Stellar could never carry out: it has sequence number 0,
 * and nothing in it but notes. Checked before the wallet sees it, so even a server that has been
 * broken into can't pass off a payment as a sign-in.
 */
export function harmless(xdr: string, address: string): boolean {
  try {
    const tx = TransactionBuilder.fromXDR(xdr, config.passphrase);
    return tx instanceof Transaction && tx.sequence === '0' && tx.source !== address && tx.operations.length > 0
      && tx.operations.every(o => o.type === 'manageData') && tx.operations[0]!.source === address;
  } catch {
    return false;
  }
}
