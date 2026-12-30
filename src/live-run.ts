import { Address, Contract, Keypair, Networks, TransactionBuilder, nativeToScVal, rpc } from '@stellar/stellar-sdk';
import { ChainStore } from './chain';
import { config } from './config';
import { UNIT } from './money';
import { SECOND } from './types';

type Report = (label: string, hash?: string) => void;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const date = (ms: number) => new Date(ms).toUTCString();
function check(ok: boolean) {
  if (!ok) throw new Error('Unexpected vault state');
}

// Nothing from a connected wallet, login, query string or local storage enters this run.
export async function runTestnet(report: Report, progress: (message: string) => void) {
  check(config.passphrase === Networks.TESTNET && config.rpcUrl === 'https://soroban-testnet.stellar.org'
    && config.friendbotUrl === 'https://friendbot.stellar.org' && config.horizonUrl === 'https://horizon-testnet.stellar.org');
  const key = Keypair.random();
  const address = key.publicKey();
  const server = new rpc.Server(config.rpcUrl, {timeout: 30000});
  let signed = '';
  const store = new ChainStore({address, async sign(xdr) {
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    if ('innerTransaction' in tx || tx.source !== address) throw new Error('Wrong test account');
    tx.sign(key);
    signed = Array.from(tx.hash(), b => b.toString(16).padStart(2, '0')).join('');
    return tx.toXDR();
  }}, server);
  async function step<T>(label: string, action: () => Promise<T>) {
    progress(label + '…');
    signed = '';
    const result = await action();
    check(/^[0-9a-f]{64}$/.test(signed));
    report(label, signed);
    return result;
  }
  const vault = (id: number) => {
    const row = store.vaults.find(v => v.id === id);
    if (!row) throw new Error('Vault read unavailable');
    return row;
  };
  // Negative checks cannot broadcast. Only the expected contract error counts.
  async function refused(id: number, method: 'open' | 'take', code: number, label: string) {
    progress('Simulating ' + label + '…');
    const args = [Address.fromString(address).toScVal(), nativeToScVal(id - SECOND, {type:'u32'})];
    if (method === 'take') args.push(nativeToScVal(UNIT, {type:'i128'}));
    const tx = new TransactionBuilder(await server.getAccount(address), {fee:'1000', networkPassphrase:Networks.TESTNET})
      .addOperation(new Contract(config.vaultsId).call(method, ...args)).setTimeout(60).build();
    const sim = await server.simulateTransaction(tx);
    check(rpc.Api.isSimulationError(sim) && sim.error.includes('Error(Contract, #' + code + ')'));
    report('Blocked · ' + label + ' (unsigned simulation, error ' + code + ')');
  }
  await step('Fund a temporary account with test USDC', () => store.getTestMoney());
  const goal = Math.floor(Date.now()/1000)*1000 + 7*86400000;
  const long = await step('Save 4 in a seven-day Emergency vault', () => store.create({
    name:'Demo repair', kind:'other', rule:'emergency', percent:25, target:4n*UNIT, first:4n*UNIT, openAt:goal
  }));
  await step('Request early access', () => store.askEarly(long));
  const early = vault(long).earlyAt;
  if (!early || early >= goal || Math.abs(early-Date.now()-172800000)>300000) throw new Error('Unexpected deadline');
  report('Opens early · ' + date(early));
  await step('Cancel the request', () => store.cancelEarly(long));
  check(vault(long).earlyAt === null && vault(long).openAt === goal);
  report('Original date restored · ' + date(goal));
  await refused(long,'open',5,'immediate full payout after cancellation');
  await step('Withdraw the one-time 25% share (1 test USDC)', () => store.take(long, UNIT));
  check(vault(long).shareUsed && vault(long).saved === 3n*UNIT);
  await refused(long,'take',14,'second emergency withdrawal');
  const end = Math.floor(Date.now()/1000)*1000 + 90000;
  const short = await step('Save 5 in a separate 90-second Wait vault', () => store.create({
    name:'Demo tuition', kind:'school', rule:'wait', percent:0, target:7n*UNIT, first:5n*UNIT, openAt:end
  }));
  await step('Top up by 2 to reach 7', () => store.deposit(short, 2n*UNIT));
  check(vault(short).saved === 7n*UNIT);
  await refused(short,'open',5,'withdrawal before maturity');
  while (Date.now() < end + 8000) {
    progress('Waiting for the real Testnet deadline · ' + Math.ceil((end+8000-Date.now())/1000) + 's');
    await wait(1000);
  }
  const paid = await step('Withdraw at maturity', () => store.open(short));
  check(paid === 7n*UNIT && vault(short).closed);
  await refused(short,'open',7,'second payout');
  report('Wait vault closed · 7 test USDC paid. Emergency vault · 3 test USDC still locked.');
}
