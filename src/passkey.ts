import { Keypair, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';
import { config } from './config';
import { ask, esc } from './dom';
import { understand } from './request';
import { Shown } from './types';
import { canPasskey, passkeyHost, unlockWord } from './support';
import type { Wallet } from './wallet';

/**
 * A wallet made from a passkey. The phone's own passkey keeper gives the same secret number back each
 * time its owner unlocks it, and a Stellar key is made from that number. The key is used once and let go.
 * It is never saved, never sent, and there is no copy of it for us to lose. SECURITY.md has the details.
 *
 * Changing any of these three lines would give everyone a different, empty wallet. Never change them.
 */
const INPUT = 'Breakday savings key, first version';
const PURPOSE = 'breakday/stellar/1/';
const seedFrom = async (secret: BufferSource): Promise<Uint8Array> => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: bytes(PURPOSE + config.passphrase) }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), 256));

const bytes = (text: string) => new TextEncoder().encode(text);
const random = (n = 32) => crypto.getRandomValues(new Uint8Array(n));
const toText = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromText = (t: string) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

const NOT_HERE = 'This device can’t keep this kind of key yet. Try your phone’s own browser, or use a wallet app.';
const evaluate = () => ({ prf: { eval: { first: bytes(INPUT) } } });
type Results = { prf?: { enabled?: boolean; results?: { first?: BufferSource } } };
const secretOf = (c: PublicKeyCredential) => (c.getClientExtensionResults() as Results).prf?.results?.first;

function plain(error: unknown): never {
  if (error instanceof Shown) throw error;
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'AbortError') throw new Shown('Nothing happened, because it was cancelled.');
  if (name === 'NotSupportedError' || name === 'ConstraintError' || name === 'SecurityError') throw new Shown(NOT_HERE);
  throw error;
}
/** Asks the person to unlock their key, uses it for one thing, and wipes what can be wiped. */
async function unlock<T>(credential: string | null, use: (key: Keypair, credential: string) => T): Promise<T> {
  let got: PublicKeyCredential | null;
  try {
    got = await navigator.credentials.get({ publicKey: { challenge: random(), rpId: passkeyHost(), userVerification: 'required', timeout: 120_000, allowCredentials: credential ? [{ type: 'public-key', id: fromText(credential) }] : [], extensions: evaluate() } }) as PublicKeyCredential | null;
  } catch (error) { return plain(error); }
  const secret = got && secretOf(got);
  if (!got || !secret) throw new Shown(NOT_HERE);
  const seed = await seedFrom(secret);
  try { return use(Keypair.fromRawEd25519Seed(seed as never), toText(got.rawId)); } finally { seed.fill(0); new Uint8Array(ArrayBuffer.isView(secret) ? secret.buffer : secret).fill(0); }
}

export interface Made { wallet: Wallet; synced: boolean }
export async function create(nameOf: (id: number) => string | undefined): Promise<Made> {
  if (!(await canPasskey())) throw new Shown(NOT_HERE);
  const label = `Breakday savings, ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  let made: PublicKeyCredential | null;
  try {
    made = await navigator.credentials.create({ publicKey: {
      challenge: random(), rp: { id: passkeyHost(), name: 'Breakday' }, user: { id: random(), name: label, displayName: label },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 120_000,
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, extensions: evaluate(),
    } }) as PublicKeyCredential | null;
  } catch (error) { return plain(error); }
  if (!made) throw new Shown(NOT_HERE);
  const id = toText(made.rawId), prf = (made.getClientExtensionResults() as Results).prf;
  if (!prf?.enabled && !prf?.results?.first) {
    // It can't give us a key, so ask the device to tidy it away.
    void (PublicKeyCredential as unknown as { signalUnknownCredential?: (o: object) => Promise<void> }).signalUnknownCredential?.({ rpId: passkeyHost(), credentialId: id }).catch(() => {});
    throw new Shown(NOT_HERE);
  }
  // The address always comes from unlocking, the way it will every other time. Some devices also answer
  // while making the passkey, and if the two ever differed, someone's savings would be out of reach.
  // A press before each unlock, because iPhones want one.
  if (await ask('<h2>Now try it once</h2><p>Unlock your new key, so we know it opens your savings every time.</p><div class="st"><button class="pill dark big full" data-x="yes">Unlock it</button></div>') !== 'yes') throw new Shown('Your key is made, but not checked. Join again and choose “I’ve joined before”.');
  const address = await unlock(id, key => key.publicKey());
  const synced = ((new Uint8Array((made.response as AuthenticatorAttestationResponse).getAuthenticatorData())[32] ?? 0) & 0x08) !== 0;
  return { wallet: passkeyWallet(address, id, nameOf), synced };
}
/** Someone who already has one, perhaps on a new phone. Their device shows which ones it knows. */
export async function find(nameOf: (id: number) => string | undefined): Promise<Wallet> {
  return unlock(null, (key, id) => passkeyWallet(key.publicKey(), id, nameOf));
}
const WRONG = 'That’s a different key from the one you joined with. Nothing was signed.';

export function passkeyWallet(address: string, credential: string, nameOf: (id: number) => string | undefined): Wallet {
  return {
    name: 'passkey', address, credential,
    async sign(xdr) {
      const r = understand(xdr, address, nameOf), word = await unlockWord();
      const choice = await ask(`<h2>${esc(r.title)}</h2>${r.facts.length ? `<dl class="facts">${r.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}${r.note ? `<p>${esc(r.note)}</p>` : ''}<div class="st"><button class="pill dark big full" data-x="yes">${esc(r.button)}</button><button class="pill soft big full" data-x="no">Not now</button></div><small>Next, ${word}.</small>`);
      if (choice !== 'yes') throw new Shown('Nothing was sent, because you didn’t approve it.');
      // Reading takes time, and Stellar turns away requests that are too old.
      understand(xdr, address, nameOf);
      return unlock(credential, key => {
        if (key.publicKey() !== address) throw new Shown(WRONG);
        const tx = TransactionBuilder.fromXDR(xdr, config.passphrase) as Transaction;
        tx.sign(key);
        return tx.toXDR();
      });
    },
  };
}
/** The one time the key is shown: so its owner can keep a copy that works in any Stellar wallet, with or without Breakday. */
export async function reveal(w: Wallet): Promise<string> {
  return unlock(w.credential!, key => { if (key.publicKey() !== w.address) throw new Shown(WRONG); return key.secret(); });
}
