import type { Resource } from '../../sim/types';
import { drawShapes, ellipse, type Shape } from './shapes';

export type GoodKind = Resource | 'money';

const circ = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** Goods icons in a 64×64 box. Own colours: a good looks the same whichever nation owns the province. */
export const ART_GOODS_PATHS: Record<GoodKind, Shape[]> = {
  food: [
    { d: ellipse(32, 58, 18, 3), fill: 'shadow', w: 0 },
    { d: 'M24 56L32 30L40 56Z', fill: 'straw' }, // sheaf body
    { d: 'M32 30L19 8M32 30L26 4M32 30L32 2M32 30L38 4M32 30L45 8', line: true, w: 1.8 }, // stalks
    { d: 'M19 8l-3 5M26 4l-3 6M32 2l-2 6M38 4l2 6M45 8l3 5', line: true, w: 1.6 }, // ears
    { d: 'M22 44H42', line: true, w: 2.6 }, // band
  ],
  wood: [
    { d: ellipse(32, 56, 24, 3.4), fill: 'shadow', w: 0 },
    { d: 'M6 44H50V54H6Z', fill: 'wood' }, // log, bottom
    { d: 'M10 30H54V40H10Z', fill: 'woodDark' }, // log, top
    { d: circ(6, 49, 5), fill: 'straw', w: 1.3 }, // cut ends
    { d: circ(54, 35, 5), fill: 'straw', w: 1.3 },
    { d: circ(6, 49, 2), fill: 'wood', w: 0.8 },
    { d: circ(54, 35, 2), fill: 'wood', w: 0.8 },
    { d: 'M14 46H44M18 33H48', line: true, w: 0.7 }, // bark lines
  ],
  iron: [
    { d: ellipse(32, 57, 24, 3.4), fill: 'shadow', w: 0 },
    { d: 'M8 54L14 42H50L56 54Z', fill: 'metalDark' }, // lower bar
    { d: 'M14 42L20 30H44L50 42Z', fill: 'metal' }, // upper bar
    { d: 'M20 30L26 20H38L44 30Z', fill: 'metal' },
    { d: 'M24 24H34M18 34H30', line: true, w: 1, }, // glints
  ],
  coal: [
    { d: ellipse(32, 57, 24, 3.4), fill: 'shadow', w: 0 },
    { d: 'M6 56Q10 36 22 32Q28 14 40 24Q54 26 58 56Z', fill: 'coal' }, // heap
    { d: 'M20 46l5-5 5 4-4 6zM36 40l5-3 4 5-5 3zM30 52l4-3 3 4z', fill: 'metalDark', w: 0.9 }, // lumps
    { d: 'M30 28l3-2', line: true, w: 1.2 },
  ],
  oil: [
    { d: ellipse(32, 58, 18, 3), fill: 'shadow', w: 0 },
    { d: 'M16 12Q14 32 16 54Q32 60 48 54Q50 32 48 12Q32 6 16 12Z', fill: 'oil' }, // barrel
    { d: 'M15.5 22Q32 28 48.5 22M15.5 44Q32 50 48.5 44', line: true, w: 1.6 }, // hoops
    { d: 'M16 12Q32 18 48 12', line: true, w: 1.4 },
    { d: circ(32, 33, 4), fill: 'metal', w: 1 }, // bung
    { d: 'M22 16V54', line: true, w: 0.7 },
  ],
  money: [
    { d: ellipse(32, 58, 22, 3), fill: 'shadow', w: 0 },
    { d: 'M10 48V42H34V48Q22 53 10 48Z', fill: 'goldDark' },
    { d: ellipse(22, 42, 12, 4.5), fill: 'gold' },
    { d: 'M24 38V32H48V38Q36 43 24 38Z', fill: 'goldDark' },
    { d: ellipse(36, 32, 12, 4.5), fill: 'gold' },
    { d: 'M18 30V24H42V30Q30 35 18 30Z', fill: 'goldDark' },
    { d: ellipse(30, 24, 12, 4.5), fill: 'gold' },
    { d: 'M28 22.5H32M30 21V26', line: true, w: 1 },
  ],
};

export function GoodsIcon({ good, size }: { good: GoodKind; size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={good}>
      <g>{drawShapes(ART_GOODS_PATHS[good], { tint: '#888888' })}</g>
    </svg>
  );
}

export function GoodsGlyph({ good }: { good: GoodKind }) {
  return <g>{drawShapes(ART_GOODS_PATHS[good], { tint: '#888888' })}</g>;
}
