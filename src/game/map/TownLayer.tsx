import { memo, useMemo } from 'react';
import type { World } from '../../world/world';
import { INK, PAPER, PIGMENT } from '../art/palette';
import { capitalNamesShown, kmPerPxOfBucket, lodFor, markPx } from './lod';
import { capitalName, coastalProvinces, describeMarks, fitName, layoutNames, townNames, townsOf, TOWN_PX, type Mark, type NameItem } from './towns';

/** a box in map km: what is on screen now, with some room round it */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const ROOF = '#a4503a';
const MAX_NAMES = 200;

interface Paths {
  body: string;
  roof: string;
  quay: string;
}

/**
 * The vector picture of the marks: small walled towns in ink and paper. This is the only place that knows a shape or a colour;
 * a sprite or canvas renderer takes the same descriptors and replaces this function.
 */
function vectorMarks(marks: Mark[], kmPerPx: number): Record<'town' | 'capital' | 'nationCapital', Paths> {
  const acc = { town: { body: '', roof: '', quay: '' }, capital: { body: '', roof: '', quay: '' }, nationCapital: { body: '', roof: '', quay: '' } };
  for (const m of marks) {
    const s = m.size * kmPerPx;
    const pt = (u: number, v: number) => `${Math.round((m.x + u * s) * 10) / 10} ${Math.round((m.y + (v + 0.15) * s) * 10) / 10}`;
    const poly = (...c: [number, number][]) => 'M' + c.map(([u, v]) => pt(u, v)).join('L') + 'Z';
    const g = acc[m.kind];
    if (m.kind === 'town') {
      g.body += poly([-0.3, 0.3], [-0.3, -0.05], [0.3, -0.05], [0.3, 0.3]);
      g.roof += poly([-0.4, -0.05], [0, -0.45], [0.4, -0.05]);
    } else if (m.kind === 'capital') {
      g.body += poly([-0.5, 0.35], [-0.5, -0.1], [0.15, -0.1], [0.15, 0.35]) + poly([0.15, 0.35], [0.15, -0.35], [0.5, -0.35], [0.5, 0.35]);
      g.roof += poly([-0.58, -0.1], [-0.175, -0.45], [0.23, -0.1]) + poly([0.1, -0.35], [0.325, -0.65], [0.55, -0.35]);
    } else {
      g.body +=
        poly([-0.55, 0.35], [-0.55, -0.05], [0.55, -0.05], [0.55, 0.35]) +
        poly([-0.55, -0.05], [-0.55, -0.4], [-0.25, -0.4], [-0.25, -0.05]) +
        poly([0.25, -0.05], [0.25, -0.4], [0.55, -0.4], [0.55, -0.05]) +
        poly([-0.18, -0.05], [-0.18, -0.5], [0.18, -0.5], [0.18, -0.05]) +
        `M${pt(0, -0.5)}L${pt(0, -0.95)}`;
      g.roof +=
        poly([-0.62, -0.4], [-0.4, -0.7], [-0.18, -0.4]) +
        poly([0.18, -0.4], [0.4, -0.7], [0.62, -0.4]) +
        poly([-0.24, -0.5], [0, -0.78], [0.24, -0.5]) +
        poly([0, -0.95], [0.32, -0.85], [0, -0.75]);
    }
    if (m.quay) g.quay += poly([-0.95, 0.5], [-0.35, 0.5], [-0.35, 0.62], [-0.95, 0.62]) + poly([-0.9, 0.62], [-0.9, 0.78], [-0.84, 0.78], [-0.84, 0.62]);
  }
  return acc;
}

interface NameDraw extends NameItem {
  px: number;
  bold: boolean;
}

/**
 * Capital symbols, quays, names and small towns. The picture of a town comes from `buildMarks` (towns.ts); this layer only
 * decides which are on screen and which names fit, so another picture can be dropped in without touching it.
 * Symbols keep about the same size on screen: they are redrawn when the zoom has moved a quarter of an octave (`bucket`),
 * and only those inside `cull` are drawn once the view is close.
 */
