import { $, calm, phone } from './dom';
import { BASE, eclipse, type Eclipse, type Look } from './eclipse';

export { BASE };
export type { Look };

const KEYS = Object.keys(BASE) as (keyof Look)[];
interface Small { now: Look; want: Look; offset: number }

let dpr = Math.min(devicePixelRatio || 1, phone() ? 1.6 : 1.5);
let main: Eclipse | undefined, mini: Eclipse | undefined;
const small = new Map<HTMLCanvasElement, Small>();
export const now: Look = { ...BASE };
export const want: Look = { ...BASE };
let speed = 6, clock = 8, stale = true, odd = 0, slow = 0, last = 0;
let pointer: [number, number] = [0, 0], target: [number, number] = [0, 0];

/** Moves the big light towards a new look. Anything not given goes back to normal. */
export function lead(look: Partial<Look>, rate = 6): void { Object.assign(want, BASE, look); speed = rate; }
export function nudge(look: Partial<Look>, rate: number): void { Object.assign(want, look); speed = rate; }
/** Puts the big light on a small canvas. All small ones share one hidden painter. */
export function lens(canvas: HTMLCanvasElement, look: Partial<Look>, from: Partial<Look> = look): void {
  const s = small.get(canvas);
  if (s) s.want = { ...BASE, ...look };
  else small.set(canvas, { now: { ...BASE, ...from }, want: { ...BASE, ...look }, offset: Math.random() * 40 });
}
/** The big light is one canvas that moves between screens. */
export function hang(id: string): void { if (main) $(id).prepend(main.canvas); stale = true; }

function step(a: Look, b: Look, rate: number, dt: number): boolean {
  let moved = false;
  for (const k of KEYS) {
    const d = b[k] - a[k];
    if (Math.abs(d) > 1e-4) { a[k] += calm() ? d : d * (1 - Math.exp(-dt * rate)); moved = true; } else a[k] = b[k];
  }
  return moved;
}

function frame(t: number): void {
  const real = t - last, dt = Math.min(0.05, real / 1000), still = calm();
  last = t;
  odd++;
  if (!still) clock += dt;
  pointer = [pointer[0] + (target[0] - pointer[0]) * 0.06, pointer[1] + (target[1] - pointer[1]) * 0.06];
  const moved = step(now, want, speed, dt), box = main?.canvas.getBoundingClientRect();
  if (main && box?.width && box.bottom > 0 && box.top < innerHeight && (!still || moved || stale)) {
    main.size(box.width * dpr, box.height * dpr);
    main.draw(now, clock, pointer, dpr);
  }
  const fine = Math.min(dpr, 1.5);
  for (const [canvas, s] of small) {
    if (!canvas.isConnected) { small.delete(canvas); continue; }
    const q = canvas.getBoundingClientRect();
    if (!mini || !q.width || q.bottom < 0 || q.top > innerHeight) continue;
    if (!step(s.now, s.want, 5, dt) && !stale && (still || odd % 2)) continue;
    const w = Math.round(q.width * fine), h = Math.round(q.height * fine);
    mini.size(w, h);
    mini.draw(s.now, clock + s.offset, pointer, dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    canvas.getContext('2d')?.drawImage(mini.canvas, 0, 0);
  }
  stale = false;
  // Older phones get a softer picture instead of a slow one.
  slow = real > 28 && real < 300 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 20 && dpr > 0.7) { dpr *= 0.82; slow = 0; }
  requestAnimationFrame(frame);
}

export function startLight(): void {
  try {
    main = eclipse($<HTMLCanvasElement>('#main-sky'), { threads: phone() ? 7 : 10 });
    mini = eclipse(document.createElement('canvas'), { threads: 7 });
  } catch (error) {
    console.warn('The light needs WebGL, so it is off here.', error);
  }
  addEventListener('pointermove', e => { target = [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2]; });
  addEventListener('resize', () => { stale = true; });
  last = performance.now();
  requestAnimationFrame(frame);
}
export const repaint = (): void => { stale = true; };
