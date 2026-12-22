// How a nation stands with each good: what it makes, and for the player's own whether there is enough. Pure: no React, no DOM.
import { BUILDING_COST, RESOURCE_PER_DAY, RESOURCES, UNIT_COST, type NationView, type Resource } from '../sim';

/** what a nation's land yields of one good: known of every nation, since every province's good is public */
export interface GoodMade {
  good: Resource;
  /** provinces that make it */
  provinces: number;
  /** per day: exact for the player's own nation, otherwise what so many provinces give at full morale */
  perDay: number;
}

export function goodsMade(view: Pick<NationView, 'provinces' | 'me' | 'income'>, nation: number): GoodMade[] {
  const count = new Map<Resource, number>();
  for (const p of view.provinces) if (p.owner === nation) count.set(p.resource, (count.get(p.resource) ?? 0) + 1);
  return RESOURCES.map((good) => {
    const provinces = count.get(good) ?? 0;
    return { good, provinces, perDay: nation === view.me ? view.income[good] : provinces * RESOURCE_PER_DAY };
  });
}

/** good: enough; tight: it will do for now; short: act */
export type Tone = 'good' | 'tight' | 'short';

export interface GoodStatus extends GoodMade {
  stock: number;
  /** what is left of a day's yield; for food after the armies have eaten */
  net: number;
  tone: Tone;
  /** what the tone means, in a few words */
  note: string;
}

const priceOf = (good: Resource): number[] => [...Object.values(BUILDING_COST), ...Object.values(UNIT_COST)].flatMap((c) => (c[good] ? [c[good]!] : []));
/** food that lasts no longer than this is short, days */
const FOOD_SHORT_DAYS = 5;

const days = (n: number): string => (n === 1 ? '1 day' : `${n} days`);

function foodStatus(stock: number, net: number, upkeep: number): { tone: Tone; note: string } {
  if (net < 0) {
    const left = Math.floor(stock / -net);
    if (left < 1) return { tone: 'short', note: 'Runs out within a day' };
    return { tone: left <= FOOD_SHORT_DAYS ? 'short' : 'tight', note: `Lasts ${days(left)}` };
  }
  if (stock < upkeep) return { tone: 'tight', note: 'Enough, but no reserve' };
  return { tone: 'good', note: 'Enough for the armies' };
}

function buildStatus(good: Resource, stock: number, perDay: number): { tone: Tone; note: string } {
  const prices = priceOf(good), least = Math.min(...prices), most = Math.max(...prices);
  if (stock >= most) return { tone: 'good', note: 'Enough for any order' };
  const wait = perDay > 0 ? `everything in ${days(Math.ceil((most - stock) / perDay))}` : 'you make none';
  return stock >= least ? { tone: 'tight', note: `Enough for some orders, ${wait}` } : { tone: 'short', note: `Too little to order with, ${wait}` };
}

/** The player's own stores, good by good. */
export function goodsStatus(view: Pick<NationView, 'provinces' | 'me' | 'income' | 'stock' | 'upkeep'>): GoodStatus[] {
  return goodsMade(view, view.me).map((g) => {
    const stock = view.stock[g.good], net = g.good === 'food' ? g.perDay - view.upkeep : g.perDay;
    return { ...g, stock, net, ...(g.good === 'food' ? foodStatus(stock, net, view.upkeep) : buildStatus(g.good, stock, net)) };
  });
}
