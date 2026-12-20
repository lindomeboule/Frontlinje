import type { ReactElement } from 'react';
import { INK, PENCIL, PIGMENT, grey, wash, washDark, washLight } from './palette';

/** One drawn stroke or patch. Colours are roles, so one table serves every nation colour. */
export type Role =
  | 'tint' | 'tintDark' | 'tintLight'
  | 'ink' | 'paper' | 'none' | 'shadow'
  | keyof typeof PIGMENT;

export interface Shape {
  d: string;
  fill?: Role;
  /** stroke width in the 64-unit box; 0 = no outline; default 1.5 */
  w?: number;
  /** stroke only, no fill (lines) */
  line?: boolean;
}

export interface Look {
  tint: string;
  muted?: boolean;
  /** pencil sketch: dashed grey outline, no fill */
  pencil?: boolean;
}

function roleColour(role: Role, look: Look): string {
  let c: string;
  switch (role) {
    case 'tint': c = wash(look.tint); break;
    case 'tintDark': c = washDark(look.tint); break;
    case 'tintLight': c = washLight(look.tint); break;
    case 'ink': c = INK; break;
    case 'paper': c = '#f6eed8'; break;
    case 'none': return 'none';
    case 'shadow': return INK;
    default: c = PIGMENT[role];
  }
  return look.muted ? grey(c) : c;
}

/** Turn a shape table into plain <path> elements. No filters, no gradients: cheap to draw by the thousand. */
export function drawShapes(shapes: Shape[], look: Look, keyPrefix = 's'): ReactElement[] {
  return shapes.map((s, i) => {
    const w = s.w ?? 1.5;
    const stroke = look.pencil ? PENCIL : look.muted ? grey(INK) : INK;
    if (look.pencil) {
      return (
        <path key={`${keyPrefix}${i}`} d={s.d} fill="none" stroke={PENCIL} strokeWidth={Math.max(w, 1)} strokeDasharray="3 2" strokeLinecap="round" strokeLinejoin="round" />
      );
    }
    const role = s.fill ?? 'none';
    if (role === 'shadow') return <path key={`${keyPrefix}${i}`} d={s.d} fill={INK} fillOpacity={0.18} stroke="none" />;
    const filled = !s.line && role !== 'none';
    return (
      <path
        key={`${keyPrefix}${i}`}
        d={s.d}
        fill={filled ? roleColour(role, look) : 'none'}
        stroke={w > 0 ? stroke : 'none'}
        strokeWidth={w > 0 ? w : undefined}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  });
}

/** circle as path data, so every drawing is only <path> */
export const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
export const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
