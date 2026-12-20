import { BUILDING_COST, BUILDING_STEPS, STEPS_PER_DAY, UNIT_COST, UNIT_HP, UNIT_NEEDS, UNIT_STEPS } from './balance';
import { applyDiplomacy } from './diplomacy';
import { canAfford, pay } from './economy';
import { findPath } from './path';
import { canEnter } from './relations';
import { checkPolicy, checkReform, reform } from './statecraft';
import { BUILDINGS, noUnits, UNIT_TYPES, unitCount, type Army, type GameState, type Order, type OrderResult } from './types';

const OK: OrderResult = { ok: true };
const no = (reason: string): OrderResult => ({ ok: false, reason });
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/**
 * The only way to change what a nation does. Checks that the order is allowed for that
 * nation; a refused order leaves the state untouched. Reasons are shown to the player.
 */
export function applyOrder(state: GameState, order: Order): OrderResult {
  if (order === null || typeof order !== 'object') return no('Ogiltig order.');
  if (state.winner !== null) return no('Spelet är slut.');
  if (!isId(order.nation)) return no('Ogiltig order.');
  const nation = state.nations[order.nation];
  if (!nation) return no('Okänd nation.');
  if (!nation.alive) return no('Nationen är utslagen.');
  if (order.type === 'declareWar' || order.type === 'propose' || order.type === 'respond' || order.type === 'cancelTreaty')
    return applyDiplomacy(state, nation, order);
  if (order.type === 'setPolicy') {
    const policy = { tax: order.tax, spending: order.spending, budget: order.budget };
    const why = checkPolicy(policy);
    if (why) return no(why);
    nation.statecraft.tax = policy.tax;
    nation.statecraft.spending = policy.spending;
    nation.statecraft.budget = { ...policy.budget };
    return OK;
  }
  if (order.type === 'reform') {
    const day = Math.floor(state.tick / STEPS_PER_DAY);
    const why = checkReform(nation.statecraft, order.government, day);
    if (why) return no(why);
    reform(nation.statecraft, order.government, day);
    return OK;
  }
  if (order.type === 'build' || order.type === 'recruit') {
    if (!isId(order.province)) return no('Ogiltig order.');
    const province = state.provinces[order.province];
    if (!province) return no('Okänd provins.');
    if (province.owner !== nation.id) return no('Provinsen är inte din.');
    if (order.type === 'build') {
      if (!BUILDINGS.includes(order.building)) return no('Okänd byggnad.');
      if (province.buildings.includes(order.building)) return no('Byggnaden finns redan där.');
      if (province.construction) return no('Provinsen bygger redan något.');
      if (!canAfford(nation.stock, BUILDING_COST[order.building])) return no('Du har inte råd.');
      pay(nation.stock, BUILDING_COST[order.building]);
      province.construction = { building: order.building, done: state.tick + BUILDING_STEPS[order.building] };
      return OK;
    }
    if (!UNIT_TYPES.includes(order.unit)) return no('Okänd enhetstyp.');
    if (!province.buildings.includes(UNIT_NEEDS[order.unit])) return no('Provinsen saknar byggnaden som krävs.');
    if (province.recruiting) return no('Provinsen rekryterar redan.');
    if (!canAfford(nation.stock, UNIT_COST[order.unit])) return no('Du har inte råd.');
    pay(nation.stock, UNIT_COST[order.unit]);
    province.recruiting = { unit: order.unit, done: state.tick + UNIT_STEPS[order.unit] };
    return OK;
  }
  if (!isId(order.army)) return no('Ogiltig order.');
  const army = state.armies.find((a) => a.id === order.army);
  if (!army || army.owner !== nation.id) return no('Armén finns inte eller är inte din.');
  if (army.inBattle) return no('Armén är i strid.');

  switch (order.type) {
    case 'move': {
      if (!isId(order.to) || !state.provinces[order.to]) return no('Okänd provins.');
      const start = army.path.length ? army.path[0] : army.at;
      const open = (p: number) => canEnter(state, nation.id, p);
      const route = findPath(state.provinces, start, order.to, open);
      if (route === null)
        return findPath(state.provinces, start, order.to) === null
          ? no('Det finns ingen väg dit.')
          : no('Du har inte tillträde till deras land. Förklara krig eller be om genomfartsrätt.');
      if (army.path.length) {
        army.path = [start, ...route];
        return OK;
      }
      if (route.length === 0) return no('Armén står redan där.');
      army.path = route;
      army.progressM = 0;
      return OK;
    }
    case 'halt':
      if (army.path.length) army.path = [army.path[0]];
      return OK;
    case 'merge': {
      if (!isId(order.into) || order.into === army.id) return no('Ogiltig order.');
      const into = state.armies.find((a) => a.id === order.into);
      if (!into || into.owner !== nation.id) return no('Armén finns inte eller är inte din.');
      if (into.inBattle) return no('Armén är i strid.');
      if (army.path.length || into.path.length || army.at !== into.at)
        return no('Arméerna måste stå stilla i samma provins.');
      for (const t of UNIT_TYPES) into.hp[t] += army.hp[t];
      state.armies.splice(state.armies.indexOf(army), 1);
      return OK;
    }
    case 'split': {
      if (!isId(order.units) || order.units < 1 || order.units >= unitCount(army))
        return no('Ogiltigt antal enheter.');
      if (army.path.length) return no('Armén måste stå stilla.');
      const fresh: Army = {
        id: state.nextArmyId++,
        owner: army.owner,
        hp: noUnits(),
        at: army.at,
        path: [],
        progressM: 0,
        inBattle: false,
      };
      let left = order.units * UNIT_HP;
      for (const t of UNIT_TYPES) {
        const take = Math.min(left, army.hp[t]);
        army.hp[t] -= take;
        fresh.hp[t] += take;
        left -= take;
      }
      state.armies.push(fresh);
      return OK;
    }
    default:
      return no('Okänd order.');
  }
}
