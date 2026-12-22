import type { Province } from '../sim/types';
import type { NationView, ProvinceView } from '../sim/view';

/** A province as sent over the wire: the fixed geometry is left out, the client already has it. */
export type CompactProvince = Omit<ProvinceView, 'name' | 'center' | 'polygon' | 'neighbors' | 'sails'>;

export type CompactView = Omit<NationView, 'provinces'> & { provinces: CompactProvince[] };

/** Drops the per-province data that never changes within a world (name, center, polygon, neighbors, sailing reach). */
export function compactView(v: NationView): CompactView {
  return {
    ...v,
    provinces: v.provinces.map(({ name: _name, center: _center, polygon: _polygon, neighbors: _neighbors, sails: _sails, ...rest }) => rest),
  };
}

/** Puts the fixed geometry back from `base`, the provinces of any game of the same world. */
export function expandView(c: CompactView, base: Province[]): NationView {
  return {
    ...c,
    provinces: c.provinces.map((p) => {
      const b = base[p.id];
      return {
        ...p,
        name: b.name,
        center: [b.center[0], b.center[1]],
        polygon: b.polygon.map(([x, y]) => [x, y] as [number, number]),
        neighbors: b.neighbors.map((e) => ({ ...e })),
        ...(b.sails ? { sails: [...b.sails] } : {}),
      };
    }),
  };
}
