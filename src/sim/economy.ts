import {
  MONEY_PER_DAY, MORALE_PER_DAY, RESOURCE_PER_DAY,
  HERO_PERCENT, PLANES, DESERTING_PERCENT, SHORTAGE_MORALE_FLOOR, SHORTAGE_MORALE_LOSS, UNIT_HP, UPRISING_BELOW_MORALE, UPRISING_CHANCE,
} from './balance';
import { feedFromMarket } from './market';
import { pushEvent } from './movement';
import { regionBonuses } from './regions';
import { dayPercent } from './today';
import { randInt } from './rng';
import { areAtWar } from './relations';
import { project } from './statecraft';
import { dailyNeeds, dailyPay } from './upkeep';
import { mixIn } from './veterans';
import { DRONES_MAX } from './drones';
import { startNext } from './queue';
import { addPlanes, isPlane, mendPlanes } from './planes';
import { countryBonuses, goodsPercent, levelOf, MAX_LEVEL, moneyPercent, moraleCap, setLevel, type Built } from './buildings';
import { BUILDINGS, landUnits, WARSHIPS, noUnits, RESOURCES, STOCK_KEYS, TROOP_TYPES, UNIT_TYPES, type GameState, type NationId, type Resource, type Stock } from './types';

export function canAfford(stock: Stock, cost: Partial<Stock>): boolean {
  for (const k of STOCK_KEYS) if ((cost[k] ?? 0) > stock[k]) return false;
  return true;
}

export function pay(stock: Stock, cost: Partial<Stock>): void {
  for (const k of STOCK_KEYS) stock[k] -= cost[k] ?? 0;
}

/** Buildings and recruits whose time is up are delivered. */
export function finishWork(state: GameState): void {
  const waiting: GameState['provinces'] = [];
  for (const p of state.provinces) {
    if (p.buildQueue || p.recruitQueue) waiting.push(p);
    if (p.construction && p.construction.done <= state.tick) {
      const { building } = p.construction;
      const level = Math.min(MAX_LEVEL, levelOf(p, building) + 1);
      p.construction = null;
      p.buildings = BUILDINGS.filter((b) => b === building || p.buildings.includes(b));
      setLevel(p, building, level);
      pushEvent(state, { tick: state.tick, type: 'built', nation: p.owner, province: p.id, building, ...(level > 1 ? { level } : {}) });
    }
    if (p.recruiting && p.recruiting.done <= state.tick) {
      const { unit } = p.recruiting;
      p.recruiting = null;
      if (unit === 'drone') {
        p.drones = Math.min(DRONES_MAX, (p.drones ?? 0) + 1);
        pushEvent(state, { tick: state.tick, type: 'recruited', nation: p.owner, province: p.id, unit });
        continue;
      }
      if (isPlane(unit)) {
        addPlanes(p, { [unit]: PLANES[unit].hp });
        pushEvent(state, { tick: state.tick, type: 'recruited', nation: p.owner, province: p.id, unit });
        continue;
      }
      // warships gather in a fleet of their own, and no troops go aboard one on patrol
      const war = WARSHIPS.includes(unit);
      const home = state.armies.find((a) => a.owner === p.owner && a.at === p.id && a.path.length === 0 && !a.inBattle && a.hp.hero === 0 && (war ? landUnits(a) === 0 : unit === 'ship' || !a.patrol));
      if (home) {
        mixIn(home, 1, 0); // recruits know nothing yet
        home.hp[unit] += UNIT_HP[unit];
      }
      else
        state.armies.push({
          id: state.nextArmyId++,
          owner: p.owner,
          hp: { ...noUnits(), [unit]: UNIT_HP[unit] },
          at: p.id,
          path: [],
          progressM: 0,
          inBattle: false,
        });
      pushEvent(state, { tick: state.tick, type: 'recruited', nation: p.owner, province: p.id, unit });
    }
  }
  for (const p of waiting) startNext(state, p);
}

/** What a province yields in a day at its present morale: [of its resource, money]. `region`: percent more for a region held whole (see regions.ts); it is added to what the buildings give.
 * `country`: percent more goods for the country's factories (see countryBonuses). `day`: percent of it all that the event of the day leaves (see today.ts). */
export function dailyYield(p: Built & { morale: number }, region = 0, country = 0, day = { goods: 100, money: 100 }): [number, number] {
  const hero = p.hero === 'finch' ? HERO_PERCENT.finch : 100;
  return [
    Math.floor((RESOURCE_PER_DAY * p.morale * (100 + goodsPercent(p) + region + country) * (p.rich ?? 100) * hero * day.goods) / 10000000000),
    Math.floor((MONEY_PER_DAY * p.morale * (100 + moneyPercent(p) + region) * (p.rich ?? 100) * hero * day.money) / 10000000000),
  ];
}

