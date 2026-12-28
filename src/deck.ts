import { KIND_ORDER, type Kind } from './types';
import { badge } from './icons';

function engraving(index: number) {
  const lines = Array.from({length: 48}, (_, i) =>
    `<ellipse rx="87" ry="${39 + index * 2}" cx="0" cy="0" transform="rotate(${i * 3.75}) translate(${7*Math.sin(i*Math.PI/8)} 0)"/>`).join('');
  return `<svg class="engraving" viewBox="-100 -100 200 200" fill="none" stroke="currentColor" stroke-width=".48" aria-hidden="true">${lines}</svg>`;
}
export function deck(names: Record<Kind, {name:string}>) {
  return `<div class="goal-deck" role="group" aria-label="Savings goals">${KIND_ORDER.map((k,i)=>
    `<button type="button" class="goal-card" data-k="${k}" aria-label="${names[k].name}">
      <span class="serial">Breakday <span>0${i+1}</span></span>${engraving(i)}${badge(k)}<strong>${names[k].name}</strong>
    </button>`).join('')}</div>
    <div class="browse"><button type="button" aria-label="Previous goal">‹</button><span aria-live="polite"></span><button type="button" aria-label="Next goal">›</button></div>
    <p>Swipe to explore. Tap a card to continue.</p>`;
}
export function mountDeck(low: HTMLElement, initial: Kind, select: (k:Kind)=>void) {
  const rail = low.querySelector<HTMLElement>('.goal-deck')!;
  const cards = [...rail.querySelectorAll<HTMLButtonElement>('button')];
  let current = KIND_ORDER.indexOf(initial), locked = false, dragged = false;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function show(i:number) {
    if (locked) return;
    current = (i + cards.length) % cards.length;
    cards.forEach((card,j) => {
      const offset = (j-current+7)%5-2;
      card.dataset.offset = String(offset);
      card.tabIndex = offset ? -1 : 0;
      card.setAttribute('aria-hidden',String(Math.abs(offset)>1));
    });
    rail.dataset.active = KIND_ORDER[current]!;
    low.querySelector('.browse span')!.textContent = cards[current]!.getAttribute('aria-label');
  }
  show(current);
  low.querySelectorAll<HTMLButtonElement>('.browse button').forEach((b,i)=>b.onclick=()=>show(current+(i?1:-1)));
  rail.onkeydown=e=>{
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault(); show(current+(e.key==='ArrowRight'?1:-1)); cards[current]!.focus({preventScroll:true});
  };
  let origin:PointerEvent | undefined;
  rail.onpointerdown=e=>{
    if(locked || !e.isPrimary || e.button!==0) return;
    origin=e; dragged=false;
    (e.target as Element).closest('button')?.setPointerCapture(e.pointerId);
  };
  rail.onpointermove=e=>{
    if(origin?.pointerId===e.pointerId && Math.hypot(e.clientX-origin.clientX,e.clientY-origin.clientY)>9) dragged=true;
  };
  rail.onpointercancel=()=>{origin=undefined;dragged=true;};
  rail.onpointerup=e=>{
    if(origin?.pointerId!==e.pointerId) return;
    const dx=e.clientX-origin.clientX,dy=e.clientY-origin.clientY;
    origin=undefined;
    if(Math.hypot(dx,dy)>9) dragged=true;
    if(Math.abs(dx)>32 && Math.abs(dx)>Math.abs(dy)) show(current+(dx<0?1:-1));
  };
  rail.onclick=async e=>{
    const card=(e.target as Element).closest('button');
    if(!card || locked || (dragged && e.detail)) return;
    e.stopPropagation();
    const side=cards.indexOf(card)!==current;
    show(cards.indexOf(card)); locked=true;
    rail.classList.add('choosing');
    if(!reduce.matches){
      if(side) await new Promise(r=>setTimeout(r,260));
      rail.classList.add('goal-turning');
      await new Promise(r=>setTimeout(r,680));
    }
    if(rail.isConnected && location.hash==='#new') select(KIND_ORDER[current]!);
  };
}
