import { PLACE_COLOR, PLACE_SIGN } from '../places';
import { memo, useMemo } from 'react';
import { INK, PAPER } from '../art/palette';
import { buildingSprite, goodsSprite, spriteUrl } from '../art/sprites';
import { kmPerPxOfBucket } from './lod';
import { BUILDING_PX, closeBoost, goodsDrawKind, goodsPlacement, markSlots, marksVisible, rowBuildings, type ProvinceMark } from './marks';
import { goodsPx, type MapMode } from './relations';
import type { Box } from './TownLayer';

/** a typical province, km across: goods shrink with the province on screen, so far out they do not cover their neighbours */
const PROVINCE_KM = 140;
const GOODS_DOT = { food: '#d9b648', wood: '#8a5a2b', iron: '#7d8a96', coal: '#2f2c2a', oil: '#1f3d4a' } as const;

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
  armyCounts,
}: {
  marks: ProvinceMark[];
  bucket: number;
  cull: Box | null;
  mode: MapMode;
  /** armies standing on each province: the marks leave room for the row of pieces */
  armyCounts?: ReadonlyMap<number, number>;
}) {
  const kmPerPx = kmPerPxOfBucket(bucket);
  const vis = marksVisible(kmPerPx, mode);
  const showBuildings = vis.buildings;
  const close = closeBoost(kmPerPx);
  // goods shrink with the province (1 once it is 60 px across); buildings only show close, where that is 1
  const shrink = Math.max(0.4, Math.min(1, PROVINCE_KM / kmPerPx / 60));
  const gpx = goodsPx(mode) * shrink * close;
  const bpx = BUILDING_PX * close;

  const out = useMemo(() => {
    const ratio = dpr();
    const pad = 130 * kmPerPx;
    const inView = (m: ProvinceMark) => !cull || (m.x >= cull.x0 - pad && m.x <= cull.x1 + pad && m.y >= cull.y0 - pad && m.y <= cull.y1 + pad);
    const items: JSX.Element[] = [];
    const inSight = marks.filter(inView);
    // a crowd of goods icons is drawn as dots: sprites for a few, so the view stays smooth
    const goodsKind = goodsDrawKind(vis.goods, inSight.length);
    const sprites = goodsKind === 'sprite';
    let rings = '';
    const dots: Record<string, string> = {};
    const r = 6 * kmPerPx;
    const dr = 2.2 * kmPerPx;
    for (const m of inSight) {
      if (m.place && mode !== 'regions' && kmPerPx <= 5.2)
        items.push(
          <g key={`p${m.id}`} transform={`translate(${m.x + 17 * kmPerPx} ${m.y - 8 * kmPerPx}) scale(${0.32 * kmPerPx})`}>
            <circle r={29} fill={PLACE_COLOR[m.place]} stroke="#e8c26a" strokeWidth={5} />
            <path d={PLACE_SIGN[m.place]} fill="#fff6dc" transform="scale(.86)" />
          </g>,
        );
      if (!showBuildings && m.buildings.includes('fortress')) rings += `M${m.x - r} ${m.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
      if (goodsKind === 'dot') {
        const cx = m.x + 5 * kmPerPx, cy = m.y - 5 * kmPerPx;
        dots[m.resource] = (dots[m.resource] ?? '') + `M${cx - dr} ${cy}a${dr} ${dr} 0 1 0 ${2 * dr} 0a${dr} ${dr} 0 1 0 ${-2 * dr} 0`;
      }
      const wantsBuildings = showBuildings && (rowBuildings(m.buildings).length > 0 || !!m.construction || m.fieldworks);
      if (!sprites && !wantsBuildings) continue;
      const s = markSlots([0, 0], m.buildings, !!m.construction, armyCounts?.get(m.id) ?? 1, m.fieldworks);
      // a sprite stands on its feet, centred on its slot
      const at = (slot: [number, number], px: number, scale: number) => ({ x: m.x + (slot[0] * scale - px / 2) * kmPerPx, y: m.y + (slot[1] * scale - px) * kmPerPx, w: px * kmPerPx });
      if (sprites) {
        // the icon's right edge stays at the left edge of the pieces' row, however small it has grown
        const gp = goodsPlacement(armyCounts?.get(m.id) ?? 1, goodsPx(mode), shrink, close);
        const g = { x: m.x + (gp.x - gp.px / 2) * kmPerPx, y: m.y + (gp.y - gp.px) * kmPerPx, w: gp.px * kmPerPx };
        items.push(<image key={`g${m.id}`} href={spriteUrl(goodsSprite(m.resource), gpx, ratio)} x={g.x} y={g.y} width={g.w} height={g.w} />);
        if (m.gives !== undefined)
          items.push(
            <text key={`f${m.id}`} x={m.x + gp.x * kmPerPx} y={g.y - 2 * kmPerPx} fontSize={9.5 * shrink * close * kmPerPx} fontWeight={700} textAnchor="middle" fill={INK} stroke={PAPER} strokeWidth={2.6 * kmPerPx} strokeLinejoin="round" paintOrder="stroke" className="font-body">
              {m.gives}{m.bonus > 0 && ` (+${m.bonus}%)`}
            </text>,
          );
      }
      if (!wantsBuildings) continue;
      rowBuildings(m.buildings).slice(0, 4).forEach((b, i) => {
        const p = at(s.buildings[i], bpx, close);
        items.push(<image key={`b${m.id}${b}`} href={spriteUrl(buildingSprite(b, false), bpx, ratio)} x={p.x} y={p.y} width={p.w} height={p.w} />);
      });
      if (m.fieldworks && s.fieldworks) {
        const p = at(s.fieldworks, bpx, close);
        items.push(<image key={`w${m.id}`} href={spriteUrl('fieldworks', bpx, ratio)} x={p.x} y={p.y} width={p.w} height={p.w} />);
      }
      if (m.construction && s.construction) {
        const p = at(s.construction, bpx, close);
        const bw = 20 * close * kmPerPx, bh = 3.4 * kmPerPx, bx = p.x + (p.w - bw) / 2, by = p.y + p.w - 7 * close * kmPerPx;
        items.push(
          <g key={`c${m.id}`}>
            <image href={spriteUrl(buildingSprite(m.construction.building, true, m.resource), bpx, ratio)} x={p.x} y={p.y} width={p.w} height={p.w} />
            <rect x={bx} y={by} width={bw} height={bh} rx={bh / 2} fill="#fff" fillOpacity={0.85} stroke="#4a4742" strokeWidth={0.7} vectorEffect="non-scaling-stroke" />
            <rect x={bx} y={by} width={Math.max(bh, bw * m.construction.progress)} height={bh} rx={bh / 2} fill="#e2b04f" />
          </g>,
        );
      }
    }
    for (const [res, d] of Object.entries(dots)) items.push(<path key={`d${res}`} d={d} fill={GOODS_DOT[res as keyof typeof GOODS_DOT]} stroke="#fff" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />);
    return { items, rings };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, bucket, cull, vis.goods, showBuildings, gpx, bpx, armyCounts]);

  return (
    <g className="province-marks" pointerEvents="none">
      {out.rings && <path d={out.rings} fill="none" stroke="#4a4742" strokeWidth={2.6} vectorEffect="non-scaling-stroke" />}
      {out.items}
    </g>
  );
});
