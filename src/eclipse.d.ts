export interface Look {
  cx: number; cy: number; R: number; glow: number; spread: number; iris: number; blade: number; ticks: number; lit: number;
  flare: number; flood: number; stream: number; moon: number; hueA: number; hueB: number;
}
export const BASE: Look;
export interface Eclipse {
  canvas: HTMLCanvasElement;
  size(w: number, h: number): void;
  draw(look: Look, time: number, pointer?: [number, number], dpr?: number): void;
}
export function eclipse(canvas: HTMLCanvasElement, options?: { threads?: number }): Eclipse;
