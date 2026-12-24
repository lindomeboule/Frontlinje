// How a nation stands with each good: what it makes, and for the player's own whether there is enough. Pure: no React, no DOM.
import { RICHES_PERCENT } from '../sim/places';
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
  const count = new Map<Resource, number>(), full = new Map<Resource, number>();
  for (const p of view.provinces) {
    if (p.owner !== nation) continue;
    count.set(p.resource, (count.get(p.resource) ?? 0) + 1);
    full.set(p.resource, (full.get(p.resource) ?? 0) + Math.floor((RESOURCE_PER_DAY * (p.rich ?? 100) * (p.place === 'riches' ? RICHES_PERCENT : 100)) / 10000));
  }
  return RESOURCES.map((good) => {
    const provinces = count.get(good) ?? 0;
    return { good, provinces, perDay: nation === view.me ? view.income[good] : full.get(good) ?? 0 };
  });
}

/** good: enough; tight: it will do for now; short: act */
export type Tone = 'good' | 'tight' | 'short';

export interface GoodStatus extends GoodMade {
  stock: number;
  /** what the nation uses of it a day */
  used: number;
  /** what is left of a day's yield after that */
  net: number;
  tone: Tone;
  /** what the tone means, in a few words */
  note: string;
}

const priceOf = (good: Resource): number[] => [...Object.values(BUILDING_COST), ...Object.values(UNIT_COST)].flatMap((c) => (c[good] ? [c[good]!] : []));
/** a good that lasts no longer than this is short, days */
const FOOD_SHORT_DAYS = 5;

const days = (n: number): string => (n === 1 ? '1 day' : `${n} days`);

function lasting(stock: number, net: number): { tone: Tone; note: string } {
  const left = Math.floor(stock / -net);
  if (left < 1) return { tone: 'short', note: 'Runs out within a day' };
  return { tone: left <= FOOD_SHORT_DAYS ? 'short' : 'tight', note: `Lasts ${days(left)}` };
}

function buildStatus(good: Resource, stock: number, perDay: number): { tone: Tone; note: string } {
  const prices = priceOf(good), least = Math.min(...prices), most = Math.max(...prices);
  if (stock >= most) return { tone: 'good', note: 'Enough for any order' };
  const wait = perDay > 0 ? `everything in ${days(Math.ceil((most - stock) / perDay))}` : 'you make none';
  return stock >= least ? { tone: 'tight', note: `Enough for some orders, ${wait}` } : { tone: 'short', note: `Too little to order with, ${wait}` };
}

/** The player's own stores, good by good. */
export function goodsStatus(view: Pick<NationView, 'provinces' | 'me' | 'income' | 'stock' | 'needs'>): GoodStatus[] {
  return goodsMade(view, view.me).map((g) => {
    const stock = view.stock[g.good], used = view.needs[g.good], net = g.perDay - used;
    // going down: how long it lasts; otherwise what it is enough for
    const how = net < 0 ? lasting(stock, net) : g.good !== 'food' ? buildStatus(g.good, stock, net) : stock < used ? { tone: 'tight' as const, note: 'Enough, but no reserve' } : { tone: 'good' as const, note: 'Enough for the armies' };
    return { ...g, stock, used, net, ...how };
  });
}

export interface RunningOut { good: Resource | 'money'; /** whole days it still lasts; 0: not even today */ days: number }
/** so many days ahead there is time to do something */
const WARN_DAYS = 3;

/** What the country uses more of than it gets and will be without in a few days, the first to go first. Food that is bought by itself is left out while there is money. */
export function runningOut(view: Pick<NationView, 'provinces' | 'me' | 'income' | 'stock' | 'needs' | 'autoFood'>): RunningOut[] {
  const out: RunningOut[] = goodsStatus(view).filter((g) => g.used > 0 && g.net < 0 && !(g.good === 'food' && view.autoFood && view.stock.money > 0)).map((g) => ({ good: g.good, days: Math.floor(g.stock / -g.net) }));
  if (view.income.money < 0) out.push({ good: 'money', days: Math.floor(view.stock.money / -view.income.money) });
  return out.filter((r) => r.days <= WARN_DAYS).sort((a, b) => a.days - b.days);
}
