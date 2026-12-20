import { UNIT_HP } from './balance';

export type NationId = number;
export type ProvinceId = number;
export type ArmyId = number;
export type Terrain = 'plain' | 'forest' | 'mountain' | 'coast';
export type UnitType = 'infantry' | 'cavalry' | 'artillery' | 'armored';
export type Resource = 'food' | 'wood' | 'iron' | 'coal' | 'oil';
export type Building = 'barracks' | 'factory' | 'fortress' | 'railway';
/** what a nation keeps in store: the five resources and money */
export type Stock = Record<Resource | 'money', number>;

export const UNIT_TYPES: UnitType[] = ['infantry', 'cavalry', 'artillery', 'armored'];
export const RESOURCES: Resource[] = ['food', 'wood', 'iron', 'coal', 'oil'];
export const BUILDINGS: Building[] = ['barracks', 'factory', 'fortress', 'railway'];
export const STOCK_KEYS: (Resource | 'money')[] = [...RESOURCES, 'money'];

export function noUnits(): Record<UnitType, number> {
  return { infantry: 0, cavalry: 0, artillery: 0, armored: 0 };
}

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
  /** what the province yields every day */
  resource: Resource;
  /** finished buildings, in the order of BUILDINGS */
  buildings: Building[];
  /** the building under construction and the tick it is finished */
  construction: { building: Building; done: number } | null;
  /** the unit being recruited and the tick it is ready */
  recruiting: { unit: UnitType; done: number } | null;
}

export interface Nation {
  id: NationId;
  name: string;
  color: string;
  capital: ProvinceId;
  isHuman: boolean;
  alive: boolean;
  stock: Stock;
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
  | { tick: number; type: 'built'; nation: NationId; province: ProvinceId; building: Building }
  | { tick: number; type: 'recruited'; nation: NationId; province: ProvinceId; unit: UnitType }
  | { tick: number; type: 'starving'; nation: NationId; deserted: number }
  | { tick: number; type: 'uprising'; nation: NationId; province: ProvinceId }
  | { tick: number; type: 'eliminated'; nation: NationId }
  | { tick: number; type: 'victory'; nation: NationId };

export interface GameState {
  version: 2;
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
  | { type: 'split'; nation: NationId; army: ArmyId; units: number }
  | { type: 'build'; nation: NationId; province: ProvinceId; building: Building }
  | { type: 'recruit'; nation: NationId; province: ProvinceId; unit: UnitType };

export type OrderResult = { ok: true } | { ok: false; reason: string };

/** Number of units in an army: each started block of UNIT_HP hit points is one unit. */
export function unitCount(army: Pick<Army, 'hp'>): number {
  let n = 0;
  for (const t of UNIT_TYPES) n += Math.ceil(army.hp[t] / UNIT_HP);
  return n;
}
