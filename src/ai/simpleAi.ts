import { UNIT_PAY } from '../sim/upkeep';
import {
  buildCost, canAfford, canRecruit, levelOf, LAND_UNIT_TYPES, pay, SHIP_CAPACITY, UNIT_COST, UNITS_PER_ENGINEER,
  unitsAtLeast, type ArmyView, type Building, type NationView, type Order, type ProvinceId, type ProvinceView, type Stock, type UnitType,
} from '../sim';
import { diplomacyOrders } from './diplomacyAi';
import { marketOrders } from './marketAi';

/** Units the capital always keeps at home. */
export const AI_GARRISON = 3;
/** Smallest army sent out from the capital. */
export const AI_FIELD_ARMY_MIN = 4;
/** Attack when own units x 100 >= defending units x this. */
export const AI_ODDS_PERCENT = 150;

/** Days of food kept in store for every unit before another one is recruited. */
export const AI_FOOD_RESERVE_DAYS = 3;
/** Money left untouched by building, so recruiting can go on. */
export const AI_BUILD_MONEY_FLOOR = 40;
/** another building is put up only when the timber in store keeps those there are for this many days */
export const AI_BUILD_WOOD_DAYS = 20;
/** what a computer nation puts its spare money in, and to what level */
const AI_GROWTH: [Building, number][] = [['works', 1], ['factory', 2], ['barracks', 2], ['trade', 1], ['barracks', 3], ['factory', 3], ['works', 2], ['trade', 2], ['airdefence', 1], ['hospital', 1]];
/** these it raises in the capital only */
const AI_CAPITAL_ONLY: Building[] = ['factory', 'barracks', 'airdefence'];
/** percent of its income a computer nation spends on pay at most */
const AI_PAY_PERCENT = 60;
const AI_UNIT_PREFERENCE: UnitType[] = ['tank', 'armored', 'storm', 'artillery', 'cavalry', 'machinegun', 'infantry'];
/** A nation with this many mountain or forest provinces recruits mountain troops before cavalry and infantry. */
export const AI_MOUNTAIN_PROVINCES = 3;
/** Most ships the AI keeps at its capital. */
export const AI_MAX_SHIPS = 3;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** Own armies show their exact make-up; the land units of one (ships fight no land battle). */
const landOf = (a: ArmyView): number => (a.composition ? sum(LAND_UNIT_TYPES.map((t) => a.composition![t])) : unitsAtLeast(a));
const shipsOf = (a: ArmyView): number => a.composition?.ship ?? 0;
/** An army that can sail all its land units. */
const carries = (a: ArmyView): boolean => shipsOf(a) >= 1 && shipsOf(a) * SHIP_CAPACITY >= landOf(a);

/** True when some own province has a river edge to a province of a nation at war, and the engineers are too few. */
function wantsEngineer(view: NationView, mine: ProvinceView[]): boolean {
  const atWar = (n: number) => n !== view.me && view.nations[n]?.relation === 'war';
  if (!mine.some((p) => p.neighbors.some((e) => e.river && atWar(view.provinces[e.to].owner)))) return false;
  const own = view.armies.filter((a) => a.owner === view.me);
  const engineers = sum(own.map((a) => a.composition?.engineer ?? 0)) + mine.filter((p) => p.recruiting?.unit === 'engineer').length;
  return engineers < Math.ceil(sum(own.map(unitsAtLeast)) / UNITS_PER_ENGINEER);
}

/** Overseas war: the capital is coastal, an enemy coast is within its sails, and no enemy province can be marched to. */
function overseasWar(view: NationView): boolean {
  const capital = view.provinces[view.nations[view.me].capital];
  if (capital.terrain !== 'coast' || !capital.sails?.length) return false;
  const atWar = (n: number) => n !== view.me && view.nations[n]?.relation === 'war';
  if (!capital.sails.some((id) => atWar(view.provinces[id].owner))) return false;
  const dist = hops(view, capital.id, new Set());
  return !view.provinces.some((p) => atWar(p.owner) && dist[p.id] >= 0);
}

