import { joinArmies } from './join';
import { buildCost, workSteps, canRecruit, levelOf, MAX_LEVEL, opensOn, recruitCost, recruitSteps } from './buildings';
import { airfieldRoom, flightRange, isPlane, planeCount, planesOf, sendPlanes } from './planes';
import { heroAlone, heroAt, ARMY_HEROES, HERO_IDS, heroesOut, heroSlots, isAway, postHero, PROVINCE_HEROES } from './heroes';
import { flightKm, DRONE_RANGE_KM, DRONES_MAX, inDroneRange, launch } from './drones';
import { SPIES_FROM_DAY, SPIES_MOST, SPY_COST, HERO_PERCENT, DIG_STEPS, ENTRENCH_STEPS, PAVE_STEPS, STEPS_PER_DAY, UNIT_HP } from './balance';
import { applyDiplomacy } from './diplomacy';
import { canAfford, pay } from './economy';
import { carryOut, MARKET_LOT, MARKET_MAX, marketStep, nationsTrading, pricesOf, purchasesFor, quote } from './market';
import { cleanArmyName } from './looks';
import { MSG } from './messages';
import { isHostile, MISSIONS, placeSpy, setSpies } from './spies';
import { plannedLevel, queuePlaces, takeOff } from './queue';
import { eraOf } from '../world/scenarios';
import { hasBuilding, hasHeroes, hasUnit } from '../world/eras';
import { addToPlan, changePlan, repeatPlan } from './plan';
import { routeAt, stepM } from './movement';
import { findPath } from './path';
import { areAtWar, canEnter, mayStrike, startPeace, trainMayEnter } from './relations';
import { bombardReason, canCarry, mayPatrol } from './sea';
import { planMarch } from './march';
import { checkPolicy } from './statecraft';
import { hasTrack, isPaved, type Route } from './tracks';
import { RECRUIT_TYPES } from './types';
import { retreat, retreatTo } from './retreat';

import { isFriendlyLand } from './works';
import { PLANE_TYPES, BUILDINGS, landUnits, noUnits, RESOURCES, UNIT_TYPES, unitCount, type Army, type GameState, type Nation, type Order, type OrderResult, type Stock, type UnitType } from './types';

const OK: OrderResult = { ok: true };

/** the hit points of each kind that leave an army when it is split; null when that is not a proper part of it */
function splitUnits(army: Army, units: unknown): Record<UnitType, number> | null {
  const out = noUnits();
  if (typeof units === 'number') {
    if (!Number.isInteger(units) || units < 1 || units >= unitCount(army)) return null;
    let left = units;
    for (const t of UNIT_TYPES) {
      const n = Math.min(left, Math.ceil(army.hp[t] / UNIT_HP[t]));
      out[t] = Math.min(n * UNIT_HP[t], army.hp[t]);
      left -= n;
    }
    return out;
  }
  if (typeof units !== 'object' || units === null) return null;
  let total = 0;
  for (const [kind, n] of Object.entries(units)) {
    const t = kind as UnitType;
    if (!UNIT_TYPES.includes(t) || !Number.isInteger(n) || n < 0 || n > Math.ceil(army.hp[t] / UNIT_HP[t])) return null;
    out[t] = Math.min(n * UNIT_HP[t], army.hp[t]);
    total += n;
  }
  return total >= 1 && total < unitCount(army) ? out : null;
}
const no = (reason: string): OrderResult => ({ ok: false, reason });
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** the countries an order means to attack without a declaration, checked; a text says why not */
function foesOf(state: GameState, nation: number, surprise: unknown): number[] | string {
  if (surprise === undefined) return [];
  if (!Array.isArray(surprise) || surprise.length > state.nations.length || !surprise.every(isId)) return MSG.invalidOrder;
  const foes = [...new Set(surprise as number[])];
  // one it is at war with already needs no surprise
  const left = foes.filter((n) => !areAtWar(state, nation, n));
  const refused = left.find((n) => !mayStrike(state, nation, n));
  if (refused === undefined) return left;
  return state.nations[refused]?.isHuman && startPeace(state) ? MSG.peaceBetweenPlayers(state.rules.peaceDays!) : MSG.noAccess;
}

