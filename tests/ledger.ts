import { xdr } from '@stellar/stellar-sdk';

export function ledger(keys: xdr.LedgerKey[], balance: bigint | null = 70000000n, flags = 1, memo = false) {
  const entries: { key: xdr.LedgerKey; val: xdr.LedgerEntryData }[] = [];
  for (const key of keys) {
    if (key.type === 'account') entries.push({ key, val: xdr.LedgerEntryData.account(new xdr.AccountEntry({
      accountId: key.value.accountId, balance: 0n, seqNum: 1n, numSubEntries: 0, inflationDest: null,
      flags: 0, homeDomain: '', thresholds: new Uint8Array(4), signers: [], ext: xdr.AccountEntryExt.v0(),
    })) });
    if (key.type === 'trustline' && balance !== null) entries.push({ key, val: xdr.LedgerEntryData.trustline(new xdr.TrustLineEntry({
      ...key.value, balance, limit: 9223372036854775807n, flags, ext: xdr.TrustLineEntryExt.v0(),
    })) });
    if (key.type === 'data' && memo) entries.push({ key, val: xdr.LedgerEntryData.data(new xdr.DataEntry({
      ...key.value, dataValue: new Uint8Array([49]), ext: xdr.DataEntryExt.v0(),
    })) });
  }
  return { latestLedger: 42, entries: entries.reverse() };
}
