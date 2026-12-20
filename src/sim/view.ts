import { UNIT_HP } from './balance';
import { dailyYield } from './economy';
import { armySpeed } from './movement';
import { noUnits, STOCK_KEYS, UNIT_TYPES, unitCount, type Stock, type UnitType, type ArmyId, type GameEvent, type GameState, type NationId, type Province, type ProvinceId } from './types';

export interface ProvinceView extends Omit<Province, 'morale'> {
  /** null when the province is out of sight */
  morale: number | null;
  visible: boolean;
}

export interface ArmyView {
  id: ArmyId;
  owner: NationId;
  units: number;
  /** units of each type */
  composition: Record<UnitType, number>;
  /** metres per step on an ordinary road */
  speedM: number;
  at: ProvinceId;
  path: ProvinceId[];
  progressM: number;
  inBattle: boolean;
}

export interface NationSummary {
  id: NationId;
  name: string;
  color: string;
  capital: ProvinceId;
  alive: boolean;
  isHuman: boolean;
  provinces: number;
}

function zeroStock(): Stock {
  return { food: 0, wood: 0, iron: 0, coal: 0, oil: 0, money: 0 };
}

export interface NationView {
  tick: number;
  me: NationId;
  width: number;
  height: number;
  winner: NationId | null;
  /** what this nation has in store */
  stock: Stock;
  /** what its provinces yield per day at their present morale, before the units have eaten */
  income: Stock;
  /** food its units eat per day */
  upkeep: number;
  nations: NationSummary[];
  provinces: ProvinceView[];
  armies: ArmyView[];
  events: GameEvent[];
}

/**
 * What one nation is allowed to know. The interface and the AI read only this, never the
 * full state; on a server this is what gets sent to that player.
 */
export function viewFor(state: GameState, nation: NationId): NationView {
  const visible = new Array<boolean>(state.provinces.length).fill(false);
  for (const p of state.provinces)
    if (p.owner === nation) {
      visible[p.id] = true;
      for (const e of p.neighbors) visible[e.to] = true;
    }
  for (const a of state.armies)
    if (a.owner === nation) {
      visible[a.at] = true;
      if (a.path.length) visible[a.path[0]] = true;
    }

  const owned = new Array<number>(state.nations.length).fill(0);
  for (const p of state.provinces) if (owned[p.owner] !== undefined) owned[p.owner]++;

  const sees = (e: GameEvent): boolean => {
    if (e.type === 'eliminated' || e.type === 'victory') return true;
    if (e.type === 'battle') return e.nations.includes(nation) || visible[e.province];
    if (e.type === 'starving') return e.nation === nation;
    if (e.type === 'built' || e.type === 'recruited') return e.nation === nation;
    if (e.nation === nation || visible[e.province]) return true;
    return e.type === 'conquered' && e.from === nation;
  };

  const self = state.nations[nation];
  const stock = zeroStock();
  if (self) for (const k of STOCK_KEYS) stock[k] = self.stock[k];
  const income = zeroStock();
  let upkeep = 0;
  for (const p of state.provinces)
    if (p.owner === nation) {
      const [amount, money] = dailyYield(p);
      income[p.resource] += amount;
      income.money += money;
    }
  for (const a of state.armies) if (a.owner === nation) upkeep += unitCount(a);
  const composition = (hp: Record<UnitType, number>) => {
    const c = noUnits();
    for (const t of UNIT_TYPES) c[t] = Math.ceil(hp[t] / UNIT_HP);
    return c;
  };

  return {
    tick: state.tick,
    stock,
    income,
    upkeep,
    me: nation,
    width: state.width,
    height: state.height,
    winner: state.winner,
    nations: state.nations.map((n) => ({
      id: n.id,
      name: n.name,
      color: n.color,
      capital: n.capital,
      alive: n.alive,
      isHuman: n.isHuman,
      provinces: owned[n.id],
    })),
    provinces: state.provinces.map((p) => ({
      ...p,
      center: [p.center[0], p.center[1]],
      polygon: p.polygon.map(([x, y]) => [x, y] as [number, number]),
      neighbors: p.neighbors.map((e) => ({ ...e })),
      morale: visible[p.id] ? p.morale : null,
      buildings: visible[p.id] ? [...p.buildings] : [],
      construction: p.owner === nation && p.construction ? { ...p.construction } : null,
      recruiting: p.owner === nation && p.recruiting ? { ...p.recruiting } : null,
      visible: visible[p.id],
    })),
    armies: state.armies
      .filter((a) => a.owner === nation || visible[a.at] || (a.path.length > 0 && visible[a.path[0]]))
      .map((a) => ({
        id: a.id,
        owner: a.owner,
        units: unitCount(a),
        composition: composition(a.hp),
        speedM: armySpeed(a),
        at: a.at,
        path: a.owner === nation ? [...a.path] : a.path.slice(0, 1),
        progressM: a.progressM,
        inBattle: a.inBattle,
      })),
    events: state.events.filter(sees).map((e) => (e.type === 'battle' ? { ...e, nations: [...e.nations] } : { ...e })),
  };
}
