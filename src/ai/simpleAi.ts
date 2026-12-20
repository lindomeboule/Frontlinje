import type { ArmyView, NationView, Order, ProvinceId } from '../sim';

/** Units the capital always keeps at home. */
export const AI_GARRISON = 3;
/** Smallest army sent out from the capital. */
export const AI_FIELD_ARMY_MIN = 4;
/** Attack when own units x 100 >= defending units x this. */
export const AI_ODDS_PERCENT = 150;

/** Steps (in provinces) from `from` to every province. */
function hops(view: NationView, from: ProvinceId): number[] {
  const dist = new Array<number>(view.provinces.length).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let i = 0; i < queue.length; i++)
    for (const e of view.provinces[queue[i]].neighbors)
      if (dist[e.to] === -1) {
        dist[e.to] = dist[queue[i]] + 1;
        queue.push(e.to);
      }
  return dist;
}

/**
 * A simple opponent: hold the capital, send the surplus out, take the weakest neighbouring
 * province when the odds are good, and come home when the capital is threatened.
 * Pure and without randomness: the same view always gives the same orders.
 */
export function decideOrders(view: NationView): Order[] {
  const me = view.me;
  const self = view.nations[me];
  if (!self || !self.alive || view.winner !== null) return [];
  const orders: Order[] = [];
  const capital = self.capital;

  // visible enemy units standing in, or heading for, each province
  const enemyUnits = new Array<number>(view.provinces.length).fill(0);
  for (const a of view.armies)
    if (a.owner !== me) enemyUnits[a.path.length ? a.path[0] : a.at] += a.units;

  const ready = view.armies
    .filter((a) => a.owner === me && a.path.length === 0 && !a.inBattle)
    .sort((a, b) => a.id - b.id);
  const used = new Set<number>();

  // the garrison is the oldest army standing in the capital
  const garrison = ready.find((a) => a.at === capital);
  let garrisonUnits = garrison ? garrison.units : 0;
  if (garrison) {
    used.add(garrison.id);
    for (const other of ready) {
      if (other === garrison || other.at !== capital || garrisonUnits >= AI_GARRISON) continue;
      orders.push({ type: 'merge', nation: me, army: other.id, into: garrison.id });
      garrisonUnits += other.units;
      used.add(other.id);
    }
    if (garrison.units >= AI_GARRISON + AI_FIELD_ARMY_MIN)
      orders.push({ type: 'split', nation: me, army: garrison.id, units: garrison.units - AI_GARRISON });
  }

  // field armies standing together join up
  const leader = new Map<ProvinceId, ArmyView>();
  for (const army of ready) {
    if (used.has(army.id)) continue;
    const first = leader.get(army.at);
    if (!first) {
      leader.set(army.at, army);
      continue;
    }
    orders.push({ type: 'merge', nation: me, army: army.id, into: first.id });
    used.add(army.id);
    used.add(first.id); // acts next time, with its full strength
  }

  // capital in danger: the nearest field army goes home
  let threat = enemyUnits[capital];
  for (const e of view.provinces[capital].neighbors) threat += enemyUnits[e.to];
  if (threat > garrisonUnits) {
    const fromCapital = hops(view, capital);
    let nearest: ArmyView | null = null;
    for (const army of ready) {
      if (used.has(army.id) || army.at === capital) continue;
      if (!nearest || fromCapital[army.at] < fromCapital[nearest.at]) nearest = army;
    }
    if (nearest) {
      orders.push({ type: 'move', nation: me, army: nearest.id, to: capital });
      used.add(nearest.id);
    }
  }

  for (const army of ready) {
    if (used.has(army.id)) continue;
    // weakest enemy province next door
    let target = -1;
    for (const e of view.provinces[army.at].neighbors) {
      if (view.provinces[e.to].owner === me) continue;
      if (target === -1 || enemyUnits[e.to] < enemyUnits[target]) target = e.to;
    }
    if (target !== -1) {
      if (army.units * 100 >= enemyUnits[target] * AI_ODDS_PERCENT)
        orders.push({ type: 'move', nation: me, army: army.id, to: target });
      continue;
    }
    // nothing next door: head for the nearest province that is not ours
    const dist = hops(view, army.at);
    let goal = -1;
    for (const p of view.provinces)
      if (p.owner !== me && dist[p.id] > 0 && (goal === -1 || dist[p.id] < dist[goal])) goal = p.id;
    if (goal !== -1) orders.push({ type: 'move', nation: me, army: army.id, to: goal });
  }

  return orders;
}
