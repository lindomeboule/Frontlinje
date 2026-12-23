// Rivers: a link between two provinces is `river` when the road between their centres crosses a major river.
// The flag comes from the world data (or, on a generated map, from its own rivers) and sits on both sides.
import { UNIT_HP, UNITS_PER_ENGINEER } from './balance';
import { unitCount, type Army, type GameState, type ProvinceId } from './types';

type Pt = [number, number];

/** which side of the line a→b the point c lies on: 1, -1, or 0 on the line */
function side(a: Pt, b: Pt, c: Pt): number {
  const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

/** True when the segments a–b and c–d cross properly: collinear segments and touching ends do not count. */
export function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = side(a, b, c), d2 = side(a, b, d), d3 = side(c, d, a), d4 = side(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** true when the link a→b exists and its road crosses a river */
export function crossesRiver(state: GameState, a: ProvinceId, b: ProvinceId): boolean {
  const from = state.provinces[a];
  if (!from) return false;
  for (const e of from.neighbors) if (e.to === b) return e.river === true;
  return false;
}

/** An army that carries enough engineers to throw a pontoon bridge: at least one, and ten units covered for each. */
export function bridged(army: Pick<Army, 'hp' | 'hero'>): boolean {
  if (army.hero === 'lindqvist') return true;
  const engineers = Math.ceil(army.hp.engineer / UNIT_HP.engineer);
  return engineers >= 1 && engineers * UNITS_PER_ENGINEER >= unitCount(army);
}
