import { RANK_XP } from './veterans';
import {
  STEPS_PER_DAY, STEPS_PER_HOUR, MONEY_PER_DAY, MORALE_PER_DAY, RESOURCE_PER_DAY,
  HERO_PERCENT, PLANES, DESERTING_PERCENT, SHORTAGE_MORALE_FLOOR, SHORTAGE_MORALE_LOSS, UNIT_HP, UPRISING_BELOW_MORALE, UPRISING_CHANCE,
} from './balance';
import { feedFromMarket } from './market';
import { pushEvent } from './movement';
import { regionBonuses } from './regions';
import { dayPercent } from './today';
import { randInt } from './rng';
import { areAtWar } from './relations';
import { project } from './statecraft';
import { dailyNeeds, dailyPay, UNIT_EATS } from './upkeep';
import { placeRecruit } from './rally';
import { RICHES_PERCENT } from './places';
import { DRONES_MAX } from './drones';
import { startNext } from './queue';
import { runPlan } from './plan';
import { addPlanes, isPlane, mendPlanes } from './planes';
import { countryBonuses, goodsPercent, levelOf, MAX_LEVEL, moneyPercent, moraleCap, setLevel, type Built } from './buildings';
import { BUILDINGS, landUnits, WARSHIPS, noUnits, RESOURCES, SEA_UNIT_TYPES, STOCK_KEYS, TROOP_TYPES, UNIT_TYPES, type GameState, type NationId, type Resource, type Stock, type UnitType } from './types';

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
      placeRecruit(state, p, unit, p.place === 'warriors' && !(SEA_UNIT_TYPES as UnitType[]).includes(unit) ? { [unit]: RANK_XP[0] } : undefined);
      pushEvent(state, { tick: state.tick, type: 'recruited', nation: p.owner, province: p.id, unit });
    }
  }
  for (const p of waiting) startNext(state, p);
  for (const n of state.nations) if (n.plan) runPlan(state, n);
}

/** no province is quite like another: it gives this many tenths of a percent more or less by itself. Less than one level of a building in all, so that what is built always counts for more. */
const LAND_MOST = 30;
export function landItself(id: number | undefined, what: 'goods' | 'money'): number {
  if (id === undefined) return 0;
  let h = Math.imul(id + 1, 0x9e3779b1) ^ (what === 'goods' ? 0x51ed270b : 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) % (2 * LAND_MOST + 1) - LAND_MOST;
}

/** How a country feels, by the morale of all its provinces together: tenths of a percent of the usual that every one of them gives. 1000 at the usual highest morale. */
export const MOOD_USUAL = 1000;
export function countryMood(provinces: readonly { owner: number; morale: number | null }[], nation: NationId): number {
  let sum = 0, n = 0;
  for (const p of provinces) if (p.owner === nation && p.morale !== null) (sum += p.morale), n++;
  return n ? 800 + Math.floor((sum * 5) / (2 * n)) : MOOD_USUAL;
}

/** What a province yields in a day at its present morale: [of its resource, money]. `region`: percent more for a region held whole (see regions.ts); it is added to what the buildings give.
 * `country`: percent more goods for the country's factories (see countryBonuses). `day`: percent of it all that the event of the day leaves (see today.ts). `mood`: how the whole country feels (see countryMood). */
