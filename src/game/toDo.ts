// What waits for the player: provinces that build nothing, armies that stand still, and what is being made. No React.
import {
  BUILDINGS, buildCost, canAfford, levelOf, MAX_LEVEL, opensOn, plannedLevel, STEPS_PER_HOUR,
  type ArmyId, type Building, type NationView, type ProvinceId, type ProvinceView, type Recruit,
} from '../sim';

export interface IdleProvince {
  id: ProvinceId;
  name: string;
  /** there is something to build here that the stores can pay for now */
  ready: boolean;
}
export interface Work {
  id: ProvinceId;
  name: string;
  kind: 'build' | 'recruit';
  building?: Building;
  unit?: Recruit;
  /** the level a building is being raised to */
  level: number;
  hours: number;
}

/** what can be ordered here today: a harbour only where a fleet has water to sail, a level only when its day has come */
const buildable = (view: NationView, p: ProvinceView): { b: Building; level: number }[] =>
  BUILDINGS.map((b) => ({ b, level: plannedLevel(p, b) + 1 })).filter(
    ({ b, level }) => level <= MAX_LEVEL && (b !== 'harbour' || level > 1 || (p.terrain === 'coast' && (p.sails?.length ?? 0) > 0)) && opensOn(view, level) === null,
  );

/** Own provinces that build nothing though they could: those with something to afford first, the capital before the rest. */
export function idleProvinces(view: NationView): IdleProvince[] {
  const capital = view.nations[view.me]?.capital, rows: IdleProvince[] = [];
  for (const p of view.provinces) {
    if (p.owner !== view.me || p.construction) continue;
    const list = buildable(view, p);
    if (list.length) rows.push({ id: p.id, name: p.name, ready: list.some(({ b, level }) => canAfford(view.stock, buildCost(b, level))) });
  }
  return rows.sort((a, b) => Number(b.ready) - Number(a.ready) || Number(b.id === capital) - Number(a.id === capital) || a.name.localeCompare(b.name, 'en'));
}

/** the number on the button: provinces where something can be built and paid for at once */
export const readyCount = (view: NationView): number => idleProvinces(view).filter((r) => r.ready).length;

/** Own armies nothing has been asked of. One that has dug in stands guard on purpose. */
export const idleArmies = (view: NationView): ArmyId[] =>
  view.armies.filter((a) => a.owner === view.me && !a.path.length && !a.inBattle && !a.dugIn && !a.patrol && !a.work && a.bombard === undefined).map((a) => a.id);

/** What the player's provinces are making, the first to be done first. */
export function underWay(view: NationView): Work[] {
  const hours = (done: number) => Math.max(1, Math.ceil((done - view.tick) / STEPS_PER_HOUR));
  return view.provinces
    .filter((p) => p.owner === view.me)
    .flatMap((p): Work[] => [
      ...(p.construction ? [{ id: p.id, name: p.name, kind: 'build' as const, building: p.construction.building, level: levelOf(p, p.construction.building) + 1, hours: hours(p.construction.done) }] : []),
      ...(p.recruiting ? [{ id: p.id, name: p.name, kind: 'recruit' as const, unit: p.recruiting.unit, level: 1, hours: hours(p.recruiting.done) }] : []),
    ])
    .sort((a, b) => a.hours - b.hours || a.id - b.id);
}
