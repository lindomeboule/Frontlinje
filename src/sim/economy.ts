import {
  FACTORY_BONUS, FOOD_PER_UNIT_PER_DAY, MONEY_PER_DAY, MORALE_CAP, MORALE_PER_DAY, RESOURCE_PER_DAY,
  DESERTING_PERCENT, STARVING_MORALE_FLOOR, STARVING_MORALE_LOSS, UNIT_HP, UPRISING_BELOW_MORALE, UPRISING_CHANCE,
} from './balance';
import { feedFromMarket } from './market';
import { pushEvent } from './movement';
import { regionBonuses } from './regions';
import { randInt } from './rng';
import { areAtWar } from './relations';
import { dailyStatecraft, project, UPRISING_DISCONTENT } from './statecraft';
import { BUILDINGS, noUnits, STOCK_KEYS, UNIT_TYPES, unitCount, type GameState, type NationId, type Stock } from './types';

export function canAfford(stock: Stock, cost: Partial<Stock>): boolean {
  for (const k of STOCK_KEYS) if ((cost[k] ?? 0) > stock[k]) return false;
  return true;
}

export function pay(stock: Stock, cost: Partial<Stock>): void {
  for (const k of STOCK_KEYS) stock[k] -= cost[k] ?? 0;
}

/** Buildings and recruits whose time is up are delivered. */
export function finishWork(state: GameState): void {
  for (const p of state.provinces) {
    if (p.construction && p.construction.done <= state.tick) {
      const { building } = p.construction;
      p.construction = null;
      p.buildings = BUILDINGS.filter((b) => b === building || p.buildings.includes(b));
      pushEvent(state, { tick: state.tick, type: 'built', nation: p.owner, province: p.id, building });
    }
    if (p.recruiting && p.recruiting.done <= state.tick) {
      const { unit } = p.recruiting;
      p.recruiting = null;
      const home = state.armies.find((a) => a.owner === p.owner && a.at === p.id && a.path.length === 0 && !a.inBattle);
      if (home) home.hp[unit] += UNIT_HP;
      else
        state.armies.push({
          id: state.nextArmyId++,
          owner: p.owner,
          hp: { ...noUnits(), [unit]: UNIT_HP },
          at: p.id,
          path: [],
          progressM: 0,
          inBattle: false,
        });
      pushEvent(state, { tick: state.tick, type: 'recruited', nation: p.owner, province: p.id, unit });
    }
  }
}

/** What a province yields in a day at its present morale: [of its resource, money]. `region`: percent more for a region held whole (see regions.ts). */
export function dailyYield(p: { morale: number; buildings: string[] }, region = 0): [number, number] {
  const bonus = p.buildings.includes('factory') ? 100 + FACTORY_BONUS : 100;
  return [Math.floor((RESOURCE_PER_DAY * p.morale * bonus * (100 + region)) / 1000000), Math.floor((MONEY_PER_DAY * p.morale * (100 + region)) / 10000)];
}

/** Units leave a nation that cannot feed them: the cheapest kinds first, oldest armies first. */
function desert(state: GameState, nation: NationId, units: number): number {
  let left = units;
  const armies = state.armies.filter((a) => a.owner === nation).sort((x, y) => x.id - y.id);
  for (const t of UNIT_TYPES)
    for (const a of armies)
      while (left > 0 && a.hp[t] > 0) {
        a.hp[t] -= a.hp[t] % UNIT_HP || UNIT_HP;
        left--;
      }
  state.armies = state.armies.filter((a) => UNIT_TYPES.some((t) => a.hp[t] > 0));
  return units - left;
}

/** Once per game day: provinces produce, units eat, and morale moves. */
export function dailyUpdate(state: GameState): void {
  // what the way each nation is run does to its provinces today
  const calm = { baseMoney: 0, wars: 0, starving: false };
  const production = state.nations.map((n) => project(n.statecraft, calm).production);
  const regions = regionBonuses(state.provinces);
  const baseMoney = new Array<number>(state.nations.length).fill(0), food = new Array<number>(state.nations.length).fill(0);
  for (const p of state.provinces) {
    const owner = state.nations[p.owner];
    if (!owner || !owner.alive) continue;
    const unrest = owner.statecraft.discontent - UPRISING_DISCONTENT;
    const rising =
      (p.morale < UPRISING_BELOW_MORALE && randInt(state, 1, 100) <= UPRISING_CHANCE) ||
      (unrest > 0 && randInt(state, 1, 500) <= unrest);
    if (rising) {
      p.construction = null;
      p.recruiting = null;
      pushEvent(state, { tick: state.tick, type: 'uprising', nation: owner.id, province: p.id });
      continue;
    }
    const [amount, money] = dailyYield(p, regions[p.id]);
    const made = Math.floor((amount * production[owner.id]) / 100);
    owner.stock[p.resource] += made;
    if (p.resource === 'food') food[owner.id] += made;
    baseMoney[owner.id] += money;
  }

  const hungry = new Array<number>(state.nations.length).fill(0);
  for (const a of state.armies) hungry[a.owner] += unitCount(a) * FOOD_PER_UNIT_PER_DAY;
  const starving = new Array<boolean>(state.nations.length).fill(false);
  for (const nation of state.nations) {
    if (!nation.alive) continue;
    feedFromMarket(state, nation, hungry[nation.id], food[nation.id]);
    if (nation.stock.food >= hungry[nation.id]) nation.stock.food -= hungry[nation.id];
    else {
      const unfed = Math.ceil((hungry[nation.id] - nation.stock.food) / FOOD_PER_UNIT_PER_DAY);
      nation.stock.food = 0;
      starving[nation.id] = true;
      const deserted = desert(state, nation.id, Math.max(1, Math.ceil((unfed * DESERTING_PERCENT) / 100)));
      pushEvent(state, { tick: state.tick, type: 'starving', nation: nation.id, deserted });
    }
  }

  // taxes come in after the state has spent its share, and the nation's mood moves
  for (const nation of state.nations) {
    if (!nation.alive) continue;
    let wars = 0;
    for (const other of state.nations) if (other.alive && other.id !== nation.id && areAtWar(state, nation.id, other.id)) wars++;
    const p = dailyStatecraft(nation.statecraft, { baseMoney: baseMoney[nation.id], wars, starving: starving[nation.id] });
    nation.stock.money += p.net;
  }

  for (const p of state.provinces) {
    if (starving[p.owner]) {
      if (p.morale > STARVING_MORALE_FLOOR) p.morale = Math.max(STARVING_MORALE_FLOOR, p.morale - STARVING_MORALE_LOSS);
    }
    else if (p.morale < MORALE_CAP) p.morale = Math.min(MORALE_CAP, p.morale + MORALE_PER_DAY);
  }
}
