// The world market: any nation buys and sells goods for money, at once. A price climbs when a good is bought and falls when it is sold, and
// drifts back to normal day by day. Whole numbers only, so every machine gets the same.
import { RESOURCES, type GameState, type Resource } from './types';

/** what a unit of each good normally costs, money */
export const MARKET_BASE: Record<Resource, number> = { food: 2, wood: 2, iron: 3, coal: 3, oil: 4 };
/** goods change hands in lots of this many */
export const MARKET_LOT = 10;
/** most units in one order */
export const MARKET_MAX = 500;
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

/** once a day every price goes part of the way back to normal */
export function settleMarket(state: GameState): void {
  if (!state.market) return;
  for (const good of RESOURCES) {
    const off = MARKET_NORMAL - state.market[good];
    state.market[good] += Math.trunc(off / RECOVERY) || Math.sign(off);
  }
}
