import { config } from './config';
import { Shown } from './types';

export type WalletName = 'varial' | 'albedo' | 'passkey';
type AppName = Exclude<WalletName, 'passkey'>;
export interface Wallet {
  name: WalletName;
  address: string;
  /** Which passkey it is. Not a secret: it only helps the device find the right one. */
  credential?: string;
  sign(xdr: string): Promise<string>;
}

const varial = () => import('@stellar/varial-sdk');
const albedo = async () => (await import('@albedo-link/intent')).default;

export async function hasVarial(): Promise<boolean> {
  try {
    const { isConnected } = await varial();
    const r = await isConnected();
    return !r.error && r.isConnected;
  } catch {
    return false;
  }
}

async function onTestnet(): Promise<void> {
  const { getNetwork } = await varial();
  const n = await getNetwork();
  if (n.error) throw new Shown('Your wallet didn’t answer. Unlock it and try again.');
  if (n.networkPassphrase !== config.passphrase) {
    throw new Shown('Your wallet is on another network. Switch it to Testnet, then try again.');
  }
}

export async function connect(name: AppName): Promise<Wallet> {
  if (name === 'varial') {
    const { requestAccess } = await varial();
    const r = await requestAccess();
    if (r.error || !r.address) throw new Shown('Your wallet wasn’t connected. You can try again any time.');
    await onTestnet();
    return restore('varial', r.address);
  }
  try {
    const r = await (await albedo()).publicKey({ require_existing: false });
    return restore('albedo', r.pubkey);
  } catch {
    throw new Shown('Your wallet wasn’t connected. You can try again any time.');
  }
}

/** Rebuilds a wallet from what was remembered. It can only ask, never sign by itself. */
export function restore(name: AppName, address: string): Wallet {
  return {
    name,
    address,
    async sign(xdr) {
      if (name === 'varial') {
        await onTestnet();
        const { signTransaction } = await varial();
        const r = await signTransaction(xdr, { networkPassphrase: config.passphrase, address });
        if (r.error || !r.signedTxXdr) throw new Shown('Nothing was sent, because it wasn’t approved in your wallet.');
        return r.signedTxXdr;
      }
      try {
        const r = await (await albedo()).tx({ xdr, network: 'testnet', pubkey: address, submit: false });
        return r.signed_envelope_xdr;
      } catch {
        throw new Shown('Nothing was sent, because it wasn’t approved in your wallet.');
      }
    },
  };
}
