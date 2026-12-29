import { Account, Address, BASE_FEE, Contract, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative } from '@stellar/stellar-sdk';

import { PROOF_OWNER as owner, verifyReceipt } from './receipt-verification';
const contract = 'CCILSO3W3TLQHSCKO23IOR75WZUMI7ALKVVWF55ZIRI7PXABMOZHVT5G';
const button = document.querySelector<HTMLButtonElement>('#verify')!;
const status = document.querySelector('#status')!;
const state = document.querySelector('#state')!;

const server = new rpc.Server('https://soroban-testnet.stellar.org', { timeout: 15000 });

async function checkVault() {
  const tx = new TransactionBuilder(new Account(owner, '0'), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contract).call('list', Address.fromString(owner).toScVal(),
      nativeToScVal(0, { type: 'u32' }), nativeToScVal(1, { type: 'u32' }))).setTimeout(60).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result) throw new Error('Unavailable');
  const [v] = scValToNative(sim.result.retval);
  return v?.id === 0 && v.plan?.name === 'Tuition check' && v.closed === true && v.balance === 0n && v.total_saved === 70000000n;
}

async function checkRow(row: HTMLLIElement) {
  const hash = row.querySelector('a')!.pathname.split('/').pop();
  const ledger = Number(row.querySelector('small')!.textContent?.split('Ledger ')[1]);
  const label = row.querySelector('output')!;
  label.className = '';
  label.textContent = 'Checking…';
  if (!hash || !Number.isSafeInteger(ledger)) {
    label.textContent = 'Invalid recorded receipt';
    return false;
  }
  const result = await verifyReceipt({ hash, ledger, owner }, async value => {
    const response = await fetch('https://horizon-testnet.stellar.org/transactions/' + value,
      { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Unavailable');
    return response.json();
  }, value => server.getTransaction(value));
  label.textContent = result.status === 'verified' ? 'Verified · ' + result.source
    : result.status === 'mismatch' ? 'Mismatch' : 'Receipt unavailable · Try again later';
  if (result.status === 'verified') label.className = 'ok';
  return result.status === 'verified';
}

button.onclick = async () => {
  button.disabled = true;
  status.textContent = 'Checking Stellar Testnet…';
  state.textContent = 'Reading the vault…';
  const rows = Array.from(document.querySelectorAll<HTMLLIElement>('ol li:has(output)'));
  const [results, closed] = await Promise.all([Promise.all(rows.map(checkRow)), checkVault().catch(() => null)]);
  state.textContent = closed === null ? 'Live vault read unavailable. Recorded result was closed with zero remaining.'
    : closed ? 'Contract confirmed · Closed · 0 remaining · 7 test USDC saved' : 'Vault data differs from the recorded result.';
  status.textContent = results.filter(Boolean).length + ' of 5 receipts verified · ' + new Date().toUTCString();
  button.textContent = 'Check again';
  button.disabled = false;
};
