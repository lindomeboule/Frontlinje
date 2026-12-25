// What is kept of games: how each ended for an account, the curves of its countries day by day, and old reports from spies.
import type { NationId, Stock, UnitType } from '../sim/types';
import type { MapId } from '../world/scenarios';

/** one finished game, as it ended for the account */
export interface FinishedGame {
  code: string;
  name: string;
  map: MapId;
  nation: NationId;
  /** epoch ms, and the game days it lasted */
  ended: number;
  days: number;
  /** among the players */
  place: number;
  players: number;
  points: number;
  won: boolean;
  alive: boolean;
  /** medals it gave, besides those for playing */
  medals: number;
}

export const CURVES = ['points', 'provinces', 'units'] as const;
export type CurveKind = (typeof CURVES)[number];
/** a country's days in a game: day `from` and on, one number for each */
export interface Curve extends Record<CurveKind, number[]> {
  nation: NationId;
  from: number;
}

/** what a spy had found out about a country on a day */
export interface SavedReport {
  day: number;
  nation: NationId;
  stock?: Stock;
  income?: Stock;
  /** its amounts are counted as they are now; without it they are a tenth */
  tens?: true;
  /** units of each kind in all its armies */
  units?: Partial<Record<UnitType, number>>;
}
