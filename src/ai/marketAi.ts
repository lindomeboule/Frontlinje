import { MARKET_LOT, MARKET_MAX, quote, RESOURCES, type NationView, type Order, type Stock } from '../sim';

/** A computer nation buys what it uses when its stores last no longer than this, and then up to the second number of days. */
export const AI_MARKET_HUNGRY_DAYS = 2;
export const AI_MARKET_FILL_DAYS = 5;
/** It sells what it has more of than this, a little at a time. */
export const AI_MARKET_PLENTY = 2500;
const AI_MARKET_SALE = 500;
/** It does not sell below this price level, so that what everyone has too much of does not end up worthless. */
export const AI_MARKET_SELL_FROM = 850;
/** It buys a little of a good it lacks when it is rich and the good is not dear. */
const AI_MARKET_LACK = 300, AI_MARKET_PURCHASE = 200, AI_MARKET_RICH = 3000, AI_MARKET_BUY_TO = 1050;
/** Days of food it never sells. */
const AI_MARKET_FOOD_DAYS = 8;
/** Money it keeps when it buys. */
const AI_MARKET_MONEY_FLOOR = 200;

/** Buying what the nation uses before it runs out, and selling what piles up. What is spent is taken from `budget`. */
export function marketOrders(view: NationView, budget: Stock): Order[] {
  const orders: Order[] = [];
  const need = view.upkeep;
  for (const good of RESOURCES) {
    const use = view.needs[good];
    if (use <= 0 || view.income[good] >= use || view.stock[good] >= use * AI_MARKET_HUNGRY_DAYS) continue;
    let amount = Math.min(MARKET_MAX, Math.ceil((use * AI_MARKET_FILL_DAYS - view.stock[good]) / MARKET_LOT) * MARKET_LOT);
    const cost = (n: number) => quote(good, n, view.market[good], view.marketStep).money;
    while (amount > 0 && cost(amount) > budget.money - AI_MARKET_MONEY_FLOOR) amount -= MARKET_LOT;
    if (amount <= 0) continue;
    budget.money -= cost(amount);
    orders.push({ type: 'market', nation: view.me, good, amount });
  }
  // a person who is away gets the army fed, but keeps their stores
  if (view.nations[view.me].isHuman) return orders;
  for (const good of RESOURCES) {
    const level = view.market[good];
    if (good !== 'food' && budget[good] < AI_MARKET_LACK && budget.money > AI_MARKET_RICH && level <= AI_MARKET_BUY_TO) {
      budget.money -= quote(good, AI_MARKET_PURCHASE, level, view.marketStep).money;
      orders.push({ type: 'market', nation: view.me, good, amount: AI_MARKET_PURCHASE });
      continue;
    }
    if (level < AI_MARKET_SELL_FROM) continue;
    const keep = good === 'food' ? Math.max(AI_MARKET_PLENTY, need * AI_MARKET_FOOD_DAYS) : AI_MARKET_PLENTY;
    if (Math.min(view.stock[good], budget[good]) < keep + AI_MARKET_SALE) continue;
    budget[good] -= AI_MARKET_SALE;
    orders.push({ type: 'market', nation: view.me, good, amount: -AI_MARKET_SALE });
  }
  return orders;
}