/** Ships the capital should still get: enough to carry the biggest field army there, at most AI_MAX_SHIPS. */
function shipsWanted(view: NationView, capital: ProvinceView): number {
  const here = view.armies.filter((a) => a.owner === view.me && a.at === capital.id);
  const have = sum(here.map(shipsOf)) + (capital.recruiting?.unit === 'ship' ? 1 : 0);
  // the biggest field army: a fleet's land units, or what the oldest army could send out above the garrison
  const garrison = here.find((a) => shipsOf(a) === 0);
  const field = Math.max(AI_FIELD_ARMY_MIN, garrison ? landOf(garrison) - AI_GARRISON : 0, ...here.filter((a) => shipsOf(a) > 0).map(landOf));
  return Math.max(0, Math.min(AI_MAX_SHIPS, Math.ceil(field / SHIP_CAPACITY)) - have);
}

/** What to recruit and build: spend on the strongest units it can feed, then on one building. */
function economyOrders(view: NationView, budget: Stock): Order[] {
  const me = view.me;
  const orders: Order[] = [];
  const mine = view.provinces.filter((p) => p.owner === me);
  let mouths = view.upkeep + mine.filter((p) => p.recruiting).length;
  // the armies take at most this share of what comes in, so that there is money left to build and recruit with
  let spare = Math.floor(((view.income.money + view.pay) * AI_PAY_PERCENT) / 100) - view.pay;
  const capital = view.provinces[view.nations[me].capital];
  const overseas = overseasWar(view);
  const ships = overseas ? shipsWanted(view, capital) : 0;
  let engineer = wantsEngineer(view, mine);
  const mountainous = mine.filter((p) => p.terrain === 'mountain' || p.terrain === 'forest').length >= AI_MOUNTAIN_PROVINCES;
  const base: UnitType[] = mountainous
    ? ['tank', 'armored', 'storm', 'artillery', 'mountain', 'cavalry', 'machinegun', 'infantry']
    : AI_UNIT_PREFERENCE;

  for (const p of mine) {
    if (p.recruiting) continue;
    let preference = base;
    if (p === capital && ships > 0 && p.buildings.includes('harbour')) preference = ['ship', ...base];
    else if (engineer && p.buildings.includes('barracks')) {
      preference = ['engineer', ...base];
      engineer = false;
    }
    for (const unit of preference) {
      const cost = UNIT_COST[unit];
      if (!canRecruit(p, unit) || !canAfford(budget, cost)) continue;
      const left = budget.food - (cost.food ?? 0);
      const fed =
        left >= (mouths + 1) * AI_FOOD_RESERVE_DAYS &&
        (view.income.food * 4 >= (mouths + 1) * 5 || left >= (mouths + 1) * AI_FOOD_RESERVE_DAYS * 4);
      if (!fed || (unit !== 'ship' && spare < UNIT_PAY[unit])) continue; // a war overseas needs its ships
      pay(budget, cost);
      mouths++;
      spare -= UNIT_PAY[unit];
      orders.push({ type: 'recruit', nation: me, province: p.id, unit });
      break;
    }
  }

  const wants = (province: typeof capital, building: Building, moneyFactor = 1, top = 1): boolean => {
    const level = levelOf(province, building) + 1;
    if (level > top) return false;
    const cost = buildCost(building, level);
    return (
      province.owner === me &&
      !province.construction &&
      canAfford(budget, cost) &&
      budget.money >= (cost.money ?? 0) * moneyFactor + AI_BUILD_MONEY_FLOOR
    );
  };
  if (wants(capital, 'factory')) orders.push({ type: 'build', nation: me, province: capital.id, building: 'factory' });
  else {
    const barracks = mine.filter((p) => p.buildings.includes('barracks') || p.construction?.building === 'barracks').length;
    const border = mine.find(
      (p) => wants(p, 'barracks') && p.neighbors.some((e) => view.provinces[e.to].owner !== me),
    );

    if (border && barracks < 1 + Math.ceil(mine.length / 6))
      orders.push({ type: 'build', nation: me, province: border.id, building: 'barracks' });
    else if (overseas && wants(capital, 'harbour'))
      orders.push({ type: 'build', nation: me, province: capital.id, building: 'harbour' });
    else if (wants(capital, 'fortress', 2))
      orders.push({ type: 'build', nation: me, province: capital.id, building: 'fortress' });
    else if (view.income.wood > view.needs.wood || view.stock.wood > view.needs.wood * AI_BUILD_WOOD_DAYS) {
      // with money to spare: more goods and money from the land, a level at a time, the capital first
      const next = AI_GROWTH.flatMap(([building, top]) => (AI_CAPITAL_ONLY.includes(building) ? [capital] : [capital, ...mine]).map((p) => ({ p, building, top }))).find(({ p, building, top }) => wants(p, building, AI_CAPITAL_ONLY.includes(building) ? 1 : 3, top)); // what leads to better troops comes before savings
      if (next) orders.push({ type: 'build', nation: me, province: next.p.id, building: next.building });
    }
  }
  return orders;
}

