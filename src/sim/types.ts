import { UNIT_HP } from './balance';

export type NationId = number;
export type ProvinceId = number;
export type ArmyId = number;
export type Terrain = 'plain' | 'forest' | 'mountain' | 'coast';
export type UnitType = 'infantry';

export const UNIT_TYPES: UnitType[] = ['infantry'];

export interface Edge {
  to: ProvinceId;
  km: number;
}

export interface Province {
  id: ProvinceId;
  name: string;
  /** km, integers */
  center: [number, number];
  polygon: [number, number][];
  neighbors: Edge[];
  terrain: Terrain;
  owner: NationId;
  /** 0–100 */
  morale: number;
}

export interface Nation {
  id: NationId;
  name: string;
  color: string;
  capital: ProvinceId;
  isHuman: boolean;
  alive: boolean;
}

export interface Army {
  id: ArmyId;
  owner: NationId;
  /** total hit points per unit type */
  hp: Record<UnitType, number>;
  /** province it stands in, or last left */
  at: ProvinceId;
  /** remaining provinces to visit; empty = standing still in `at` */
  path: ProvinceId[];
  /** metres covered towards path[0] */
  progressM: number;
  inBattle: boolean;
}

export type GameEvent =
  | { tick: number; type: 'arrived'; nation: NationId; army: ArmyId; province: ProvinceId }
  | { tick: number; type: 'battle'; nations: NationId[]; province: ProvinceId }
  | { tick: number; type: 'armyDestroyed'; nation: NationId; province: ProvinceId }
  | { tick: number; type: 'conquered'; nation: NationId; from: NationId; province: ProvinceId }
  | { tick: number; type: 'eliminated'; nation: NationId }
  | { tick: number; type: 'victory'; nation: NationId };

export interface GameState {
  version: 1;
  seed: number;
  rng: number;
  tick: number;
  /** km */
  width: number;
  height: number;
  provinces: Province[];
  nations: Nation[];
  armies: Army[];
  nextArmyId: number;
  events: GameEvent[];
  winner: NationId | null;
}

export type Order =
  | { type: 'move'; nation: NationId; army: ArmyId; to: ProvinceId }
  | { type: 'halt'; nation: NationId; army: ArmyId }
  | { type: 'merge'; nation: NationId; army: ArmyId; into: ArmyId }
  | { type: 'split'; nation: NationId; army: ArmyId; units: number };

export type OrderResult = { ok: true } | { ok: false; reason: string };

/** Number of units in an army: each started block of UNIT_HP hit points is one unit. */
export function unitCount(army: Pick<Army, 'hp'>): number {
  let n = 0;
  for (const t of UNIT_TYPES) n += Math.ceil(army.hp[t] / UNIT_HP);
  return n;
}
