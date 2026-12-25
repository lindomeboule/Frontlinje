// The world market: any nation buys and sells goods for money, at once. A price climbs when a good is bought and falls when it is sold, and
// drifts back to normal day by day. Whole numbers only, so every machine gets the same.
import { RESOURCES, type GameState, type Nation, type Resource, type Stock } from './types';

/** what a unit of each good normally costs, money */
export const MARKET_BASE: Record<Resource, number> = { food: 2, wood: 2, iron: 3, coal: 3, oil: 4 };
/** goods change hands in lots of this many */
export const MARKET_LOT = 100;
/** most units in one order */
export const MARKET_MAX = 5000;
/** the merchants' share: a buyer pays this many percent of the price, a seller gets this many */
export const MARKET_BUY_PERCENT = 115;
export const MARKET_SELL_PERCENT = 75;
/** a price level in thousandths of normal, and how far it can go */
export const MARKET_NORMAL = 1000;
export const MARKET_LOWEST = 400;
export const MARKET_HIGHEST = 3000;
/** share of the way back to normal a price goes each day: one part in this many */
const RECOVERY = 8;

export type Prices = Record<Resource, number>;

export const normalPrices = (): Prices => ({ food: MARKET_NORMAL, wood: MARKET_NORMAL, iron: MARKET_NORMAL, coal: MARKET_NORMAL, oil: MARKET_NORMAL });

/** the price levels of a game (one from before there was a market has normal ones) */
export const pricesOf = (state: Pick<GameState, 'market'>): Prices => state.market ?? normalPrices();

/** how much one lot moves a price, in thousandths: the more nations there are, the deeper the market */
export function marketStep(nations: number): number {
  return Math.max(3, Math.min(30, Math.round(900 / Math.max(1, nations))));
}

/** What `amount` units come to (above 0 bought, below 0 sold), lot by lot as the price moves, and the price level after it. */
export function quote(good: Resource, amount: number, level: number, step: number): { money: number; level: number } {
  const buying = amount > 0, percent = buying ? MARKET_BUY_PERCENT : MARKET_SELL_PERCENT;
  let money = 0, at = level;
  for (let left = Math.abs(amount); left >= MARKET_LOT; left -= MARKET_LOT) {
    const exact = (MARKET_LOT * MARKET_BASE[good] * at * percent) / (MARKET_NORMAL * 100);
    money += buying ? Math.ceil(exact) : Math.floor(exact);
    const move = Math.max(1, Math.round((at * step) / 1000));
    at = buying ? Math.min(MARKET_HIGHEST, at + move) : Math.max(MARKET_LOWEST, at - move);
  }
  return { money, level: at };
}

export interface Purchase {
  good: Resource;
  amount: number;
  money: number;
  /** the price level after it */
  level: number;
}

/** What must be bought, in whole lots, to pay `cost` out of `stock`; null when the money does not cover both that and the cost itself. */
export function purchasesFor(cost: Partial<Stock>, stock: Stock, prices: Prices, step: number): Purchase[] | null {
  const out: Purchase[] = [];
  let money = cost.money ?? 0;
  for (const good of RESOURCES) {
    const lacking = (cost[good] ?? 0) - stock[good];
    if (lacking <= 0) continue;
    const amount = Math.ceil(lacking / MARKET_LOT) * MARKET_LOT, deal = quote(good, amount, prices[good], step);
    money += deal.money;
    out.push({ good, amount, ...deal });
  }
  return money <= stock.money ? out : null;
}

export const nationsTrading = (state: GameState): number => state.nations.filter((n) => n.alive).length;

/** goods and money change hands */
export function carryOut(state: GameState, nation: Nation, deals: readonly Purchase[]): void {
  if (!deals.length) return;
  const prices = { ...pricesOf(state) };
  for (const d of deals) {
    nation.stock.money -= d.money;
    nation.stock[d.good] += d.amount;
    prices[d.good] = d.level;
  }
  state.market = prices;
}

/** With `autoFood` on, a good is bought when what is left lasts under this many days, and up to the second number. */
export const AUTO_FOOD_BELOW_DAYS = 2;
export const AUTO_FOOD_TO_DAYS = 3;

/** Before a day's use: a nation that asked for it buys what runs low, as much as it needs and its money is enough for. `made` is today's own yield. */
export function feedFromMarket(state: GameState, nation: Nation, good: Resource, used: number, made: number): void {
  const { stock } = nation;
  if (!nation.autoFood || used <= 0 || stock[good] >= used * AUTO_FOOD_BELOW_DAYS) return;
  // land that makes what is used needs no more than what today lacks
  const upTo = made >= used ? used : used * AUTO_FOOD_TO_DAYS;
  const level = pricesOf(state)[good], step = marketStep(nationsTrading(state));
  let amount = Math.min(MARKET_MAX, Math.ceil((upTo - stock[good]) / MARKET_LOT) * MARKET_LOT);
  while (amount > 0 && quote(good, amount, level, step).money > stock.money) amount -= MARKET_LOT;
  if (amount > 0) carryOut(state, nation, [{ good, amount, ...quote(good, amount, level, step) }]);
}

/** how many days of prices are kept */
export const MARKET_DAYS = 14;

/** once a day every price goes part of the way back to normal */
export function settleMarket(state: GameState): void {
  if (!state.market) return;
  const days = (state.marketDays ??= { food: [], wood: [], iron: [], coal: [], oil: [] });
  for (const good of RESOURCES) {
    days[good].push(state.market[good]);
    if (days[good].length > MARKET_DAYS) days[good].shift();
    const off = MARKET_NORMAL - state.market[good];
    state.market[good] += Math.trunc(off / RECOVERY) || Math.sign(off);
  }
}
