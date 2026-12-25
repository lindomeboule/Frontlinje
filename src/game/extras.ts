// What makes a province give more (or less) than it would by itself, each cause by name. No React.
import { landItself, MOOD_USUAL } from '../sim/economy';
import { developed, FACTORY_PERCENT, levelOf, TRADE_PERCENT, WORKS_PERCENT } from '../sim/buildings';
import { HERO_PERCENT } from '../sim/balance';
import { RICHES_PERCENT } from '../sim/places';
import type { ProvinceView } from '../sim';
import { PLACE_NAME } from './places';
import { buildingName, HERO_NAME, STOCK_NAME } from './words';

export interface Extra { from: string; percent: number; of: string }

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** `region`: percent for a region held whole; `country`: percent for the factories of the whole country; `today`: percent of the usual the day leaves; `mood`: how the whole country feels */
export function extrasOf(p: Pick<ProvinceView, 'buildings' | 'levels' | 'resource' | 'hero' | 'place'> & { id?: number }, region: number, country: number, today: { goods: number; money: number }, mood = MOOD_USUAL): Extra[] {
  const good = STOCK_NAME[p.resource], out: Extra[] = [];
  const add = (from: string, percent: number, of: string) => percent !== 0 && out.push({ from, percent, of });
  const works = levelOf(p, 'works'), factory = levelOf(p, 'factory'), trade = levelOf(p, 'trade');
  if (p.place === 'riches') add(PLACE_NAME.riches, RICHES_PERCENT - 100, good);
  if (works) add(cap(buildingName('works', p.resource)), WORKS_PERCENT[works - 1], good);
  if (factory) add('Factory here', FACTORY_PERCENT[factory - 1], good);
  add('All that is built here', developed(p), `${good} and money`);
  add('All your factories', country, good);
  add('Whole region', region, `${good} and money`);
  if (trade) add(cap(buildingName('trade', p.resource)), TRADE_PERCENT[trade - 1], 'money');
  if (p.hero === 'finch') add(HERO_NAME.finch, HERO_PERCENT.finch - 100, `${good} and money`);
  if (today.goods === today.money) add('Today', today.goods - 100, `${good} and money`);
  else {
    add('Today', today.goods - 100, good);
    add('Today', today.money - 100, 'money');
  }
  add('The mood of the country', (mood - MOOD_USUAL) / 10, `${good} and money`);
  add('The land itself', landItself(p.id, 'goods') / 10, good);
  add('The land itself', landItself(p.id, 'money') / 10, 'money');
  return out;
}