export const TownLayer = memo(function TownLayer({
  world,
  nationCaps,
  bucket,
  cull,
}: {
  world: World;
  nationCaps: ReadonlySet<number>;
  bucket: number;
  cull: Box | null;
}) {
  const kmPerPx = kmPerPxOfBucket(bucket);
  const lod = lodFor(kmPerPx);
  const coastal = useMemo(() => coastalProvinces(world), [world]);
  const near = kmPerPx <= 10 && cull !== null;
  const inCull = (c: [number, number], pad = 0) => !near || (c[0] >= cull!.x0 - pad && c[0] <= cull!.x1 + pad && c[1] >= cull!.y0 - pad && c[1] <= cull!.y1 + pad);

  const sizePad = 80 * kmPerPx;
  const marks = useMemo(
    () => describeMarks(world, nationCaps, coastal, kmPerPx, (p) => inCull(p.center, sizePad), lod.towns),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world, nationCaps, coastal, bucket, cull, lod.towns],
  );
  const paths = useMemo(() => vectorMarks(marks, kmPerPx), [marks]); // eslint-disable-line react-hooks/exhaustive-deps

  const names = useMemo<NameDraw[]>(() => {
    if (!capitalNamesShown(kmPerPx)) return [];
    const fontPx = kmPerPx <= 3.2 ? 12 : 10.5;
    const items: NameDraw[] = [];
    for (const p of world.provinces) {
      if (!inCull(p.center, sizePad * 2)) continue;
      const nat = nationCaps.has(p.id);
      const provPx = Math.sqrt(p.areaKm2) / kmPerPx;
      const text = capitalName(p.name, nat, provPx, kmPerPx);
      if (!text) continue;
      const half = markPx(kmPerPx, nat) * 0.5 * kmPerPx;
      items.push({ id: p.id, text, x: p.center[0], y: p.center[1] + half + fontPx * 0.7 * kmPerPx, rank: nat ? 0 : 1 + 1e5 / p.areaKm2, px: fontPx, bold: nat });
      if (lod.towns) {
        const spots = townsOf(p), tn = townNames(p.id);
        spots.forEach(([tx, ty], i) => {
          const room = Math.max(6, Math.floor((provPx * 1.2) / (9 * 0.52)));
          const t = fitName(tn[i], room);
          if (t && inCull([tx, ty])) items.push({ id: 100000 + p.id * 2 + i, text: t, x: tx, y: ty + ((TOWN_PX * 0.5 + 7) * kmPerPx), rank: 1e7 + p.id * 2 + i, px: 9, bold: false });
        });
      }
    }
    return layoutNames(items, kmPerPx, 10.5).slice(0, MAX_NAMES);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, nationCaps, bucket, cull, lod.towns]);

  const bodyStyle = { fill: PAPER, stroke: INK, strokeWidth: 0.8, vectorEffect: 'non-scaling-stroke' as const, strokeLinejoin: 'round' as const };
  const roofStyle = { fill: ROOF, stroke: INK, strokeWidth: 0.6, vectorEffect: 'non-scaling-stroke' as const, strokeLinejoin: 'round' as const };
  const quayStyle = { fill: PIGMENT.wood, stroke: INK, strokeWidth: 0.6, vectorEffect: 'non-scaling-stroke' as const };
  const groups = [paths.town, paths.capital, paths.nationCapital];
  return (
    <g className="towns" pointerEvents="none">
      {groups.map((g, i) => (
        <g key={i}>
          {g.quay && <path d={g.quay} {...quayStyle} />}
          {g.body && <path d={g.body} {...bodyStyle} />}
          {g.roof && <path d={g.roof} {...roofStyle} />}
        </g>
      ))}
      {names.length > 0 && (
        <g className="font-body" textAnchor="middle" dominantBaseline="middle" fontStyle="italic">
          {names.map((n) => (
            <text
              key={n.id}
              x={n.x}
              y={n.y}
              fontSize={n.px * kmPerPx}
              fontWeight={n.bold ? 700 : 500}
              fill={INK}
              stroke={PAPER}
              strokeOpacity={0.9}
              strokeWidth={n.px * kmPerPx * 0.28}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {n.text}
            </text>
          ))}
        </g>
      )}
    </g>
  );
});
