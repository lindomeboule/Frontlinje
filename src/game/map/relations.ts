// Friend or foe on the map, as pure data: who stands where to the viewer, and the colours that say so.
import type { NationId, Relation } from '../../sim/types';

/** what the map colours by: nation colours, friend-or-foe washes, or faded nations with big goods icons */
export type MapMode = 'nations' | 'relations' | 'goods';

/** how a nation stands to the viewer */
export type Side = 'self' | 'ally' | 'enemy' | 'neutral';

export const MAP_MODES: MapMode[] = ['nations', 'relations', 'goods'];

export const MAP_MODE_LABEL: Record<MapMode, string> = { nations: 'Nations', relations: 'Friends & foes', goods: 'Goods' };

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

/** the fill of each province: its nation's colour, or in friends & foes mode one of the four washes */
export function provinceFills(mode: MapMode, owners: number[], colors: string[], sides: Side[]): string[] {
  return owners.map((o) => (mode === 'relations' ? SIDE_COLOR[sides[o] ?? 'neutral'] : colors[o]));
}

/** how strongly the land colours show: in goods mode they fade so the icons stand out */
export function nationFillOpacity(mode: MapMode): number {
  return mode === 'goods' ? 0.42 : 1;
}

/** size on screen of a goods icon, px: bigger in goods mode */
export function goodsPx(mode: MapMode): number {
  return mode === 'goods' ? 26 : 17;
}
