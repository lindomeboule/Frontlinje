import { memo, useMemo } from 'react';
import type { World } from '../../world/world';
import { INK, PAPER, PIGMENT } from '../art/palette';
import { capitalNamesShown, kmPerPxOfBucket, lodFor, markPx } from './lod';
import { buildMarks, coastalProvinces, fitName, layoutNames, townNames, townsOf, type NameItem } from './towns';

/** a box in map km: what is on screen now, with some room round it */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const ROOF = '#a4503a';
const MAX_NAMES = 200;
const MIN_ROOM = 12;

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

  const sizes = useMemo(() => {
    const province = markPx(kmPerPx, false) * kmPerPx, nation = markPx(kmPerPx, true) * kmPerPx;
    return { province, nation, town: Math.max(province * 0.8, 4.5 * kmPerPx) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket]);

  const marks = useMemo(
    () => buildMarks(world, nationCaps, coastal, sizes, (p) => inCull(p.center, sizes.nation * 2), lod.towns),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world, nationCaps, coastal, sizes, cull, lod.towns],
  );

  const names = useMemo<NameDraw[]>(() => {
    if (!capitalNamesShown(kmPerPx)) return [];
    const fontPx = kmPerPx <= 3.2 ? 12 : 10.5;
    const items: NameDraw[] = [];
    for (const p of world.provinces) {
      if (!inCull(p.center, sizes.nation * 4)) continue;
      const nat = nationCaps.has(p.id);
      const provPx = Math.sqrt(p.areaKm2) / kmPerPx;
      const room = Math.min(nat ? 26 : 22, Math.floor((provPx * 1.6) / (fontPx * 0.52)));
      // a name cut to a few letters says nothing: leave it out until there is room for a real piece of it
      const text = room < MIN_ROOM ? '' : fitName(p.name, room);
      if (!text) continue;
      const half = (nat ? sizes.nation : sizes.province) * 0.5;
      items.push({ id: p.id, text, x: p.center[0], y: p.center[1] + half + fontPx * 0.7 * kmPerPx, rank: nat ? 0 : 1 + 1e5 / p.areaKm2, px: fontPx, bold: nat });
      if (lod.towns) {
        const spots = townsOf(p), tn = townNames(p.id);
        spots.forEach(([tx, ty], i) => {
          const t = fitName(tn[i], Math.max(0, Math.floor((provPx * 1.2) / (9 * 0.52))));
          if (t && inCull([tx, ty])) items.push({ id: 100000 + p.id * 2 + i, text: t, x: tx, y: ty + (sizes.town * 0.5 + 7 * kmPerPx), rank: 1e7 + p.id * 2 + i, px: 9, bold: false });
        });
      }
    }
    return layoutNames(items, kmPerPx, 10.5).slice(0, MAX_NAMES);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, nationCaps, bucket, cull, lod.towns]);

  const bodyStyle = { fill: PAPER, stroke: INK, strokeWidth: 0.8, vectorEffect: 'non-scaling-stroke' as const, strokeLinejoin: 'round' as const };
  const roofStyle = { fill: ROOF, stroke: INK, strokeWidth: 0.6, vectorEffect: 'non-scaling-stroke' as const, strokeLinejoin: 'round' as const };
  const quayStyle = { fill: PIGMENT.wood, stroke: INK, strokeWidth: 0.6, vectorEffect: 'non-scaling-stroke' as const };
  const groups = [marks.town, marks.province, marks.nation];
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
