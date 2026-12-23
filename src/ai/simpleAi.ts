import {
  SPIES_FROM_DAY, SPY_COST, STEPS_PER_DAY, heroesOut, PROVINCE_HEROES, type HeroId, airfieldRoom, flightKm, planeCount, planesOf, PLANES, recruitCost, unitKeep, isPlane, type PlaneType, type Recruit,
  buildCost, canAfford, canRecruit, levelOf, opensOn, LAND_UNIT_TYPES, pay, SHIP_CAPACITY, UNITS_PER_ENGINEER,
  BOMBARD_KM, unitsAtLeast, WARSHIPS, type ArmyView, type Building, type NationView, type Order, type ProvinceId, type ProvinceView, type Stock, type UnitType,
} from '../sim';
import { diplomacyOrders, isFiller } from './diplomacyAi';
import { marketOrders } from './marketAi';
import { within } from '../sim/sea';
import { layoutOf } from '../world/scenarios';

/** Units the capital always keeps at home. */
export const AI_GARRISON = 3;
/** Smallest army sent out from the capital. */
export const AI_FIELD_ARMY_MIN = 4;
/** fewer than that go home to gather when the capital is this near */
export const AI_GATHER_HOPS = 4;
/** Attack when own units x 100 >= defending units x this. */
export const AI_ODDS_PERCENT = 150;

/** Days of food kept in store for every unit before another one is recruited. */
export const AI_FOOD_RESERVE_DAYS = 3;
/** Money left untouched by building, so recruiting can go on. */
export const AI_BUILD_MONEY_FLOOR = 40;
/** another building is put up only when the timber in store keeps those there are for this many days */
export const AI_BUILD_WOOD_DAYS = 20;
/** what a computer nation puts its spare money in, and to what level */
const AI_GROWTH: [Building, number][] = [['works', 1], ['factory', 2], ['barracks', 2], ['trade', 1], ['barracks', 3], ['factory', 3], ['works', 2], ['trade', 2], ['airfield', 1], ['airfield', 2], ['airfield', 3], ['airdefence', 1], ['hospital', 1]];
/** these it raises in the capital only */
const AI_CAPITAL_ONLY: Building[] = ['factory', 'barracks', 'airdefence', 'harbour', 'airfield'];
/** the planes a computer nation keeps at its capital */
const AI_PLANES: [PlaneType, number][] = [['fighter', 2], ['bomber', 2]];
/** percent of its income a computer nation spends on pay at most */
const AI_PAY_PERCENT = 60;
/** the computer's own countries fill the map, they are not there to win: small armies, plain buildings (one that looks after an absent player's country does its best) */
const AI_FILLER_PAY_PERCENT = 30;
const AI_FILLER_GROWTH = 4;
const AI_UNIT_PREFERENCE: UnitType[] = ['tank', 'armored', 'storm', 'artillery', 'cavalry', 'machinegun', 'infantry'];
/** A nation with this many mountain or forest provinces recruits mountain troops before cavalry and infantry. */
export const AI_MOUNTAIN_PROVINCES = 3;
/** with an enemy coast within its reach by sea, a computer nation raises its harbour too and keeps this fleet, one warship to so many land units at most */
const AI_HARBOUR: [Building, number][] = [['harbour', 1], ['harbour', 2], ['harbour', 3], ['harbour', 4]];
const AI_FLEET: [UnitType, number][] = [['destroyer', 2], ['submarine', 2], ['battleship', 1]];
const AI_LAND_PER_WARSHIP = 5;
/** Most ships the AI keeps at its capital. */
export const AI_MAX_SHIPS = 3;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** Own armies show their exact make-up; the land units of one (ships fight no land battle). */
const landOf = (a: ArmyView): number => (a.composition ? sum(LAND_UNIT_TYPES.map((t) => a.composition![t])) : unitsAtLeast(a));
const shipsOf = (a: ArmyView): number => a.composition?.ship ?? 0;
const warshipsOf = (a: ArmyView): number => (a.composition ? sum(WARSHIPS.map((t) => a.composition![t])) : 0);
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

