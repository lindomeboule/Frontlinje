import { UNIT_HP } from './balance';
import { findPath } from './path';
import { UNIT_TYPES, unitCount, type Army, type GameState, type Order, type OrderResult } from './types';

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
  if (!isId(order.army)) return no('Ogiltig order.');
  const army = state.armies.find((a) => a.id === order.army);
  if (!army || army.owner !== nation.id) return no('Armén finns inte eller är inte din.');
  if (army.inBattle) return no('Armén är i strid.');

  switch (order.type) {
    case 'move': {
      if (!isId(order.to) || !state.provinces[order.to]) return no('Okänd provins.');
      const start = army.path.length ? army.path[0] : army.at;
      const route = findPath(state.provinces, start, order.to);
      if (route === null) return no('Det finns ingen väg dit.');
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
        hp: { infantry: 0 },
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
