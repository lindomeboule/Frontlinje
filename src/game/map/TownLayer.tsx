import { memo, useMemo } from 'react';
import type { World } from '../../world/world';
import { INK, PAPER } from '../art/palette';
import { spriteUrl } from '../art/sprites';
import { capitalAsDot, capitalNamesShown, capitalsAsDots, kmPerPxOfBucket, lodFor, markPx } from './lod';
import { capitalName, coastalProvinces, describeMarks, fitName, layoutNames, townNames, townsOf, TOWN_PX, type Mark, type NameItem, type PlacedMark } from './towns';

/** a box in map km: what is on screen now, with some room round it */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const MAX_NAMES = 200;

/** the screen size of a mark's sprite, px: a little more than the descriptor's size, which is the footprint of the town itself */
const SPRITE_SCALE: Record<Mark['kind'], number> = { town: 2.6, capital: 1.5, nationCapital: 1.7 };
const SPRITE_MAX = 44;
/** below this a sprite is a smudge: the mark is drawn as a dot instead (the world view keeps its nation capitals as sprites) */
const SPRITE_MIN_PX = 11;

const dpr = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);

interface Drawn {
  key: string;
  href: string;
  x: number;
  y: number;
  w: number;
}

/**
 * The picture of the marks: a town, capital or quay sprite standing on the map, the same size on screen at any zoom.
 * Marks too small for a sprite become one path of dots. This is the only place that knows how a mark looks;
 * the descriptors come from `describeMarks` (towns.ts).
 */
function spriteMarks(marks: PlacedMark[], kmPerPx: number, dotsOnly: boolean, provincePx: (id: number) => number): { images: Drawn[]; dots: string } {
  const ratio = dpr();
  const images: Drawn[] = [];
  let dots = '';
  // painter's order: the ones further down the map stand in front
  const sorted = [...marks].sort((a, b) => a.y - b.y);
  sorted.forEach((m, i) => {
    const px = Math.min(SPRITE_MAX, m.size * SPRITE_SCALE[m.kind]);
    // an ordinary capital stays a dot until its province is big enough on screen to carry a sprite; nation capitals keep theirs
    if (dotsOnly || px < SPRITE_MIN_PX || (m.kind === 'capital' && capitalAsDot(provincePx(m.id)))) {
      const r = (m.kind === 'nationCapital' ? 2.2 : 1.4) * kmPerPx;
      const cx = Math.round(m.x * 10) / 10, cy = Math.round(m.y * 10) / 10;
      dots += `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
      return;
    }
    const w = px * kmPerPx;
    // the sprite stands on its bottom edge: its feet a little below the mark's point
    const feet = m.y + w * 0.2;
    if (m.quay) {
      // the harbour is a bigger work than the quay it stands in place of
      const qw = w * (m.quay === 'harbour' ? 0.8 : 0.62);
      images.push({ key: `q${i}`, href: spriteUrl(m.quay, qw / kmPerPx, ratio), x: m.x - w * 0.5 - qw * 0.55, y: feet - qw * 0.9, w: qw });
    }
    images.push({ key: `m${i}`, href: spriteUrl(m.kind === 'town' ? 'town' : 'capital', px, ratio), x: m.x - w / 2, y: feet - w, w });
  });
  return { images, dots };
}

interface NameDraw extends NameItem {
  px: number;
  bold: boolean;
}

/**
 * Capital symbols, quays, names and small towns. The picture of a town comes from `describeMarks` (towns.ts); this layer only
 * decides which are on screen and which names fit, so another picture can be dropped in without touching it.
 * Symbols keep about the same size on screen: they are redrawn when the zoom has moved a quarter of an octave (`bucket`),
 * and only those inside `cull` are drawn once the view is close.
 */
export const TownLayer = memo(function TownLayer({
  world,
  nationCaps,
  bucket,
  cull,
  touch,
  harbours,
}: {
  world: World;
  nationCaps: ReadonlySet<number>;
  bucket: number;
  cull: Box | null;
  /** a phone: far out, even the nation capitals are dots */
  touch?: boolean;
  /** provinces with a harbour the viewer can see: it stands at the capital in the quay's place */
  harbours?: ReadonlySet<number>;
}) {
  const kmPerPx = kmPerPxOfBucket(bucket);
  const lod = lodFor(kmPerPx);
  const coastal = useMemo(() => coastalProvinces(world), [world]);
  const near = kmPerPx <= 10 && cull !== null;
  const inCull = (c: [number, number], pad = 0) => !near || (c[0] >= cull!.x0 - pad && c[0] <= cull!.x1 + pad && c[1] >= cull!.y0 - pad && c[1] <= cull!.y1 + pad);

  const sizePad = 80 * kmPerPx;
  const marks = useMemo(
    () => describeMarks(world, nationCaps, coastal, kmPerPx, (p) => inCull(p.center, sizePad), lod.towns, harbours),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world, nationCaps, coastal, bucket, cull, lod.towns, harbours],
  );
  const dotsOnly = capitalsAsDots(kmPerPx, !!touch);
  const drawn = useMemo(() => spriteMarks(marks, kmPerPx, dotsOnly, (id) => Math.sqrt(world.provinces[id].areaKm2) / kmPerPx), [marks, dotsOnly, world]); // eslint-disable-line react-hooks/exhaustive-deps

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
      // the name goes under the sprite's feet
      const sp = Math.min(SPRITE_MAX, markPx(kmPerPx, nat) * SPRITE_SCALE[nat ? 'nationCapital' : 'capital']);
      const dot = sp < SPRITE_MIN_PX || (!nat && capitalAsDot(provPx)) || capitalsAsDots(kmPerPx, !!touch);
      const half = (dot ? 3 : sp * 0.2) * kmPerPx;
      items.push({ id: p.id, text, x: p.center[0], y: p.center[1] + half + fontPx * 0.7 * kmPerPx, rank: nat ? 0 : 1 + 1e5 / p.areaKm2, px: fontPx, bold: nat });
      if (lod.towns) {
        const spots = townsOf(p), tn = townNames(p.id);
        spots.forEach(([tx, ty], i) => {
          const room = Math.max(6, Math.floor((provPx * 1.2) / (9 * 0.52)));
          const t = fitName(tn[i], room); // whole or not at all
          if (t && inCull([tx, ty])) items.push({ id: 100000 + p.id * 2 + i, text: t, x: tx, y: ty + ((TOWN_PX * 0.5 + 7) * kmPerPx), rank: 1e7 + p.id * 2 + i, px: 9, bold: false });
        });
      }
    }
    return layoutNames(items, kmPerPx, 10.5).slice(0, MAX_NAMES);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, nationCaps, bucket, cull, lod.towns]);

  return (
    <g className="towns" pointerEvents="none">
      {drawn.dots && <path d={drawn.dots} fill="#f3efe4" stroke="#4a4742" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />}
      {drawn.images.map((im) => (
        <image key={im.key} href={im.href} x={im.x} y={im.y} width={im.w} height={im.w} />
      ))}
      {names.length > 0 && (
        <g className="map-names font-body" textAnchor="middle" dominantBaseline="middle" fontStyle="italic">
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
