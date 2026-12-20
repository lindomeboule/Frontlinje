/** Colours of the war-table art: ink line, paper ground, pencil sketch. */
export const INK = '#2b2118';
export const PAPER = '#f1e6c9';
export const PENCIL = '#7d766a';

/** a few fixed pigments, used where a thing has its own colour whatever the nation */
export const PIGMENT = {
  skin: '#e2b98f',
  wood: '#a9763f',
  woodDark: '#7a5230',
  brick: '#b5553a',
  brickDark: '#8c3f2b',
  metal: '#8d949c',
  metalDark: '#5d646c',
  straw: '#d9b648',
  coal: '#3a3633',
  oil: '#3d4a52',
  gold: '#d9a62e',
  goldDark: '#a67a14',
  leaf: '#6f9a4a',
  leafDark: '#4d7a37',
  stone: '#b9b2a2',
  water: '#7fb0b5',
  sky: '#dfe6d0',
  smoke: '#cfc8b8',
} as const;

function parseHex(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function toHex(r: number, g: number, b: number): string {
  const p = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${p(r)}${p(g)}${p(b)}`;
}

/** mix colour `a` toward `b` by `t` (0..1); a colour that is not a hex code is returned unchanged */
export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  if (!x || !y) return a;
  return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}

/** the watercolour version of a nation colour: softened toward paper */
export const wash = (tint: string) => mix(tint, PAPER, 0.3);
export const washDark = (tint: string) => mix(tint, INK, 0.4);
export const washLight = (tint: string) => mix(tint, PAPER, 0.62);

/** the same colour with the colour taken out, for muted pieces (no svg filter needed) */
export function grey(c: string): string {
  const x = parseHex(c);
  if (!x) return PENCIL;
  const l = 0.3 * x[0] + 0.59 * x[1] + 0.11 * x[2];
  return mix(toHex(l, l, l), PAPER, 0.25);
}
