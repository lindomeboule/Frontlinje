import { memo, useMemo } from 'react';
import { FACTORY_BONUS } from '../../sim/balance';
import { INK, PAPER } from '../art/palette';
import { buildingSprite, goodsSprite, spriteUrl } from '../art/sprites';
import { kmPerPxOfBucket, lodFor } from './lod';
import { BUILDING_PX, closeBoost, markSlots, type ProvinceMark } from './marks';
import { goodsPx, type MapMode } from './relations';
import type { Box } from './TownLayer';

/** buildings wait until the view is this close (km per px): a province is then a good fifty pixels across */
const BUILDINGS_KM_PER_PX = 2.6;
/** goods icons are smaller and show a little earlier; in goods mode they show at every level that has icons at all */
const GOODS_KM_PER_PX = 3.4;
/** a typical province, km across: marks shrink with the province on screen, so far out they do not cover their neighbours */
const PROVINCE_KM = 140;

const dpr = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);

/**
 * Goods icons, buildings and buildings under construction by each province's capital, as sprites of a fixed screen size.
 * At world zoom nothing but a ring round each fortress is drawn, so the far-out map stays light.
 * Like the towns, it redraws when the zoom moves a quarter of an octave (`bucket`) and draws only what is inside `cull`.
 */
export const ProvinceMarks = memo(function ProvinceMarks({
  marks,
  bucket,
  cull,
  mode,
}: {
  marks: ProvinceMark[];
  bucket: number;
  cull: Box | null;
  mode: MapMode;
}) {
  const kmPerPx = kmPerPxOfBucket(bucket);
  const lod = lodFor(kmPerPx);
  const showGoods = lod.goods && (mode === 'goods' || kmPerPx <= GOODS_KM_PER_PX);
  const showBuildings = kmPerPx <= BUILDINGS_KM_PER_PX;
  // 1 once a province is 60 px across, smaller far out, a little larger when very close
  const boost = Math.max(0.4, Math.min(1, PROVINCE_KM / kmPerPx / 60)) * closeBoost(kmPerPx);
  const gpx = goodsPx(mode) * boost;
  const bpx = BUILDING_PX * boost;

  const out = useMemo(() => {
    const ratio = dpr();
    const pad = 130 * kmPerPx;
    const inView = (m: ProvinceMark) => !cull || (m.x >= cull.x0 - pad && m.x <= cull.x1 + pad && m.y >= cull.y0 - pad && m.y <= cull.y1 + pad);
    const items: JSX.Element[] = [];
    let rings = '';
    const r = 6 * kmPerPx;
    for (const m of marks) {
      if (!inView(m)) continue;
      if (!showBuildings) {
        if (m.buildings.includes('fortress')) rings += `M${m.x - r} ${m.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
        continue;
      }
      if (!showGoods && !m.buildings.length && !m.construction) continue;
      const s = markSlots([0, 0], m.buildings, !!m.construction);
      const at = (slot: [number, number], px: number) => ({ x: m.x + (slot[0] * boost - px / 2) * kmPerPx, y: m.y + (slot[1] * boost - px) * kmPerPx, w: px * kmPerPx });
      if (showGoods) {
        const g = at(s.goods, gpx);
        items.push(<image key={`g${m.id}`} href={spriteUrl(goodsSprite(m.resource), gpx, ratio)} x={g.x} y={g.y} width={g.w} height={g.w} />);
        if (m.factory)
          items.push(
            <text key={`f${m.id}`} x={m.x + s.goods[0] * boost * kmPerPx} y={g.y - 2 * kmPerPx} fontSize={9.5 * boost * kmPerPx} fontWeight={700} textAnchor="middle" fill={INK} stroke={PAPER} strokeWidth={2.6 * kmPerPx} strokeLinejoin="round" paintOrder="stroke" className="font-body">
              +{FACTORY_BONUS}%
            </text>,
          );
      }
      m.buildings.forEach((b, i) => {
        const p = at(s.buildings[i], bpx);
        items.push(<image key={`b${m.id}${b}`} href={spriteUrl(buildingSprite(b, false), bpx, ratio)} x={p.x} y={p.y} width={p.w} height={p.w} />);
      });
      if (m.construction && s.construction) {
        const p = at(s.construction, bpx);
        const bw = 20 * boost * kmPerPx, bh = 3.4 * kmPerPx, bx = p.x + (p.w - bw) / 2, by = p.y + p.w - 7 * boost * kmPerPx;
        items.push(
          <g key={`c${m.id}`}>
            <image href={spriteUrl(buildingSprite(m.construction.building, true), bpx, ratio)} x={p.x} y={p.y} width={p.w} height={p.w} />
            <rect x={bx} y={by} width={bw} height={bh} rx={bh / 2} fill="#fff" fillOpacity={0.85} stroke="#4a4742" strokeWidth={0.7} vectorEffect="non-scaling-stroke" />
            <rect x={bx} y={by} width={Math.max(bh, bw * m.construction.progress)} height={bh} rx={bh / 2} fill="#e2b04f" />
          </g>,
        );
      }
    }
    return { items, rings };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, bucket, cull, showGoods, showBuildings, gpx, bpx]);

  return (
    <g className="province-marks" pointerEvents="none">
      {out.rings && <path d={out.rings} fill="none" stroke="#4a4742" strokeWidth={2.6} vectorEffect="non-scaling-stroke" />}
      {out.items}
    </g>
  );
});
