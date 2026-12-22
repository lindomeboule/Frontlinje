// Regions: a nation that owns every province of one gets more goods and money from all of them, for as long as it holds them all.
import type { NationId, Province } from './types';

type Land = Pick<Province, 'owner' | 'region'>;

/** percent more from a region of this many provinces when one nation holds it: the more there is to take the more it gives, from 15 to 30 */
export const regionPercent = (size: number): number => Math.max(15, Math.min(30, Math.floor((size * 5) / 4)));

export interface RegionStanding {
  region: number;
  size: number;
  /** provinces of it each nation has */
  owned: Map<NationId, number>;
  /** the nation that has them all, or null */
  holder: NationId | null;
  /** percent more for whoever holds it */
  percent: number;
}

/** How every region stands; a map without regions has none. */
export function regionStandings(provinces: readonly Land[]): Map<number, RegionStanding> {
  const out = new Map<number, RegionStanding>();
  for (const p of provinces) {
    if (p.region === undefined) continue;
    let r = out.get(p.region);
    if (!r) out.set(p.region, (r = { region: p.region, size: 0, owned: new Map(), holder: null, percent: 0 }));
    r.size++;
    r.owned.set(p.owner, (r.owned.get(p.owner) ?? 0) + 1);
  }
  for (const r of out.values()) {
    r.percent = regionPercent(r.size);
    if (r.owned.size === 1) r.holder = [...r.owned.keys()][0];
  }
  return out;
}

/** percent more each province yields because its whole region has one owner, by province */
export function regionBonuses(provinces: readonly Land[]): number[] {
  const standings = regionStandings(provinces);
  return provinces.map((p) => {
    const r = p.region === undefined ? undefined : standings.get(p.region);
    return r && r.holder !== null ? r.percent : 0;
  });
}
