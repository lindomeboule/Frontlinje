import type { Building } from '../../sim/types';
import { PENCIL } from './palette';
import { circle, drawShapes, ellipse, type Shape } from './shapes';

function star(cx: number, cy: number, outer: number, inner: number, points: number): string {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    d += `${i === 0 ? 'M' : 'L'}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  }
  return `${d}Z`;
}

const GROUND: Shape = { d: ellipse(32, 56, 26, 4), fill: 'shadow', w: 0 };

/** Ink-and-watercolour buildings in a 64×64 box. */
export const ART_BUILDING_PATHS: Record<Building, Shape[]> = {
  barracks: [
    GROUND,
    { d: 'M12 54V34H46V54Z', fill: 'stone' }, // walls
    { d: 'M8 36L29 16L50 36Z', fill: 'tint' }, // roof
    { d: 'M14 36L29 22L44 36', line: true, w: 1 },
    { d: 'M25 54V43H33V54Z', fill: 'woodDark', w: 1.2 }, // door
    { d: 'M37 40H43V46H37Z', fill: 'paper', w: 1.1 }, // window
    { d: 'M29 16V3', line: true, w: 1.6 }, // pole
    { d: 'M29 3L42 6.5L29 10.5Z', fill: 'tintDark', w: 1.2 }, // pennant
  ],
  factory: [
    GROUND,
    { d: 'M8 54V30H54V54Z', fill: 'brick' }, // hall
    { d: 'M8 30L8 22L21 30L21 22L34 30L34 22L47 30L47 22L54 30Z', fill: 'brickDark' }, // saw roof
    { d: 'M44 30V8H51V30Z', fill: 'brick' }, // chimney
    { d: 'M43 8H52', line: true, w: 2 },
    { d: 'M47 6Q41 2 46 -1Q51 -4 45 -8', line: true, w: 1.1 }, // smoke curl
    { d: 'M13 36H19V44H13ZM24 36H30V44H24ZM35 36H41V44H35Z', fill: 'paper', w: 1.1 }, // windows
    { d: 'M44 54V42H51V54Z', fill: 'woodDark', w: 1.2 }, // gate
    { d: 'M8 38H54', line: true, w: 0.7 },
  ],
  fortress: [
    { d: star(32, 33, 29, 19, 5), fill: 'leaf', w: 1.7 }, // earthwork
    { d: star(32, 33, 21, 14, 5), fill: 'stone', w: 1.1 }, // inner wall
    { d: circle(32, 34, 7), fill: 'tint' }, // the capital it guards
    { d: 'M32 27V20', line: true, w: 1.3 },
    { d: 'M32 20L39 22L32 24.4Z', fill: 'tintDark', w: 1 },
  ],
  railway: [
    { d: 'M4 50L60 22', line: true, w: 1.7 }, // rails
    { d: 'M6 58L62 30', line: true, w: 1.7 },
    { d: 'M13 46.6L19 58.6M23 41.6L29 53.6M33 36.6L39 48.6M43 31.6L49 43.6M53 26.6L59 38.6', line: true, w: 2.4 }, // cross-ties
    { d: 'M18 18H26V26H18Z', fill: 'metalDark', w: 1.1 }, // buffer stop
    { d: 'M20 14Q22 9 25 11', line: true, w: 1 }, // steam
  ],
};

/** pencil scaffold drawn while a building is under construction */
const SCAFFOLD: Shape[] = [
  { d: 'M6 56V12M58 56V12M6 24H58M6 40H58M6 56L58 24M58 56L6 24', line: true, w: 0.9 },
];

export function BuildingDrawing({
  building,
  tint,
  size,
  stage,
}: {
  building: Building;
  tint: string;
  size: number;
  stage?: 'pencil' | number;
}) {
  const shapes = ART_BUILDING_PATHS[building];
  const done = stage === undefined || (typeof stage === 'number' && stage >= 1);
  const common = { viewBox: '-4 -12 72 76', width: size, height: size, role: 'img' as const, 'aria-label': building };
  if (done) {
    return (
      <svg {...common}>
        <g>{drawShapes(shapes, { tint })}</g>
      </svg>
    );
  }
  const p = stage === 'pencil' ? 0 : Math.max(0, Math.min(1, stage));
  const id = `bld-${building}-${Math.round(p * 100)}`;
  const top = 64 - 76 * p;
  return (
    <svg {...common}>
      <g>{drawShapes(shapes, { tint, pencil: true }, 'p')}</g>
      <g stroke={PENCIL} opacity={0.7}>{drawShapes(SCAFFOLD, { tint, pencil: true }, 'f')}</g>
      {p > 0 && (
        <>
          <clipPath id={id}>
            <rect x={-4} y={top} width={72} height={76} />
          </clipPath>
          <g clipPath={`url(#${id})`}>{drawShapes(shapes, { tint }, 'c')}</g>
        </>
      )}
    </svg>
  );
}

/** the drawing as a <g> in the same 64-unit space, for use inside a bigger svg (scene, map) */
export function BuildingGlyph({ building, tint, pencil }: { building: Building; tint: string; pencil?: boolean }) {
  return <g>{drawShapes(ART_BUILDING_PATHS[building], { tint, pencil })}</g>;
}