/** Steps (in provinces) from `from` to every province its armies may enter; -1 where they may not go. */
function hops(view: NationView, from: ProvinceId, closed: Set<number>): number[] {
  const open = (p: ProvinceId) => {
    const owner = view.provinces[p].owner;
    return owner === view.me || (view.nations[owner]?.relation !== 'peace' && !closed.has(owner));
  };
  const dist = new Array<number>(view.provinces.length).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let i = 0; i < queue.length; i++)
    for (const e of view.provinces[queue[i]].neighbors)
      if (dist[e.to] === -1 && open(e.to)) {
        dist[e.to] = dist[queue[i]] + 1;
        queue.push(e.to);
      }
  return dist;
}

/** The enemy coast in the army's sailing reach with the fewest visible defenders (ties: lowest id), if the odds are good; else -1. */
function sailTarget(view: NationView, army: ArmyView, enemyUnits: number[], atWar: (n: number) => boolean): ProvinceId {
  const port = view.provinces[army.at];
  if (port.terrain !== 'coast') return -1;
  // a coast out of sight is assumed defended: the nation's visible average per province, at least the garrison every capital keeps
  const assumed = (id: ProvinceId): number => {
    const p = view.provinces[id];
    if (p.visible) return enemyUnits[id];
    const seen = sum(view.armies.filter((a) => a.owner === p.owner).map(unitsAtLeast));
    const land = view.provinces.filter((q) => q.owner === p.owner).length;
    return Math.max(enemyUnits[id], AI_GARRISON, Math.ceil(seen / Math.max(1, land)));
  };
  let target = -1;
  let best = 0;
  for (const id of port.sails ?? []) {
    if (!atWar(view.provinces[id].owner)) continue;
    const defenders = assumed(id);
    if (target === -1 || defenders < best || (defenders === best && id < target)) {
      target = id;
      best = defenders;
    }
  }
  return target !== -1 && landOf(army) * 100 >= best * AI_ODDS_PERCENT ? target : -1;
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
  const budget = { ...view.stock };
  const orders: Order[] = diplomacyOrders(view, budget);
  orders.push(...marketOrders(view, budget));
  orders.push(...economyOrders(view, budget));
  // peace accepted in this same batch already closes that border
  const madePeace = new Set<number>();
  for (const o of orders)
    if (o.type === 'respond' && o.accept) {
      const p = view.proposals.find((x) => x.id === o.proposal);
      if (p && p.kind === 'peace') madePeace.add(p.from);
    }
  const atWar = (n: number) => n !== me && view.nations[n]?.relation === 'war' && !madePeace.has(n);
  const capital = self.capital;

  // visible enemy units standing in, or heading for, each province
  const enemyUnits = new Array<number>(view.provinces.length).fill(0);
  for (const a of view.armies)
    if (atWar(a.owner)) enemyUnits[a.path.length ? a.path[0] : a.at] += unitsAtLeast(a);

  const ready = view.armies
    .filter((a) => a.owner === me && a.path.length === 0 && !a.inBattle)
    .sort((a, b) => a.id - b.id);
  const used = new Set<number>();

  // the garrison is the oldest army standing in the capital; a ship recruited at home joins it, so a fleet may hold it
  const garrison = ready.find((a) => a.at === capital && shipsOf(a) === 0) ?? ready.find((a) => a.at === capital && landOf(a) > 0);
  let garrisonUnits = garrison ? landOf(garrison) : 0;
  if (garrison && shipsOf(garrison) > 0) {
    // it holds ships: send out a landing force of at most ships x capacity with the ships, and leave the rest at home as the garrison
    used.add(garrison.id);
    const land = landOf(garrison);
    if (land >= AI_GARRISON + AI_FIELD_ARMY_MIN) {
      const landing = Math.min(land - AI_GARRISON, shipsOf(garrison) * SHIP_CAPACITY);
      orders.push({ type: 'split', nation: me, army: garrison.id, units: land - landing }); // the home part leaves; the ships stay with the landing force
    }
  } else if (garrison) {
    used.add(garrison.id);
    for (const other of ready) {
      if (other === garrison || other.at !== capital || used.has(other.id)) continue;
      // ships alone always join the garrison; other armies only while it is under strength, and never a fleet
      if (landOf(other) > 0 && (garrisonUnits >= AI_GARRISON || shipsOf(other) > 0)) continue;
      orders.push({ type: 'merge', nation: me, army: other.id, into: garrison.id });
      garrisonUnits += landOf(other);
      used.add(other.id);
    }
    if (unitsAtLeast(garrison) >= AI_GARRISON + AI_FIELD_ARMY_MIN)
      orders.push({ type: 'split', nation: me, army: garrison.id, units: unitsAtLeast(garrison) - AI_GARRISON });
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
    const fromCapital = hops(view, capital, madePeace);
    let nearest: ArmyView | null = null;
    for (const army of ready) {
      if (used.has(army.id) || army.at === capital || fromCapital[army.at] < 0 || landOf(army) === 0) continue;
      if (!nearest || fromCapital[army.at] < fromCapital[nearest.at]) nearest = army;
    }
    if (nearest) {
      orders.push({ type: 'move', nation: me, army: nearest.id, to: capital });
      used.add(nearest.id);
    }
  }

  for (const army of ready) {
    if (used.has(army.id) || landOf(army) === 0) continue; // ships alone cannot march
    // weakest enemy province next door
    let target = -1;
    for (const e of view.provinces[army.at].neighbors) {
      if (!atWar(view.provinces[e.to].owner)) continue;
      if (target === -1 || enemyUnits[e.to] < enemyUnits[target]) target = e.to;
    }
    if (target !== -1) {
      if (landOf(army) * 100 >= enemyUnits[target] * AI_ODDS_PERCENT)
        orders.push({ type: 'move', nation: me, army: army.id, to: target });
      else if (!army.dugIn && !army.work) orders.push({ type: 'entrench', nation: me, army: army.id });
      continue;
    }
    // nothing next door: head for the nearest enemy province it can reach
    const dist = hops(view, army.at, madePeace);
    let goal = -1;
    for (const p of view.provinces)
      if (atWar(p.owner) && dist[p.id] > 0 && (goal === -1 || dist[p.id] < dist[goal])) goal = p.id;
    if (goal !== -1) orders.push({ type: 'move', nation: me, army: army.id, to: goal });
    else if (carries(army)) {
      const to = sailTarget(view, army, enemyUnits, atWar);
      if (to !== -1) orders.push({ type: 'sail', nation: me, army: army.id, to });
    }
  }

  return orders;
}
