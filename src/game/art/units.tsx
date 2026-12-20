import type { UnitType } from '../../sim/types';
import { circle, drawShapes, ellipse, type Shape } from './shapes';

export type FigureType = UnitType | 'unknown';

const BASE: Shape = { d: ellipse(32, 59, 21, 3), fill: 'shadow', w: 0 };

/** Tin-soldier figures in a 64×64 box, facing right. Data, so a canvas layer can reuse the same paths. */
export const ART_UNIT_PATHS: Record<FigureType, Shape[]> = {
  infantry: [
    BASE,
    { d: 'M26 41L25 57H31L32 45L34 57H40L38 41Z', fill: 'tintDark' }, // trousers and boots
    { d: 'M24 24Q32 19 40 24L41 43H23Z', fill: 'tint' }, // greatcoat
    { d: 'M23 36H41', line: true, w: 1.2 }, // belt
    { d: 'M30 24L32 36L34 24', line: true, w: 1 }, // coat front
    { d: 'M41 27L46 31', line: true, w: 2.4 }, // arm
    { d: 'M45 6H47.4V50H45Z', fill: 'wood', w: 1 }, // rifle
    { d: 'M44 5L46.2 1L48.4 5Z', fill: 'metal', w: 1 }, // bayonet
    { d: circle(32, 16, 5.2), fill: 'skin' }, // head
    { d: 'M26 14Q32 6 38 14Z', fill: 'tintDark' }, // cap
    { d: 'M36.5 14H42', line: true, w: 1.8 }, // peak
    { d: 'M20 27H25V41H20Z', fill: 'wood', w: 1 }, // pack
  ],
  cavalry: [
    BASE,
    { d: 'M17 42L16 57H20L21 46M41 46L42 57H46L45 42', fill: 'woodDark', w: 1.3 }, // legs
    { d: 'M22 47L23 57H27L27 47M35 47L37 57H41L40 47', fill: 'wood', w: 1.3 }, // legs front row
    { d: ellipse(32, 38, 15, 8), fill: 'wood' }, // horse body
    { d: 'M43 36L50 22L56 24L53 33L47 42Z', fill: 'wood' }, // neck
    { d: 'M50 22L58 25L57 30L52 28Z', fill: 'wood' }, // head
    { d: 'M17 33Q10 32 11 44', line: true, w: 1.8 }, // tail
    { d: 'M26 26Q32 22 38 26L37 36H27Z', fill: 'tint' }, // rider
    { d: circle(32, 20, 4.2), fill: 'skin' },
    { d: 'M27.4 18.4Q32 12 36.6 18.4Z', fill: 'tintDark' },
    { d: 'M37 28L47 14', line: true, w: 1.2 }, // sabre
    { d: 'M50 24L53 21', line: true, w: 1.2 }, // rein
  ],
  artillery: [
    BASE,
    { d: 'M10 56L30 44L33 47L13 58Z', fill: 'woodDark', w: 1.2 }, // trail
    { d: circle(30, 46, 11), fill: 'wood' }, // wheel
    { d: circle(30, 46, 2.6), fill: 'metal', w: 1 },
    { d: 'M30 35V57M19 46H41M22 38L38 54M38 38L22 54', line: true, w: 0.9 }, // spokes
    { d: 'M30 34L56 25L58 30L32 40Z', fill: 'metalDark' }, // barrel
    { d: 'M56 24L60 24.5L59.4 30.5L58 30Z', fill: 'metal', w: 1.2 }, // muzzle
    { d: 'M27 24H35L36 40H26Z', fill: 'tint' }, // shield
    { d: 'M28 28H34', line: true, w: 1 },
    { d: circle(16, 51, 3.2), fill: 'woodDark', w: 1.2 }, // ammunition box foot
  ],
  armored: [
    BASE,
    { d: 'M8 36L12 28H44L50 36L56 38V50H8Z', fill: 'tint' }, // hull
    { d: 'M14 28L18 20H38L42 28Z', fill: 'tintDark' }, // turret
    { d: 'M38 22L60 18L60.8 21.4L39 26Z', fill: 'metalDark' }, // gun
    { d: 'M18 32H48', line: true, w: 1 }, // plate seam
    { d: 'M22 23H30V27H22Z', fill: 'paper', w: 1 }, // hatch
    { d: circle(17, 51, 6.4), fill: 'coal' },
    { d: circle(32, 52, 5.4), fill: 'coal' },
    { d: circle(46, 51, 6.4), fill: 'coal' },
    { d: circle(17, 51, 2), fill: 'metal', w: 0.8 },
    { d: circle(46, 51, 2), fill: 'metal', w: 0.8 },
    { d: 'M8 42H56', line: true, w: 0.9 },
  ],
  // far enemy armies: no type known, so a plain pawn
  unknown: [
    BASE,
    { d: 'M20 56Q22 36 32 28Q42 36 44 56Z', fill: 'tint' },
    { d: 'M23 50H41', line: true, w: 1.1 },
    { d: circle(32, 19, 8), fill: 'tintLight' },
    { d: 'M29 17Q32 14 35 17', line: true, w: 1, },
  ],
};

export function UnitFigure({ type, tint, size, muted }: { type: FigureType; tint: string; size: number; muted?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={type === 'unknown' ? 'army' : type} data-muted={muted ? 'true' : undefined}>
      <g>{drawShapes(ART_UNIT_PATHS[type], { tint, muted })}</g>
    </svg>
  );
}

/** the figure's drawing as a <g> for use inside a bigger svg (a piece on the map) */
export function UnitGlyph({ type, tint, muted }: { type: FigureType; tint: string; muted?: boolean }) {
  return <g data-muted={muted ? 'true' : undefined}>{drawShapes(ART_UNIT_PATHS[type], { tint, muted })}</g>;
}