/** Pays a price, with what is lacking bought first when that is asked for. False, and nothing changed, when it cannot be paid. */
function settle(state: GameState, nation: Nation, cost: Partial<Stock>, buyMissing?: boolean): boolean {
  if (!canAfford(nation.stock, cost)) {
    const deals = buyMissing === true ? purchasesFor(cost, nation.stock, pricesOf(state), marketStep(nationsTrading(state))) : null;
    if (!deals) return false;
    carryOut(state, nation, deals);
  }
  pay(nation.stock, cost);
  return true;
}

/**
 * The only way to change what a nation does. Checks that the order is allowed for that
 * nation; a refused order leaves the state untouched. Reasons are shown to the player.
 */
export function applyOrder(state: GameState, order: Order): OrderResult {
  if (order === null || typeof order !== 'object') return no(MSG.invalidOrder);
  if (state.winner !== null) return no(MSG.gameOver);
  if (!isId(order.nation)) return no(MSG.invalidOrder);
  const nation = state.nations[order.nation];
  if (!nation) return no(MSG.unknownNation);
  if (!nation.alive) return no(MSG.yourNationFallen);
  if (order.type === 'declareWar' || order.type === 'propose' || order.type === 'respond' || order.type === 'cancelTreaty')
    return applyDiplomacy(state, nation, order);
  if (order.type === 'setPolicy') {
    const why = checkPolicy({ tax: order.tax });
    if (why) return no(why);
    nation.statecraft.tax = order.tax;
    return OK;
  }
  if (order.type === 'market') {
    const { good, amount } = order;
    if (!RESOURCES.includes(good) || !Number.isInteger(amount) || amount === 0 || amount % MARKET_LOT !== 0 || Math.abs(amount) > MARKET_MAX) return no(MSG.badMarketOrder);
    if (-amount > nation.stock[good]) return no(MSG.cantSellThatMuch);
    const prices = pricesOf(state);
    const deal = quote(good, amount, prices[good], marketStep(nationsTrading(state)));
    if (amount > 0 && deal.money > nation.stock.money) return no(MSG.cantAfford);
    nation.stock.money += amount > 0 ? -deal.money : deal.money;
    nation.stock[good] += amount;
    state.market = { ...prices, [good]: deal.level };
    return OK;
  }
  if (order.type === 'autoFood') {
    if (order.on === true) nation.autoFood = true;
    else delete nation.autoFood;
    return OK;
  }
  if (order.type === 'build' || order.type === 'recruit') {
    if (!isId(order.province)) return no(MSG.invalidOrder);
    const province = state.provinces[order.province];
    if (!province) return no(MSG.unknownProvince);
    if (province.owner !== nation.id) return no(MSG.notYourProvince);
    if (order.type === 'build') {
      if (!BUILDINGS.includes(order.building)) return no(MSG.unknownBuilding);
      if (!hasBuilding(eraOf(state.map), order.building)) return no(MSG.notThen);
      if (order.building === 'harbour' && province.terrain !== 'coast') return no(MSG.notCoastal);
      const level = plannedLevel(province, order.building) + 1, waits = province.construction !== null;
      if (level > MAX_LEVEL) return no(MSG.fullyBuilt);
      const opens = opensOn(state, level);
      if (opens !== null) return no(MSG.levelOpens(level, opens));
      if (waits && (province.buildQueue?.length ?? 0) >= queuePlaces(nation)) return no(MSG.queueFull(queuePlaces(nation)));
      if (!settle(state, nation, buildCost(order.building, level), order.buyMissing)) return no(MSG.cantAfford);
      if (waits) province.buildQueue = [...(province.buildQueue ?? []), { building: order.building, level }];
      else province.construction = { building: order.building, done: state.tick + workSteps(province, order.building, undefined, nation.perks?.faster) };
      return OK;
    }
    if (order.unit !== 'drone' && !isPlane(order.unit) && !RECRUIT_TYPES.includes(order.unit)) return no(MSG.unknownUnit);
    if (!hasUnit(eraOf(state.map), order.unit)) return no(MSG.notThen);
    if (!canRecruit(province, order.unit)) return no(MSG.buildingMissing);
    if (order.unit === 'drone' && (province.drones ?? 0) + [province.recruiting?.unit, ...(province.recruitQueue ?? [])].filter((u) => u === 'drone').length >= DRONES_MAX) return no(MSG.dronesFull(DRONES_MAX));
    if (province.recruiting && (province.recruitQueue?.length ?? 0) >= queuePlaces(nation)) return no(MSG.queueFull(queuePlaces(nation)));
    if (isPlane(order.unit) && planesOf(state, province) >= airfieldRoom(province)) return no(MSG.airfieldFull(airfieldRoom(province)));
    if (!settle(state, nation, recruitCost(order.unit), order.buyMissing)) return no(MSG.cantAfford);
    if (province.recruiting) province.recruitQueue = [...(province.recruitQueue ?? []), order.unit];
    else province.recruiting = { unit: order.unit, done: state.tick + recruitSteps(province, order.unit) };
    return OK;
  }
  if (order.type === 'rally') {
    const province = isId(order.province) ? state.provinces[order.province] : undefined;
    if (!province) return no(MSG.unknownProvince);
    if (province.owner !== nation.id) return no(MSG.notYourProvince);
    if (order.to !== null && (!isId(order.to) || !state.provinces[order.to])) return no(MSG.unknownProvince);
    if (order.to !== null && state.provinces[order.to].owner !== nation.id) return no(MSG.notYourProvince);
    for (const p of order.all === true ? state.provinces.filter((q) => q.owner === nation.id) : [province]) {
      if (order.to === null || order.to === p.id) delete p.rally;
      else p.rally = order.to;
    }
    return OK;
  }
  if (order.type === 'unqueue') {
    const province = isId(order.province) ? state.provinces[order.province] : undefined;
    if (!province) return no(MSG.unknownProvince);
    if (province.owner !== nation.id) return no(MSG.notYourProvince);
    if ((order.list !== 'build' && order.list !== 'recruit') || !isId(order.index)) return no(MSG.invalidOrder);
    return takeOff(nation, province, order.list, order.index) ? OK : no(MSG.notInQueue);
  }
  if (order.type === 'plan') {
    const why = isId(order.province) ? addToPlan(state, nation, order.province, order.building, order.unit) : MSG.invalidOrder;
    return why === null ? OK : no(why);
  }
  if (order.type === 'planRepeat') {
    if (!isId(order.id) || typeof order.on !== 'boolean') return no(MSG.invalidOrder);
    const why = repeatPlan(nation, order.id, order.on);
    return why === null ? OK : no(why);
  }
  if (order.type === 'planChange') {
    if (!isId(order.id) || (order.to !== null && !isId(order.to))) return no(MSG.invalidOrder);
    return changePlan(nation, order.id, order.to) ? OK : no(MSG.notInQueue);
  }
  if (order.type === 'launchDrone') {
    if (!isId(order.province) || !isId(order.target)) return no(MSG.invalidOrder);
    const base = state.provinces[order.province], target = state.provinces[order.target];
    if (!base || !target) return no(MSG.unknownProvince);
    if (base.owner !== nation.id) return no(MSG.notYourProvince);
    if (!base.drones) return no(MSG.noDrones);
    if (!areAtWar(state, nation.id, target.owner)) return no(MSG.dronesNeedWar);
    if (!inDroneRange(base, target)) return no(MSG.droneTooFar(DRONE_RANGE_KM));
    launch(state, nation.id, base.id, target.id);
    return OK;
  }
  if (order.type === 'hero') {
    const { hero, army, province } = order;
    if (!HERO_IDS.includes(hero)) return no(MSG.unknownHero);
    if (!hasHeroes(eraOf(state.map))) return no(MSG.notThen);
    const post = nation.heroes?.find((p) => p.hero === hero);
    if (post && isAway(post)) return no(MSG.heroAway);
    if (order.alone === true) {
      if (army !== undefined || (province !== undefined && !(isId(province) && state.provinces[province]?.owner === nation.id))) return no(MSG.notYourProvince);
      const here = post ? heroAt(state, post) : null;
      if (here === null && province === undefined) return no(MSG.heroOnRoad);
      if (post && (state.armies.some((a) => a.id === post.army && (a.hp.hero > 0 || a.inBattle)))) return no(MSG.heroThere);
      if (!post && heroesOut(nation.heroes) >= heroSlots(nation)) return no(MSG.heroesFull(heroSlots(nation)));
      heroAlone(state, nation, hero, province);
      return OK;
    }
    if (army === undefined && province === undefined) {
      postHero(state, nation, hero, {});
      return OK;
    }
    if (army !== undefined && province !== undefined) return no(MSG.invalidOrder);
    if (!(army !== undefined ? ARMY_HEROES : PROVINCE_HEROES).includes(hero)) return no(MSG.heroPlace);
    if (army !== undefined && !(isId(army) && state.armies.some((a) => a.id === army && a.owner === nation.id))) return no(MSG.armyNotYours);
    if (province !== undefined && !(isId(province) && state.provinces[province]?.owner === nation.id)) return no(MSG.notYourProvince);
    const there = nation.heroes?.find((p) => (army !== undefined ? p.army === army : p.province === province));
    if (there) return no(there.hero === hero ? MSG.heroThere : MSG.heroTaken);
    if (!post && heroesOut(nation.heroes) >= heroSlots(nation)) return no(MSG.heroesFull(heroSlots(nation)));
    postHero(state, nation, hero, { army, province });
    return OK;
  }
  if (order.type === 'dismissSpy') {
    if (!nation.spies?.some((s) => s.id === order.spy)) return no(MSG.noSuchSpy);
    setSpies(nation, nation.spies.filter((s) => s.id !== order.spy));
    return OK;
  }
  if (order.type === 'spy') {
    const { spy, mission } = order, target = isId(order.target) ? state.nations[order.target] : undefined;
    if (!MISSIONS.includes(mission)) return no(MSG.invalidOrder);
    if (!target?.alive) return no(MSG.unknownNation);
    if (spy !== undefined && !nation.spies?.some((s) => s.id === spy)) return no(MSG.noSuchSpy);
    if (target !== nation) {
      if (state.tick < SPIES_FROM_DAY * STEPS_PER_DAY) return no(MSG.spiesFromDay(SPIES_FROM_DAY + 1));
      if (isHostile(mission) && !areAtWar(state, nation.id, target.id)) return no(MSG.missionNeedsWar);
    }
    if (spy === undefined) {
      if ((nation.spies?.length ?? 0) >= SPIES_MOST) return no(MSG.tooManySpies(SPIES_MOST));
      if (nation.stock.money < SPY_COST) return no(MSG.cantAfford);
      nation.stock.money -= SPY_COST;
    }
    placeSpy(state, nation, spy, target.id, mission);
    return OK;
  }
  if (order.type === 'airPatrol') {
    const base = isId(order.province) ? state.provinces[order.province] : undefined;
    if (!base) return no(MSG.unknownProvince);
    if (base.owner !== nation.id) return no(MSG.notYourProvince);
    if (order.on !== true) delete base.airPatrol;
    else if (!base.buildings.includes('airfield')) return no(MSG.noAirfield);
    else if (!base.planes?.fighter) return no(MSG.noFighters);
    else base.airPatrol = true;
    return OK;
  }
  if (order.type === 'fly') {
    if (!isId(order.province) || !isId(order.target) || order.planes === null || typeof order.planes !== 'object') return no(MSG.invalidOrder);
    const base = state.provinces[order.province], target = state.provinces[order.target];
    if (!base || !target || target.out) return no(MSG.unknownProvince);
    if (base.owner !== nation.id) return no(MSG.notYourProvince);
    if (base === target) return no(MSG.invalidOrder);
    if (!base.buildings.includes('airfield')) return no(MSG.noAirfield);
    const { planes } = order, kinds = PLANE_TYPES.filter((t) => planes[t]);
    if (!kinds.length || !Object.entries(planes).every(([t, n]) => isPlane(t as never) && Number.isInteger(n) && n >= 0)) return no(MSG.invalidOrder);
    if (kinds.some((t) => planes[t]! > planeCount(base.planes, t))) return no(MSG.noPlanes);
    if (flightKm(base, target) > flightRange(kinds)) return no(MSG.planesTooFar(flightRange(kinds)));
    if (target.owner === nation.id) {
      if (!target.buildings.includes('airfield')) return no(MSG.noAirfield);
      if (planesOf(state, target) + kinds.reduce((n, t) => n + planes[t]!, 0) > airfieldRoom(target)) return no(MSG.airfieldFull(airfieldRoom(target)));
    } else if (kinds.some((t) => t !== 'scout') && !areAtWar(state, nation.id, target.owner)) return no(MSG.planesNeedWar);
    sendPlanes(state, nation.id, base.id, target.id, planes);
    return OK;
  }
  if (!isId(order.army)) return no(MSG.invalidOrder);
  const army = state.armies.find((a) => a.id === order.army);
  if (!army || army.owner !== nation.id) return no(MSG.armyNotYours);
  if (order.type === 'nameArmy') {
    if (!nation.look) return no(MSG.namesForMembers);
    const name = cleanArmyName(order.name);
    if (name === null) return no(MSG.badArmyName);
    if (name) army.name = name;
    else delete army.name;
    return OK;
  }
  // stopping a bombardment is always allowed, in battle too
  if (order.type === 'bombard' && order.target === null) {
    delete army.bombard;
    return OK;
  }
  if (order.type === 'retreat') {
    if (!state.rules.retreat) return no(MSG.noRetreat);
    if (!army.inBattle) return no(MSG.notInBattle);
    const to = retreatTo(state, army);
    if (to === null) return no(MSG.noWayOut);
    retreat(state, army, to);
    return OK;
  }
  if (army.inBattle) return no(MSG.armyInBattle);
  if (army.retreating) return no(MSG.inRetreat);
  delete army.rallying; // its player has other plans for it

  switch (order.type) {
    case 'move': {
      if (landUnits(army) === 0) return no(MSG.shipsCannotMarch);
      if (!isId(order.to) || !state.provinces[order.to]) return no(MSG.unknownProvince);
      const { stop } = order;
      if (stop !== undefined && (!stop || !isId(stop.towards) || !state.provinces[stop.towards] || !Number.isInteger(stop.percent) || stop.percent < 1 || stop.percent > 99)) return no(MSG.invalidOrder);
      const train = army.hp.train > 0, foes = foesOf(state, nation.id, order.surprise);
      if (typeof foes === 'string') return no(foes);
      const plan = planMarch(
        {
          provinces: state.provinces,
          open: (p) => (canEnter(state, nation.id, p) || foes.includes(state.provinces[p].owner)) && (!train || trainMayEnter(state.provinces[p], nation.id)),
          rails: train,
          hasTrack: (a, b) => hasTrack(state, a, b),
          length: (a, b, r) => stepM(state, army, a, b, r),
        },
        army,
        order,
      );
      if (plan === 'here') {
        if (!army.path.length) return no(MSG.alreadyThere);
        // not yet a step on the way: it simply stays
        army.path = [];
        army.routes = [];
        delete army.stopM;
        return OK;
      }
      if (plan === 'closed') return no(train ? MSG.trainNeedsRails : findPath(state.provinces, army.path[0] ?? army.at, order.to) === null ? MSG.noRoute : MSG.noAccess);
      if (plan.at !== army.at) {
        // it has turned round on the road
        delete army.surprise;
        delete army.riverRounds;
      }
      if (!army.path.length) delete army.work; // it leaves its work
      const attacked = foes.filter((n) => plan.path.some((p) => state.provinces[p].owner === n));
      if (attacked.length) army.sneak = attacked;
      else delete army.sneak;
      army.at = plan.at;
      army.path = plan.path;
      army.routes = plan.routes;
      army.progressM = plan.progressM;
      if (plan.stopM === undefined) delete army.stopM;
      else army.stopM = plan.stopM;
      if (plan.returning) army.returning = true;
      else delete army.returning;
      return OK;
    }
    case 'route': {
      if (!isId(order.step) || order.step >= army.path.length) return no(MSG.invalidOrder);
      if (order.route !== 'road' && order.route !== 'track') return no(MSG.invalidOrder);
      // a voyage is not a march: its way cannot be changed
      if (routeAt(army, order.step) === 'sail') return no(MSG.invalidOrder);
      const from = order.step === 0 ? army.at : army.path[order.step - 1];
      if (order.route === 'track' && army.hp.train > 0) return no(MSG.trainNeedsRails);
      if (order.route === 'track' && !hasTrack(state, from, army.path[order.step])) return no(MSG.noTrack);
      const routes = army.path.map((_, i) => routeAt(army, i));
      // the step it is already walking cannot change its way
      if (order.step === 0 && army.progressM > 0 && routes[0] !== order.route) return no(MSG.alreadyUnderway);
      routes[order.step] = order.route;
      army.routes = routes;
      return OK;
    }
    case 'turnBack': {
      if (!army.path.length) return no(MSG.notMarching);
      delete army.work;
      delete army.stopM;
      if (army.progressM <= 0) {
        // not yet a step on the way: simply stay
        army.path = [];
        army.routes = [];
        return OK;
      }
      // turn round where it stands: it has only the distance it has covered to go back
      const route = routeAt(army, 0);
      const back = army.at;
      const length = stepM(state, army, army.at, army.path[0], route);
      army.at = army.path[0];
      army.path = [back];
      army.routes = [route];
      army.progressM = Math.max(0, length - army.progressM);
      delete army.surprise;
      delete army.riverRounds;
      army.returning = true;
      return OK;
    }
    case 'halt':
      if (army.path.length > 1) {
        army.path = [army.path[0]];
        delete army.stopM;
      }
      if (army.routes) army.routes = army.routes.slice(0, 1);
      return OK;
    case 'merge': {
      if (!isId(order.into) || order.into === army.id) return no(MSG.invalidOrder);
      const into = state.armies.find((a) => a.id === order.into);
      if (!into || into.owner !== nation.id) return no(MSG.armyNotYours);
      if (into.inBattle) return no(MSG.armyInBattle);
      if (army.path.length || into.path.length || army.at !== into.at)
        return no(MSG.mergeApart);
      const hasHero = (id: number) => nation.heroes?.some((p) => p.army === id) === true;
      if ((army.hp.hero > 0 || into.hp.hero > 0) && hasHero(army.id) && hasHero(into.id)) return no(MSG.heroTaken);
      // cover is kept only if both had it
      if (!army.dugIn) delete into.dugIn;
      joinArmies(state, army, into);
      return OK;
    }
    case 'split': {
      const take = splitUnits(army, order.units);
      if (!take) return no(MSG.badUnitCount);
      if (army.path.length) return no(MSG.armyMustStand);
      const fresh: Army = {
        id: state.nextArmyId++,
        owner: army.owner,
        hp: noUnits(),
        at: army.at,
        apart: true, // or it would go together with the others again at once
        path: [],
        progressM: 0,
        inBattle: false,
        ...(army.xp ? { xp: { ...army.xp } } : {}),
        ...(army.dugIn ? { dugIn: true as const } : {}),
        ...(army.forced ? { forced: true as const } : {}),
      };
      for (const t of UNIT_TYPES) {
        army.hp[t] -= take[t];
        fresh.hp[t] = take[t];
      }
      if (army.patrol) {
        if (mayPatrol(state, fresh)) fresh.patrol = true;
        if (!mayPatrol(state, army)) delete army.patrol;
      }
      state.armies.push(fresh);
      return OK;
    }
    case 'sail': {
      if (!isId(order.to) || !state.provinces[order.to]) return no(MSG.unknownProvince);
      if (army.path.length) return no(MSG.armyMustStand);
      if (army.hp.train > 0) return no(MSG.trainNeedsRails);
      if (!canCarry(army)) return no(army.hp.ship > 0 ? MSG.notEnoughShips : MSG.noShips);
      const port = state.provinces[army.at];
      if (port.terrain !== 'coast') return no(MSG.notInPort);
      if (!port.sails?.includes(order.to)) return no(MSG.cantSailThere);
      const foes = foesOf(state, nation.id, order.surprise);
      if (typeof foes === 'string') return no(foes);
      if (!canEnter(state, nation.id, order.to)) {
        // ships alone are no landing
        if (!foes.includes(state.provinces[order.to].owner) || landUnits(army) === 0) return no(MSG.noAccess);
        army.sneak = [state.provinces[order.to].owner];
      } else delete army.sneak;
      delete army.work;
      delete army.patrol;
      delete army.returning;
      delete army.surprise;
      delete army.riverRounds;
      army.path = [order.to];
      army.routes = ['sail'];
      army.progressM = 0;
      return OK;
    }
    case 'bombard': {
      if (!isId(order.target) || !state.provinces[order.target]) return no(MSG.unknownProvince);
      const why = bombardReason(state, army, order.target);
      if (why) return no(why);
      army.bombard = order.target;
      return OK;
    }
    case 'patrol':
      if (order.on !== true) delete army.patrol;
      else if (mayPatrol(state, army)) army.patrol = true;
      else return no(MSG.cantPatrol);
      return OK;
    case 'entrench': {
      if (army.path.length) return no(MSG.armyMustStand);
      if (landUnits(army) === 0) return no(MSG.shipsCannotMarch);
      if (army.dugIn) return no(MSG.alreadyDugIn);
      army.work = { kind: 'entrench', done: state.tick + ENTRENCH_STEPS };
      return OK;
    }
    case 'pace':
      if (order.forced === true) army.forced = true;
      else delete army.forced;
      return OK;
    case 'dig': {
      if (army.path.length) return no(MSG.armyMustStand);
      if (army.hp.engineer <= 0) return no(MSG.noEngineers);
      if (!isFriendlyLand(state, army)) return no(MSG.cantDigHere);
      if (state.provinces[army.at].fieldworks) return no(MSG.alreadyDugIn);
      army.work = { kind: 'dig', done: state.tick + DIG_STEPS };
      return OK;
    }
    case 'pave': {
      if (!isId(order.to)) return no(MSG.invalidOrder);
      if (army.path.length) return no(MSG.armyMustStand);
      if (army.hp.engineer <= 0) return no(MSG.noEngineers);
      if (!hasTrack(state, army.at, order.to)) return no(MSG.noTrack);
      if (isPaved(state.paved, army.at, order.to)) return no(MSG.alreadyPaved);
      army.work = { kind: 'pave', to: order.to, done: state.tick + Math.ceil((PAVE_STEPS * (army.hero === 'lindqvist' ? HERO_PERCENT.lindqvistRoads : 100)) / 100) };
      return OK;
    }
    default:
      return no(MSG.unknownOrder);
  }
}