export function dailyYield(p: Built & { morale: number }, region = 0, country = 0, day = { goods: 100, money: 100 }, mood = MOOD_USUAL): [number, number] {
  const hero = p.hero === 'finch' ? HERO_PERCENT.finch : 100, find = p.place === 'riches' ? RICHES_PERCENT : 100;
  // in two steps: the whole product is too large to be exact
  const of = (perDay: number, percent: number, land: number, left: number): number =>
    Math.floor((Math.floor((perDay * p.morale * (1000 + 10 * percent + land) * (p.rich ?? 100) * hero * mood) / 1_000_000) * left) / 10_000_000_000);
  return [of(RESOURCE_PER_DAY, goodsPercent(p) + region + country, landItself(p.id, 'goods'), day.goods * find), of(MONEY_PER_DAY, moneyPercent(p) + region, landItself(p.id, 'money'), day.money * 100)];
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

/** every nation's (see countryMood), in one go through the map */
function countryMoods(state: GameState): number[] {
  const sum = state.nations.map(() => 0), n = state.nations.map(() => 0);
  for (const p of state.provinces) if (sum[p.owner] !== undefined) (sum[p.owner] += p.morale), n[p.owner]++;
  return sum.map((s, i) => (n[i] ? 800 + Math.floor((s * 5) / (2 * n[i])) : MOOD_USUAL));
}

/** What a day changes in every nation's stores as things stand: what its land gives, less what it uses and pays. */
function dailyChange(state: GameState): Stock[] {
  const regions = regionBonuses(state.provinces), factories = countryBonuses(state.provinces, state.nations.length), moods = countryMoods(state);
  const out = state.nations.map((): Stock => ({ money: 0, food: 0, wood: 0, iron: 0, coal: 0, oil: 0 }));
  for (const p of state.provinces) {
    const to = out[p.owner];
    if (!to || !state.nations[p.owner].alive) continue;
    const [amount, money] = dailyYield(p, regions[p.id], factories[p.owner], dayPercent(state.today, p), moods[p.owner]);
    to[p.resource] += amount;
    to.money += money;
  }
  const needs = dailyNeeds(state), pays = dailyPay(state);
  out.forEach((o, i) => {
    for (const good of RESOURCES) o[good] -= needs[i][good];
    o.money -= pays[i];
  });
  return out;
}

/**
 * Every step but the last of a day: a share of the day's change goes into the stores, so that they fill (or empty) little by little.
 * It is an advance: `dailyUpdate` reckons the whole day and takes off what has come already, so a day gives exactly what it gives.
 */
export function trickle(state: GameState): void {
  const gone = state.tick % STEPS_PER_DAY;
  if (gone === 0) return;
  // reckoned once an hour: it is the same from step to step nearly always, and the map is large
  const change = gone % STEPS_PER_HOUR === 1 || state.nations.some((n) => n.alive && !n.today) ? dailyChange(state) : null;
  for (const n of state.nations) {
    if (!n.alive) continue;
    // a game from before this was so has had nothing yet of the day under way
    const fresh = !n.today, day = (n.today ??= { rate: noStock(), sum: noStock(), given: noStock() });
    if (change) day.rate = change[n.id];
    for (const k of STOCK_KEYS) {
      day.sum[k] += day.rate[k] * (fresh ? gone : 1);
      // an empty store gives no more: what lacks is told when the day is settled
      const more = Math.max(-n.stock[k], Math.trunc(day.sum[k] / STEPS_PER_DAY) - day.given[k]);
      n.stock[k] += more;
      day.given[k] += more;
    }
  }
}

const noStock = (): Stock => ({ money: 0, food: 0, wood: 0, iron: 0, coal: 0, oil: 0 });

/** Once per game day: provinces produce, the nation uses up goods, and morale moves. */
export function dailyUpdate(state: GameState): void {
  const regions = regionBonuses(state.provinces), factories = countryBonuses(state.provinces, state.nations.length), moods = countryMoods(state);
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
    const [amount, money] = dailyYield(p, regions[p.id], factories[p.owner], dayPercent(state.today, p), moods[p.owner]);
    made[owner.id][p.resource] += amount;
    baseMoney[owner.id] += money;
  }

  // then what the nation uses up: a good that does not last the day is gone, and is missed
  const needs = dailyNeeds(state);
  const short = new Array<number>(state.nations.length).fill(0);
  const given = state.nations.map((n) => n.today?.given ?? noStock());
  for (const nation of state.nations) {
    delete nation.today;
    if (!nation.alive) continue;
    const missing: Resource[] = [];
    for (const good of RESOURCES) {
      const need = needs[nation.id][good], yielded = made[nation.id][good];
      // the whole day's yield, less what has come of the day's change already (never below nothing: land may have been lost since)
      nation.stock[good] = Math.max(0, nation.stock[good] + yielded - given[nation.id][good]);
      feedFromMarket(state, nation, good, need, yielded);
      // land that makes what is used lacks nothing, though its yield is spent already
      const lacking = Math.min(need - nation.stock[good], need - yielded);
      if (lacking <= 0) nation.stock[good] = Math.max(0, nation.stock[good] - need);
      else {
        nation.stock[good] = 0;
        short[nation.id]++;
        if (good === 'food') {
          const deserted = desert(state, nation.id, Math.max(1, Math.ceil((lacking * DESERTING_PERCENT) / (100 * UNIT_EATS))));
          pushEvent(state, { tick: state.tick, type: 'starving', nation: nation.id, deserted });
        } else missing.push(good);
      }
    }
    if (missing.length) pushEvent(state, { tick: state.tick, type: 'shortage', nation: nation.id, goods: missing });
  }

  // the provinces' money comes in; what the wars take from the highest morale
  const pays = dailyPay(state);
  const burden = new Array<number>(state.nations.length).fill(0);
  for (const nation of state.nations) {
    if (!nation.alive) continue;
    let wars = 0;
    for (const other of state.nations) if (other.alive && other.id !== nation.id && areAtWar(state, nation.id, other.id)) wars++;
    const p = project({ baseMoney: baseMoney[nation.id], wars });
    nation.stock.money = Math.max(0, nation.stock.money + p.net - given[nation.id].money);
    // the armies are paid out of it; unpaid ones stay, but the whole country hears of it
    if (nation.stock.money >= pays[nation.id] || p.net >= pays[nation.id]) nation.stock.money = Math.max(0, nation.stock.money - pays[nation.id]);
    else {
      nation.stock.money = 0;
      short[nation.id]++;
      pushEvent(state, { tick: state.tick, type: 'unpaid', nation: nation.id });
    }
    burden[nation.id] = p.warMorale;
  }

  for (const p of state.provinces) {
    const lost = (short[p.owner] ?? 0) * SHORTAGE_MORALE_LOSS, before = p.morale, limit = Math.max(0, moraleCap(p) - (burden[p.owner] ?? 0));
    if (lost) {
      if (p.morale > SHORTAGE_MORALE_FLOOR) p.morale = Math.max(SHORTAGE_MORALE_FLOOR, p.morale - lost);
    }
    else if (p.morale < limit) p.morale = Math.min(limit, p.morale + MORALE_PER_DAY);
    // above what the wars allow it sinks, a day at a time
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
