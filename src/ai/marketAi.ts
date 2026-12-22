import { MARKET_LOT, MARKET_MAX, quote, RESOURCES, type NationView, type Order, type Stock } from '../sim';

/** A computer nation buys food when its stores last no longer than this, and then up to the second number of days. */
export const AI_MARKET_HUNGRY_DAYS = 2;
export const AI_MARKET_FILL_DAYS = 5;
/** It sells what it has more of than this, a little at a time. */
export const AI_MARKET_PLENTY = 250;
const AI_MARKET_SALE = 50;
/** Days of food it never sells. */
const AI_MARKET_FOOD_DAYS = 8;
/** Money it keeps when it buys. */
const AI_MARKET_MONEY_FLOOR = 20;

/** Buying food before the army starves, and selling what piles up. What is spent is taken from `budget`. */
export function marketOrders(view: NationView, budget: Stock): Order[] {
  const orders: Order[] = [];
  const need = view.upkeep;
  if (need > 0 && view.income.food < need && view.stock.food < need * AI_MARKET_HUNGRY_DAYS) {
    let amount = Math.min(MARKET_MAX, Math.ceil((need * AI_MARKET_FILL_DAYS - view.stock.food) / MARKET_LOT) * MARKET_LOT);
    const cost = (n: number) => quote('food', n, view.market.food, view.marketStep).money;
    while (amount > 0 && cost(amount) > budget.money - AI_MARKET_MONEY_FLOOR) amount -= MARKET_LOT;
    if (amount > 0) {
      budget.money -= cost(amount);
      orders.push({ type: 'market', nation: view.me, good: 'food', amount });
    }
  }
  for (const good of RESOURCES) {
    const keep = good === 'food' ? Math.max(AI_MARKET_PLENTY, need * AI_MARKET_FOOD_DAYS) : AI_MARKET_PLENTY;
    if (Math.min(view.stock[good], budget[good]) < keep + AI_MARKET_SALE) continue;
    budget[good] -= AI_MARKET_SALE;
    orders.push({ type: 'market', nation: view.me, good, amount: -AI_MARKET_SALE });
  }
  return orders;
}
