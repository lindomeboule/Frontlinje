// How a game is looked back on when it is over: who won, everyone's secret mission, the hardest fighting, and the land day by day.
import { STEPS_PER_DAY } from '../sim/balance';
import type { Mission, NationId, ProvinceId } from '../sim/types';

export interface Finale {
  winner: NationId;
  allies: NationId[];
  /** every player's mission, done or not */
  missions: { nation: NationId; mission: Mission; done: boolean }[];
  /** where the most armies were destroyed */
  fiercest: { province: ProvinceId; armies: number } | null;
  /** who took the most provinces in all */
  conqueror: { nation: NationId; provinces: number } | null;
  /** every change of owner, oldest first: tick, province, new owner, … */
  changes: number[];
}

/** the owners at the end of a day, from those at the start */
export function ownersAt(start: readonly NationId[], changes: readonly number[], day: number): NationId[] {
  const out = [...start], until = day * STEPS_PER_DAY;
  for (let i = 0; i + 2 < changes.length && changes[i] <= until; i += 3) out[changes[i + 1]] = changes[i + 2];
  return out;
}
