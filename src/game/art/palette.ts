/** Colours of the war-table map: ink line, paper ground. */
export const INK = '#2b2118';
export const PAPER = '#f1e6c9';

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

/** the same colour with the colour taken out, for muted pieces (no svg filter needed) */
export function grey(c: string): string {
  const x = parseHex(c);
  if (!x) return '#7d766a';
  const l = 0.3 * x[0] + 0.59 * x[1] + 0.11 * x[2];
  return mix(toHex(l, l, l), PAPER, 0.25);
}