/** Units leave a nation that cannot feed them: the cheapest kinds first, oldest armies first. */
function desert(state: GameState, nation: NationId, units: number): number {
  let left = units;
  const armies = state.armies.filter((a) => a.owner === nation).sort((x, y) => x.id - y.id);
  for (const t of TROOP_TYPES)
    for (const a of armies)
      while (left > 0 && a.hp[t] > 0) {
        a.hp[t] -= a.hp[t] % UNIT_HP[t] || UNIT_HP[t];
        left--;
      }
  state.armies = state.armies.filter((a) => UNIT_TYPES.some((t) => a.hp[t] > 0));
  return units - left;
}

/** Once per game day: provinces produce, the nation uses up goods, and morale moves. */
export function dailyUpdate(state: GameState): void {
  const regions = regionBonuses(state.provinces), factories = countryBonuses(state.provinces, state.nations.length);
  const baseMoney = new Array<number>(state.nations.length).fill(0);
  const made = state.nations.map(() => ({ food: 0, wood: 0, iron: 0, coal: 0, oil: 0 }));
  for (const p of state.provinces) {
    const owner = state.nations[p.owner];
    if (!owner || !owner.alive) continue;
    if (p.morale < UPRISING_BELOW_MORALE && randInt(state, 1, 100) <= UPRISING_CHANCE) {
      p.construction = null;
      p.recruiting = null;
      pushEvent(state, { tick: state.tick, type: 'uprising', nation: owner.id, province: p.id });
      continue;
    }
    const [amount, money] = dailyYield(p, regions[p.id], factories[p.owner], dayPercent(state.today, p));
    owner.stock[p.resource] += amount;
    made[owner.id][p.resource] += amount;
    baseMoney[owner.id] += money;
  }

  // then what the nation uses up: a good that does not last the day is gone, and is missed
  const needs = dailyNeeds(state);
  const short = new Array<number>(state.nations.length).fill(0);
  for (const nation of state.nations) {
    if (!nation.alive) continue;
    const missing: Resource[] = [];
    for (const good of RESOURCES) {
      const need = needs[nation.id][good];
      feedFromMarket(state, nation, good, need, made[nation.id][good]);
      if (nation.stock[good] >= need) nation.stock[good] -= need;
      else {
        const lacking = need - nation.stock[good];
        nation.stock[good] = 0;
        short[nation.id]++;
        if (good === 'food') {
          const deserted = desert(state, nation.id, Math.max(1, Math.ceil((lacking * DESERTING_PERCENT) / 100)));
          pushEvent(state, { tick: state.tick, type: 'starving', nation: nation.id, deserted });
        } else missing.push(good);
      }
    }
    if (missing.length) pushEvent(state, { tick: state.tick, type: 'shortage', nation: nation.id, goods: missing });
  }

  // taxes come in; what the tax and the wars take from the highest morale
  const pays = dailyPay(state);
  const burden = new Array<number>(state.nations.length).fill(0);
  for (const nation of state.nations) {
    if (!nation.alive) continue;
    let wars = 0;
    for (const other of state.nations) if (other.alive && other.id !== nation.id && areAtWar(state, nation.id, other.id)) wars++;
    const p = project(nation.statecraft, { baseMoney: baseMoney[nation.id], wars });
    nation.stock.money += p.net;
    // the armies are paid out of it; unpaid ones stay, but the whole country hears of it
    if (nation.stock.money >= pays[nation.id]) nation.stock.money -= pays[nation.id];
    else {
      nation.stock.money = 0;
      short[nation.id]++;
      pushEvent(state, { tick: state.tick, type: 'unpaid', nation: nation.id });
    }
    burden[nation.id] = p.taxMorale + p.warMorale;
  }

  for (const p of state.provinces) {
    const lost = (short[p.owner] ?? 0) * SHORTAGE_MORALE_LOSS, before = p.morale, limit = Math.max(0, moraleCap(p) - (burden[p.owner] ?? 0));
    if (lost) {
      if (p.morale > SHORTAGE_MORALE_FLOOR) p.morale = Math.max(SHORTAGE_MORALE_FLOOR, p.morale - lost);
    }
    else if (p.morale < limit) p.morale = Math.min(limit, p.morale + MORALE_PER_DAY);
    // above what the tax and the wars allow it sinks, a day at a time
    if (p.morale > limit) p.morale = Math.max(limit, Math.min(p.morale, before - MORALE_PER_DAY));
  }

  mendPlanes(state);
  // a hospital nurses the wounded of its owner's armies that rest there: every unit is whole again; the nurse does it anywhere
  for (const a of state.armies) {
    const p = state.provinces[a.at];
    // a hero on its own rests anywhere at home
    if (a.inBattle || (a.hero !== 'clara' && !(a.hp.hero > 0 && p.owner === a.owner) && (a.path.length || p.owner !== a.owner || !p.buildings.includes('hospital')))) continue;
    for (const t of UNIT_TYPES) a.hp[t] = Math.ceil(a.hp[t] / UNIT_HP[t]) * UNIT_HP[t];
  }
}
