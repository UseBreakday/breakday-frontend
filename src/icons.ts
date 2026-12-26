import type { Kind } from './types';

const SHAPES: Record<Kind, string> = {
  rent: '<path d="M4 11.2 12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/><path d="M9.7 20.5v-5.3h4.6v5.3"/>',
  school: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.6v4.6c1.5 1.5 3.4 2.2 5.5 2.2s4-.7 5.5-2.2v-4.6M21.5 9.5v5.5"/>',
  december: '<path d="M4.5 11.5h15V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19zM3.5 7.8h17v3.7h-17zM12 7.8v12.7"/><path d="M12 7.8C10.5 4 6.8 3.2 6.8 5.7c0 1.6 2.2 2.1 5.2 2.1zM12 7.8c1.5-3.8 5.2-4.6 5.2-2.1 0 1.6-2.2 2.1-5.2 2.1z"/>',
  laptop: '<path d="M6 5.5h12A1.5 1.5 0 0 1 19.5 7v8.500h-15V7A1.5 1.5 0 0 1 6 5.500zM2.500 18.500h19"/>',
  other: '<path d="m12 3.800 2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/>',
};
export const badge = (kind: Kind, size = ''): string =>
  `<i class="ico ${kind} ${size}"><svg viewBox="0 0 24 24" aria-hidden="true">${SHAPES[kind]}</svg></i>`;