/** An enemy coast lies within the capital's reach by sea. */
function navalWar(view: NationView): boolean {
  const capital = view.provinces[view.nations[view.me].capital];
  return capital.terrain === 'coast' && (capital.sails ?? []).some((id) => view.nations[view.provinces[id].owner]?.relation === 'war');
}

/** The next warship for its fleet, best last: none while the army is small. */
function nextWarship(view: NationView): UnitType[] {
  const own = view.armies.filter((a) => a.owner === view.me);
  if ((sum(own.map(warshipsOf)) + 1) * AI_LAND_PER_WARSHIP > sum(own.map(landOf))) return [];
  return AI_FLEET.filter(([t, most]) => sum(own.map((a) => a.composition?.[t] ?? 0)) < most).map(([t]) => t);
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
  const filler = isFiller(view);
  let spare = Math.floor(((view.income.money + view.pay) * (filler ? AI_FILLER_PAY_PERCENT : AI_PAY_PERCENT)) / 100) - view.pay;
  const capital = view.provinces[view.nations[me].capital];
  const overseas = overseasWar(view);
  const ships = overseas ? shipsWanted(view, capital) : 0;
  const naval = navalWar(view), atWar = view.nations.some((n) => n.alive && n.relation === 'war');
  let engineer = wantsEngineer(view, mine);
  const mountainous = mine.filter((p) => p.terrain === 'mountain' || p.terrain === 'forest').length >= AI_MOUNTAIN_PROVINCES;
  const base: UnitType[] = mountainous
    ? ['tank', 'armored', 'storm', 'artillery', 'mountain', 'cavalry', 'machinegun', 'infantry']
    : AI_UNIT_PREFERENCE;

  for (const p of [capital, ...mine.filter((q) => q !== capital)]) { // what only the capital can make is paid for first
    if (p.recruiting) continue;
    let preference: Recruit[] = base;
    if (p === capital && ships > 0 && p.buildings.includes('harbour')) preference = ['ship', ...base];
    else if (p === capital && naval && p.buildings.includes('harbour')) preference = [...nextWarship(view), ...base];
    else if (engineer && p.buildings.includes('barracks')) {
      preference = ['engineer', ...base];
      engineer = false;
    }
    if (p === capital && atWar && planesOf(view, p) < airfieldRoom(p)) preference = [...AI_PLANES.filter(([t, most]) => planeCount(p.planes, t) + airborne(view, t) < most).map(([t]) => t), ...preference];
    for (const unit of preference) {
      const cost = recruitCost(unit), wage = unit === 'drone' ? 0 : unitKeep(unit).money;
      if (!canRecruit(p, unit) || !canAfford(budget, cost)) continue;
      if (isPlane(unit) && view.income.oil <= view.needs.oil) continue;
      const left = budget.food - (cost.food ?? 0);
      const fed =
        left >= (mouths + 1) * AI_FOOD_RESERVE_DAYS &&
        (view.income.food * 4 >= (mouths + 1) * 5 || left >= (mouths + 1) * AI_FOOD_RESERVE_DAYS * 4);
      if (!fed || (unit !== 'ship' && spare < wage)) continue; // a war overseas needs its ships
      pay(budget, cost);
      if (!isPlane(unit)) mouths++;
      spare -= wage;
      orders.push({ type: 'recruit', nation: me, province: p.id, unit });
      break;
    }
  }

  const wants = (province: typeof capital, building: Building, moneyFactor = 1, top = 1): boolean => {
    const level = levelOf(province, building) + 1;
    if (level > top || opensOn(view, level) !== null) return false;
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
      const growth = filler ? AI_GROWTH.slice(0, AI_FILLER_GROWTH) : naval ? [...AI_HARBOUR.slice(0, 2), ...AI_GROWTH.slice(0, 3), ...AI_HARBOUR.slice(2), ...AI_GROWTH.slice(3)] : AI_GROWTH;
      const next = growth.flatMap(([building, top]) => (AI_CAPITAL_ONLY.includes(building) ? [capital] : [capital, ...mine]).map((p) => ({ p, building, top }))).find(({ p, building, top }) => wants(p, building, AI_CAPITAL_ONLY.includes(building) ? 1 : 3, top)); // what leads to better troops comes before savings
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

/** A computer nation has one hero out at a time: with its largest army or in its capital, by a taste of its own. */
const AI_HEROES: readonly HeroId[] = ['finch', 'falk', 'ruiz', 'moreau', 'varga', 'brandt'];
function heroOrders(view: NationView): Order[] {
  if (heroesOut(view.heroes.posts) > 0) return [];
  const own = view.armies.filter((a) => a.owner === view.me && landOf(a) > 0).sort((a, b) => landOf(b) - landOf(a) || a.id - b.id);
  for (let i = 0; i < AI_HEROES.length; i++) {
    const hero = AI_HEROES[(view.me + i) % AI_HEROES.length];
    if (view.heroes.posts.some((p) => p.hero === hero)) continue; // away after a defeat
    if (PROVINCE_HEROES.includes(hero)) return [{ type: 'hero', nation: view.me, hero, province: view.nations[view.me].capital }];
    if (own.length) return [{ type: 'hero', nation: view.me, hero, army: own[0].id }];
  }
  return [];
}

/** A computer nation with money to spare keeps one spy: every other one as a guard at home, the rest with the strongest enemy. */
const AI_SPY_MONEY = 3 * SPY_COST;
function spyOrders(view: NationView, budget: Stock): Order[] {
  const spy = view.spies[0], me = view.me;
  const guards = me % 2 === 0 || view.tick < SPIES_FROM_DAY * STEPS_PER_DAY;
  if (spy && (guards || (spy.at !== me && view.nations[spy.at].alive && view.nations[spy.at].relation === 'war'))) return [];
  const strength = (n: number) => view.scores[n]?.total ?? 0;
  const enemy = guards ? undefined : view.nations.filter((n) => n.alive && n.relation === 'war').sort((a, b) => strength(b.id) - strength(a.id) || a.id - b.id)[0];
  if (!guards && !enemy) return [];
  if (!spy) {
    if (budget.money < AI_SPY_MONEY) return [];
    budget.money -= SPY_COST;
  }
  return [{ type: 'spy', nation: me, ...(spy ? { spy: spy.id } : {}), target: enemy?.id ?? me, mission: 'watch' }];
}

/** own planes of a kind that are out flying */
const airborne = (view: NationView, t: PlaneType): number => sum(view.flights.filter((f) => f.owner === view.me).map((f) => planeCount(f.planes, t)));

/** Fighters keep watch over their airfield, and rested bombers go for the enemy province in reach with the most troops in sight. */
function airOrders(view: NationView, enemyUnits: number[], atWar: (n: number) => boolean): Order[] {
  const orders: Order[] = [];
  for (const p of view.provinces) {
    if (p.owner !== view.me || !p.planes || !p.buildings.includes('airfield')) continue;
    if (p.planes.fighter && !p.airPatrol) orders.push({ type: 'airPatrol', nation: view.me, province: p.id, on: true });
    const bombers = planeCount(p.planes, 'bomber');
    if (!bombers || p.planes.bomber! < bombers * PLANES.bomber.hp) continue;
    let target = -1;
    for (const q of view.provinces)
      if (q.visible && atWar(q.owner) && flightKm(p, q) <= PLANES.bomber.km && enemyUnits[q.id] > (target < 0 ? 0 : enemyUnits[target])) target = q.id;
    if (target >= 0) orders.push({ type: 'fly', nation: view.me, province: p.id, target, planes: { bomber: bombers } });
  }
  return orders;
}

/** The enemy coast the fleet can shell from its port with the most troops on it (ties: lowest id); -1 when there is none. */
function shelled(view: NationView, fleet: ArmyView, enemyUnits: number[], atWar: (n: number) => boolean): ProvinceId {
  const port = view.provinces[fleet.at];
  let target = -1;
  for (const id of [...(port.sails ?? [])].sort((a, b) => a - b)) {
    if (!atWar(view.provinces[id].owner) || !within(port.center, view.provinces[id].center, BOMBARD_KM)) continue;
    if (target === -1 || enemyUnits[id] > enemyUnits[target]) target = id;
  }
  return target;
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
  orders.push(...spyOrders(view, budget));
  // peace accepted in this same batch already closes that border
  const madePeace = new Set<number>();
  for (const o of orders)
    if (o.type === 'respond' && o.accept) {
      const p = view.proposals.find((x) => x.id === o.proposal);
      if (p && p.kind === 'peace') madePeace.add(p.from);
    }
  const atWar = (n: number) => n !== me && view.nations[n]?.relation === 'war' && !madePeace.has(n);
  // a player's land is safe from the computer: it only takes back what was its own when the game began
  const filler = isFiller(view), layout = layoutOf(view.map);
  const was = (p: ProvinceId) => (layout.owners.length === view.provinces.length ? layout.owners[p] : -1);
  const prey = (p: ProvinceView) => atWar(p.owner) && (!filler || !view.nations[p.owner].isHuman || was(p.id) === me);
  const closed = new Set(madePeace);
  if (filler) for (const n of view.nations) if (n.isHuman && n.relation === 'war') closed.add(n.id);
  const capital = self.capital;

  // visible enemy units standing in, or heading for, each province
  const enemyUnits = new Array<number>(view.provinces.length).fill(0);
  for (const a of view.armies)
    if (atWar(a.owner)) enemyUnits[a.path.length ? a.path[0] : a.at] += landOf(a); // ships hold no land

  orders.push(...heroOrders(view));
  const bombed = (n: number) => atWar(n) && !(filler && view.nations[n].isHuman);
  orders.push(...airOrders(view, enemyUnits, bombed));

  const standing = view.armies
    .filter((a) => a.owner === me && a.path.length === 0 && !a.inBattle)
    .sort((a, b) => a.id - b.id);
  const isFleet = (a: ArmyView) => warshipsOf(a) > 0 && landOf(a) === 0;
  const ready = standing.filter((a) => !isFleet(a));
  const used = new Set<number>();

  // warships in one port form one fleet; it lies on patrol, and shells the coast across the water while it has a battleship
  const flagship = new Map<ProvinceId, ArmyView>();
  for (const fleet of standing.filter(isFleet)) {
    const first = flagship.get(fleet.at);
    if (first) {
      orders.push({ type: 'merge', nation: me, army: fleet.id, into: first.id });
      continue;
    }
    flagship.set(fleet.at, fleet);
    // transports delivered into it are needed by the troops
    if (shipsOf(fleet) > 0) orders.push({ type: 'split', nation: me, army: fleet.id, units: { ship: shipsOf(fleet) } });
    if (!fleet.patrol && view.provinces[fleet.at].terrain === 'coast') orders.push({ type: 'patrol', nation: me, army: fleet.id, on: true });
    if (fleet.bombard === undefined && fleet.composition!.battleship > 0) {
      const target = shelled(view, fleet, enemyUnits, bombed);
      if (target !== -1) orders.push({ type: 'bombard', nation: me, army: fleet.id, target });
    }
  }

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
    const fromCapital = hops(view, capital, closed);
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
      if (!prey(view.provinces[e.to])) continue;
      if (target === -1 || enemyUnits[e.to] < enemyUnits[target]) target = e.to;
    }
    if (target !== -1) {
      if (landOf(army) * 100 >= enemyUnits[target] * AI_ODDS_PERCENT)
        orders.push({ type: 'move', nation: me, army: army.id, to: target });
      else if (!army.dugIn && !army.work) orders.push({ type: 'entrench', nation: me, army: army.id });
      continue;
    }
    const dist = hops(view, army.at, closed);
    // a few soldiers alone do not set out for a front far away: they gather in the capital, and leave when they are an army
    if (landOf(army) < AI_FIELD_ARMY_MIN && !carries(army) && dist[capital] >= 0 && dist[capital] <= AI_GATHER_HOPS) {
      if (army.at !== capital) orders.push({ type: 'move', nation: me, army: army.id, to: capital });
      continue;
    }
    // nothing next door: head for the nearest enemy province it can reach
    let goal = -1;
    for (const p of view.provinces)
      if (prey(p) && dist[p.id] > 0 && (goal === -1 || dist[p.id] < dist[goal])) goal = p.id;
    if (goal !== -1) orders.push({ type: 'move', nation: me, army: army.id, to: goal });
    else if (carries(army)) {
      const to = sailTarget(view, army, enemyUnits, bombed);
      if (to !== -1) orders.push({ type: 'sail', nation: me, army: army.id, to });
    }
  }

  return orders;
}
