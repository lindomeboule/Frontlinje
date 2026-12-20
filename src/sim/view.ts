import { unitCount, type ArmyId, type GameEvent, type GameState, type NationId, type Province, type ProvinceId } from './types';

export interface ProvinceView extends Omit<Province, 'morale'> {
  /** null when the province is out of sight */
  morale: number | null;
  visible: boolean;
}

export interface ArmyView {
  id: ArmyId;
  owner: NationId;
  units: number;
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

export interface NationView {
  tick: number;
  me: NationId;
  width: number;
  height: number;
  winner: NationId | null;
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
    if (e.nation === nation || visible[e.province]) return true;
    return e.type === 'conquered' && e.from === nation;
  };

  return {
    tick: state.tick,
    me: nation,
    width: state.width,
    height: state.height,
    winner: state.winner,
    nations: state.nations.map((n) => ({ ...n, provinces: owned[n.id] })),
    provinces: state.provinces.map((p) => ({
      ...p,
      center: [p.center[0], p.center[1]],
      polygon: p.polygon.map(([x, y]) => [x, y] as [number, number]),
      neighbors: p.neighbors.map((e) => ({ ...e })),
      morale: visible[p.id] ? p.morale : null,
      visible: visible[p.id],
    })),
    armies: state.armies
      .filter((a) => a.owner === nation || visible[a.at] || (a.path.length > 0 && visible[a.path[0]]))
      .map((a) => ({
        id: a.id,
        owner: a.owner,
        units: unitCount(a),
        at: a.at,
        path: a.owner === nation ? [...a.path] : a.path.slice(0, 1),
        progressM: a.progressM,
        inBattle: a.inBattle,
      })),
    events: state.events.filter(sees).map((e) => (e.type === 'battle' ? { ...e, nations: [...e.nations] } : { ...e })),
  };
}
