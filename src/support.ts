import { apple } from './device';

/** Whether this browser can join with a passkey. Kept apart from the rest, so asking costs nothing. */

/** Passkeys belong to a web address for good. They are only made on the real one, so nobody's savings hang on a spare address. */
const HOME = 'usedaybreak.org';
export const passkeyHost = (at = location.hostname): string => (at === HOME || at.endsWith(`.${HOME}`) ? HOME : at);
const ours = (at = location.hostname) => passkeyHost(at) === HOME || at === 'localhost';

/** Before 18.4, an iPhone could give a different answer on another device, which would be a different wallet. */
export function oldApple(ua = navigator.userAgent, isApple = apple()): boolean {
  if (!isApple) return false;
  const v = /(?:iPhone OS|CPU OS) (\d+)_(\d+)/.exec(ua) ?? /Version\/(\d+)\.(\d+)/.exec(ua);
  return !v || Number(v[1]) < 18 || (Number(v[1]) === 18 && Number(v[2]) < 4);
}
let answer: Promise<boolean> | undefined;
export const canPasskey = (): Promise<boolean> => (answer ??= (async () => {
  if (!ours() || !isSecureContext || typeof PublicKeyCredential === 'undefined' || oldApple()) return false;
  try {
    if (!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) return false;
    const can = await (PublicKeyCredential as unknown as { getClientCapabilities?: () => Promise<Record<string, boolean>> }).getClientCapabilities?.();
    return can?.['extension:prf'] !== false;
  } catch { return false; }
})());
/** On the spare address, say where to go instead of showing nothing. */
export const elsewhere = (): boolean => !ours();
export async function unlockWord(): Promise<string> { return apple() ? 'use Face ID, Touch ID or your passcode' : /Android/.test(navigator.userAgent) ? 'use your fingerprint, face or screen lock' : 'unlock it the way you unlock this device'; }
