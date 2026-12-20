import {
  FACTORY_BONUS, FOOD_PER_UNIT_PER_DAY, MONEY_PER_DAY, MORALE_CAP, MORALE_PER_DAY, RESOURCE_PER_DAY,
  STARVING_MORALE_LOSS, UNIT_HP, UPRISING_BELOW_MORALE, UPRISING_CHANCE,
} from './balance';
import { pushEvent } from './movement';
import { randInt } from './rng';
import { BUILDINGS, noUnits, STOCK_KEYS, unitCount, type GameState, type Stock } from './types';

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

/** What a province yields in a day at its present morale: [of its resource, money]. */
export function dailyYield(p: { morale: number; buildings: string[] }): [number, number] {
  const bonus = p.buildings.includes('factory') ? 100 + FACTORY_BONUS : 100;
  return [Math.floor((RESOURCE_PER_DAY * p.morale * bonus) / 10000), Math.floor((MONEY_PER_DAY * p.morale) / 100)];
}

/** Once per game day: provinces produce, units eat, and morale moves. */
export function dailyUpdate(state: GameState): void {
  for (const p of state.provinces) {
    const owner = state.nations[p.owner];
    if (!owner || !owner.alive) continue;
    if (p.morale < UPRISING_BELOW_MORALE && randInt(state, 1, 100) <= UPRISING_CHANCE) {
      p.construction = null;
      p.recruiting = null;
      pushEvent(state, { tick: state.tick, type: 'uprising', nation: owner.id, province: p.id });
      continue;
    }
    const [amount, money] = dailyYield(p);
    owner.stock[p.resource] += amount;
    owner.stock.money += money;
  }

  const hungry = new Array<number>(state.nations.length).fill(0);
  for (const a of state.armies) hungry[a.owner] += unitCount(a) * FOOD_PER_UNIT_PER_DAY;
  const starving = new Array<boolean>(state.nations.length).fill(false);
  for (const nation of state.nations) {
    if (!nation.alive) continue;
    if (nation.stock.food >= hungry[nation.id]) nation.stock.food -= hungry[nation.id];
    else {
      nation.stock.food = 0;
      starving[nation.id] = true;
      pushEvent(state, { tick: state.tick, type: 'starving', nation: nation.id });
    }
  }

  for (const p of state.provinces) {
    if (starving[p.owner]) p.morale = Math.max(0, p.morale - STARVING_MORALE_LOSS);
    else if (p.morale < MORALE_CAP) p.morale = Math.min(MORALE_CAP, p.morale + MORALE_PER_DAY);
  }
}
