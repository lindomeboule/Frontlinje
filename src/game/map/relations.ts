// Friend or foe on the map, as pure data: who stands where to the viewer, and the colours that say so.
import type { NationId, Relation } from '../../sim/types';
import { NATION_PALETTE } from '../../sim/worldSetup';
import { REGION_OF_PROVINCE, REGION_OF_STATE_PROVINCE, REGIONS } from '../../world/regions';
import { STATES, WORLD } from '../../world/world';

/** what the map colours by: nation colours, friend-or-foe washes, or faded nations with big goods icons */
export type MapMode = 'nations' | 'relations' | 'goods' | 'regions';

/** how a nation stands to the viewer */
export type Side = 'self' | 'ally' | 'enemy' | 'neutral';

export const MAP_MODES: MapMode[] = ['nations', 'relations', 'goods', 'regions'];

export const MAP_MODE_LABEL: Record<MapMode, string> = { nations: 'Nations', relations: 'Friends & foes', goods: 'Goods', regions: 'Regions' };

/** gold: you; blue: allies; red: at war; light grey: everyone else (peace, passage) */
export const SIDE_COLOR: Record<Side, string> = {
  self: '#e2b04f',
  ally: '#5b8fc7',
  enemy: '#c4574a',
  neutral: '#d4d4d0',
};

export function sideOf(viewer: NationId, owner: NationId, relation: Relation | null): Side {
  if (viewer === owner) return 'self';
  return relation === 'alliance' ? 'ally' : relation === 'war' ? 'enemy' : 'neutral';
}

/** the side of every nation, from the relation each one has to the viewer (null for the viewer itself) */
export function nationSides(view: { me: NationId; nations: { relation: Relation | null }[] }): Side[] {
  return view.nations.map((n, id) => sideOf(view.me, id, n.relation));
}

/** a colour for every region, no two neighbours alike */
export const REGION_COLORS: string[] = (() => {
  const near = REGIONS.map(() => new Set<number>());
  for (const [world, regionOf] of [[WORLD, REGION_OF_PROVINCE], [STATES, REGION_OF_STATE_PROVINCE]] as const)
    for (const p of world.provinces)
      for (const l of p.links) {
        const a = regionOf[p.id], b = regionOf[l.to];
        if (a >= 0 && b >= 0 && a !== b) near[a].add(b);
      }
  const color: number[] = [];
  for (const r of REGIONS) {
    const taken = new Set([...near[r.id]].map((o) => color[o]));
    const free = NATION_PALETTE.map((_, k) => (r.id * 3 + k) % NATION_PALETTE.length).find((k) => !taken.has(k));
    color[r.id] = free ?? r.id % NATION_PALETTE.length;
  }
  return color.map((c) => NATION_PALETTE[c]);
})();

/** the fill of each province: its nation's colour, or in friends & foes mode one of the four washes */
export function provinceFills(mode: MapMode, owners: number[], colors: string[], sides: Side[], regions: readonly number[] = REGION_OF_PROVINCE, outside = -1): string[] {
  if (mode === 'regions') return owners.map((o, p) => (regions[p] >= 0 && owners.length === regions.length ? REGION_COLORS[regions[p]] : colors[o]));
  return owners.map((o) => (mode === 'relations' && o !== outside ? SIDE_COLOR[sides[o] ?? 'neutral'] : colors[o]));
}

/** how strongly the land colours show: in goods mode they fade so the icons stand out */
export function nationFillOpacity(mode: MapMode): number {
  return mode === 'goods' ? 0.42 : 1;
}

/** size on screen of a goods icon, px: bigger in goods mode */
export function goodsPx(mode: MapMode): number {
  return mode === 'goods' ? 26 : 17;
}
