// A country's outline as a small picture, for lists.
import { useMemo } from 'react';
import { layoutOf, type MapId } from '../../world/scenarios';
import { WORLD } from '../../world/world';

const W = 64, H = 44;
const cache = new Map<string, string>();

/** the svg path of a country's land, fitted into the picture; land far from the main part (overseas) falls outside it */
export function shapePath(nation: number, map?: MapId): string {
  const key = `${map ?? ''}/${nation}`, kept = cache.get(key);
  if (kept !== undefined) return kept;
  const { owners } = layoutOf(map), own = WORLD.provinces.filter((p) => owners[p.id] === nation);
  if (!own.length) return '';
  // the main part: the largest group of provinces joined by land
  const seen = new Set<number>();
  let main: typeof own = [], most = -1;
  for (const p of own) {
    if (seen.has(p.id)) continue;
    const part = [p];
    seen.add(p.id);
    for (let i = 0; i < part.length; i++) for (const l of part[i].links) if (!l.sea && owners[l.to] === nation && !seen.has(l.to)) (seen.add(l.to), part.push(WORLD.provinces[l.to]));
    const area = part.reduce((s, q) => s + q.areaKm2, 0);
    if (area > most) (most = area), (main = part);
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of main) for (const poly of p.shape) for (const [x, y] of poly[0]) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  const k = Math.min((W - 4) / (x1 - x0), (H - 4) / (y1 - y0)), dx = W / 2 - (k * (x0 + x1)) / 2, dy = H / 2 - (k * (y0 + y1)) / 2;
  let d = '';
  for (const p of own)
    for (const poly of p.shape) {
      let last = '', n = 0, part = '';
      for (const [x, y] of poly[0]) {
        // corners closer than half a pixel are one
        const at = `${Math.round((x * k + dx) * 2) / 2} ${Math.round((y * k + dy) * 2) / 2}`;
        if (at !== last) (part += `${n++ ? 'L' : 'M'}${at}`), (last = at);
      }
      if (n > 2) d += `${part}Z`;
    }
  cache.set(key, d);
  return d;
}

export function CountryShape({ nation, map, color, width = W }: { nation: number; map?: MapId; color: string; width?: number }) {
  const d = useMemo(() => shapePath(nation, map), [nation, map]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={width} height={(width * H) / W} className="shrink-0 overflow-hidden rounded-sm bg-[#a9c4cf]/60" aria-hidden>
      <path d={d} fill={color} stroke="#2a1d12" strokeOpacity={0.45} strokeWidth={0.5} strokeLinejoin="round" />
    </svg>
  );
}
