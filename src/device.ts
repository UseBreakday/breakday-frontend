import { api } from './api';

/** Putting Breakday on the phone, keeping it up to date, and notifications on this device. */
interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let offer: InstallEvent | null = null;
export const installed = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** iPads say they are Macs, but Macs don't have touch screens. */
export const apple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const canInstall = (): 'ask' | 'apple' | null => (installed() ? null : offer ? 'ask' : apple() ? 'apple' : null);
export async function install(): Promise<boolean> {
  const mine = offer;
  if (!mine) return false;
  offer = null;
  await mine.prompt();
  return (await mine.userChoice).outcome === 'accepted';
}

let worker: Promise<ServiceWorkerRegistration | null> = Promise.resolve(null);
/** `changed` runs when something here should be drawn again, `newer` when a new version is ready, `idle` says if the page can reload unseen, `go` when a notification was tapped. */
export function startDevice({ changed, newer, idle, go }: { changed: () => void; newer: (refresh: () => void) => void; idle: () => boolean; go: (to: string) => void }): void {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as InstallEvent; changed(); });
  addEventListener('appinstalled', () => { offer = null; changed(); });
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const workers = navigator.serviceWorker;
  workers.addEventListener('message', e => { const to = (e.data as { to?: unknown } | null)?.to; if (typeof to === 'string' && /^#[a-z0-9-]{1,60}$/.test(to)) go(to); });
  worker = workers.register('/sw.js').then(r => {
    const tell = (w: ServiceWorker | null) => {
      if (!w || !workers.controller) return;
      const refresh = () => { workers.addEventListener('controllerchange', () => { location.reload(); }, { once: true }); w.postMessage('refresh'); };
      const ask = () => {
        if (w.state !== 'installed') return;
        newer(refresh);
        document.addEventListener('visibilitychange', () => { if (document.hidden && w.state === 'installed' && idle()) refresh(); });
      };
      ask();
      w.addEventListener('statechange', ask);
    };
    tell(r.waiting);
    r.addEventListener('updatefound', () => { tell(r.installing); });
    // An installed app can stay open for days.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
    return r;
  }).catch(() => null);
}

/* Notifications */
export type Taps = 'off' | 'on' | 'blocked' | 'install' | 'none';
let taps: Taps = 'none', key: string | null = null;
export const tapState = (): Taps => taps;
const bytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const same = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);
const current = async () => (await (await worker)?.pushManager?.getSubscription()) ?? null;

/** Works out what this device can do. `publicKey` is empty while our service has them off. */
export async function lookAtTaps(publicKey: string | null): Promise<Taps> {
  key = publicKey;
  const able = key && await worker && 'PushManager' in window && 'Notification' in window;
  // On an iPhone, only an installed app can have them.
  if (!able) return taps = key && apple() && !installed() ? 'install' : 'none';
  if (Notification.permission === 'denied') return taps = 'blocked';
  return taps = Notification.permission === 'granted' && await current() ? 'on' : 'off';
}
const save = (s: PushSubscription) => { const { endpoint, keys } = s.toJSON(); return api.addDevice({ endpoint: endpoint!, keys: { p256dh: keys!.p256dh!, auth: keys!.auth! } }); };
/** Has to be the first thing after a press, or the browser won't ask. */
export async function allowTaps(): Promise<boolean> { return await Notification.requestPermission() === 'granted'; }
export async function startTaps(): Promise<void> {
  const r = await worker, k = bytes(key!), old = await current();
  // A subscription made for another key can never work again.
  if (old && !same(old.options.applicationServerKey, k)) await old.unsubscribe();
  await save(await r!.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }));
  taps = 'on';
}
/** Tells our service again after signing in, because this device may have had another wallet, or our copy may be gone. */
export async function renewTaps(): Promise<void> { if (taps === 'on') await startTaps(); }
export async function stopTaps(): Promise<void> {
  const s = await current();
  if (taps === 'on') taps = 'off';
  if (!s) return;
  // The device forgets first, so it goes quiet even if our service can't be reached.
  await s.unsubscribe();
  await api.forgetDevice(s.endpoint);
}
