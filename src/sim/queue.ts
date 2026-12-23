// What waits its turn in a province: buildings and units ordered while another is being made. Each is paid for when it is ordered,
// starts by itself when the one before it is done, and is paid back in full when it is taken off the list.
import { MAX_LEVEL, buildCost, canRecruit, levelOf, recruitCost, recruitSteps, workSteps } from './buildings';
import { QUEUE_PLACES } from './balance';
import { STOCK_KEYS, type Building, type GameState, type Nation, type Province, type Stock } from './types';

/** how many may wait in each list of a province, besides the one being made */
export const queuePlaces = (nation: Pick<Nation, 'perks'> | undefined): number => nation?.perks?.queue ?? QUEUE_PLACES;

/** the level a building will have when everything ordered here is done; 0 when it is neither there nor ordered */
export const plannedLevel = (p: Pick<Province, 'buildings' | 'levels' | 'construction' | 'buildQueue'>, b: Building): number =>
  levelOf(p, b) + (p.construction?.building === b ? 1 : 0) + (p.buildQueue ?? []).filter((q) => q.building === b).length;

const giveBack = (nation: Nation | undefined, cost: Partial<Stock>): void => {
  if (nation) for (const k of STOCK_KEYS) nation.stock[k] += cost[k] ?? 0;
};

/** Takes one waiting thing off a list and pays it back; with a building go the higher levels of it that wait behind it. */
export function takeOff(nation: Nation, p: Province, list: 'build' | 'recruit', index: number): boolean {
  if (list === 'recruit') {
    const unit = p.recruitQueue?.[index];
    if (!unit) return false;
    giveBack(nation, recruitCost(unit));
    p.recruitQueue = p.recruitQueue!.filter((_, i) => i !== index);
    if (!p.recruitQueue.length) delete p.recruitQueue;
    return true;
  }
  const gone = p.buildQueue?.[index];
  if (!gone) return false;
  const stays = p.buildQueue!.filter((q, i) => i < index || q.building !== gone.building);
  for (const q of p.buildQueue!) if (!stays.includes(q)) giveBack(nation, buildCost(q.building, q.level));
  if (stays.length) p.buildQueue = stays;
  else delete p.buildQueue;
  return true;
}

/** Starts what is next in a province where nothing is being made. What can no longer be made is paid back and passed over. */
export function startNext(state: GameState, p: Province): void {
  const nation = state.nations[p.owner];
  while (p.buildQueue && !p.construction) {
    const { building, level } = p.buildQueue[0];
    if (p.buildQueue.length > 1) p.buildQueue = p.buildQueue.slice(1);
    else delete p.buildQueue;
    if (levelOf(p, building) >= MAX_LEVEL) giveBack(nation, buildCost(building, level));
    else p.construction = { building, done: state.tick + workSteps(p, building, undefined, nation?.perks?.faster) };
  }
  while (p.recruitQueue && !p.recruiting) {
    const unit = p.recruitQueue[0];
    if (p.recruitQueue.length > 1) p.recruitQueue = p.recruitQueue.slice(1);
    else delete p.recruitQueue;
    if (!canRecruit(p, unit)) giveBack(nation, recruitCost(unit));
    else p.recruiting = { unit, done: state.tick + recruitSteps(p, unit) };
  }
}
