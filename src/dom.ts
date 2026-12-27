export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Missing ${selector}`);
  return el;
}
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Everything a person or the network typed goes through this before it joins the page. */
export const esc = (text: unknown): string => String(text).replace(/[&<>"']/g, c => ENTITIES[c]!);
export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const phone = (): boolean => innerWidth <= 600;

/**
 * Pressing a button first takes someone out of the field they were in. If the page redraws at that moment,
 * the button they are pressing is replaced and nothing happens. So redrawing waits until the press is over.
 */
let pressing = false, over = 0;
const waiting = new Set<() => void>();
const release = () => { clearTimeout(over); pressing = false; const all = [...waiting]; waiting.clear(); for (const f of all) f(); };
// The sums in this app are also tested where there is no page.
const page = typeof document === 'undefined' ? null : globalThis;
page?.addEventListener('pointerdown', () => { clearTimeout(over); pressing = true; }, true);
page?.addEventListener('click', () => { if (pressing) { clearTimeout(over); over = window.setTimeout(release); } }, true);
for (const name of ['pointerup', 'pointercancel']) page?.addEventListener(name, () => { if (pressing) { clearTimeout(over); over = window.setTimeout(release, 350); } }, true);
export function afterPress(draw: () => void): void { if (pressing) waiting.add(draw); else draw(); }

/** Redraws a page, and leaves its row of filters scrolled where it was. */
export function inPlace(el: HTMLElement, html: string): void {
  const left = el.querySelector('.chips')?.scrollLeft ?? 0;
  el.innerHTML = html;
  const row = el.querySelector('.chips');
  if (row) row.scrollLeft = left;
}

let hide = 0;
export function say(text: string, ms = 3600): void {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(hide);
  hide = window.setTimeout(() => el.classList.remove('on'), ms);
}

/** Opens the dialog and answers with the pressed button's name, or null if it was closed. `check` can return a problem to show, which keeps it open. */
export function ask(html: string, check?: (pressed: string) => string | null): Promise<string | null> {
  const box = $<HTMLDialogElement>('#sheet');
  if (box.open) box.close();
  box.innerHTML = html;
  return new Promise(resolve => {
    const done = (value: string | null) => {
      box.onclick = box.onclose = box.onkeydown = null;
      if (box.open) box.close();
      resolve(value);
    };
    box.onclick = e => {
      const pressed = (e.target as Element).closest<HTMLElement>('[data-x]')?.dataset.x;
      if (pressed) {
        const problem = check?.(pressed);
        if (problem) $('#sheet [role=alert]').textContent = problem;
        else done(pressed);
      }
      else if (e.target === box) done(null);
    };
    box.onkeydown = e => {
      if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
      e.preventDefault();
      box.querySelector<HTMLElement>('.pill.dark[data-x]')?.click();
    };
    // The browser reports a close a moment late, so one from the dialog before must not close this one.
    box.onclose = () => { if (!box.open) done(null); };
    box.showModal();
    // On a phone, landing in a field would raise the keyboard over the sheet before anyone has read it.
    const title = box.querySelector<HTMLElement>('h2');
    if (title && matchMedia('(pointer: coarse)').matches && !box.querySelector('[autofocus]')) { title.tabIndex = -1; title.focus(); }
  });
}

/** Press and hold. `move` gets 0 to 1 as it fills, `done` runs once when it is full. */
export function hold(button: HTMLElement, move: (p: number) => void, done: () => void): void {
  let p = 0, down = false, last = 0, running = false, over = false;
  const tick = (t: number) => {
    if (over || !button.isConnected) return;
    // Real time, so a slow phone doesn't make people hold for longer. The cap ignores long pauses.
    const dt = clamp((t - last) / 1000, 0, 0.3);
    last = t;
    p = clamp(p + (down ? dt / 1.5 : -dt * 1.8));
    button.style.setProperty('--p', String(p));
    move(p);
    if (p >= 1) { over = true; navigator.vibrate?.(50); done(); return; }
    if (down || p > 0) requestAnimationFrame(tick); else running = false;
  };
  const press = (e: PointerEvent | KeyboardEvent) => {
    if (e instanceof KeyboardEvent && e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (e instanceof KeyboardEvent && e.repeat) return;
    down = true;
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick); }
  };
  button.addEventListener('pointerdown', press);
  button.addEventListener('keydown', press);
  for (const name of ['pointerup', 'pointercancel', 'pointerleave', 'keyup', 'blur']) button.addEventListener(name, () => { down = false; });
  button.addEventListener('contextmenu', e => e.preventDefault());
}
