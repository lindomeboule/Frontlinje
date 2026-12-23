// What a price lacks, in words. Pure: no React, no DOM.
import { neededFor, STOCK_KEYS, type Recruit, type Resource, type Stock } from '../sim';
import { STOCK_NAME } from './words';

export interface Missing {
  good: Resource | 'money';
  amount: number;
}

/** The goods a stock falls short of for a price, in the usual order, with how much is lacking. */
export function missingFor(cost: Partial<Stock>, stock: Stock): Missing[] {
  const out: Missing[] = [];
  for (const good of STOCK_KEYS) {
    const amount = (cost[good] ?? 0) - stock[good];
    if (amount > 0) out.push({ good, amount });
  }
  return out;
}

/** "needs 20 more iron", or "needs 20 more iron and more" when several goods fall short. */
export function missingText(m: Missing[]): string {
  if (!m.length) return '';
  return `needs ${m[0].amount} more ${STOCK_NAME[m[0].good]}${m.length > 1 ? ' and more' : ''}`;
}

/** What to build before a unit can be recruited. */
export function unlockText(unit: Recruit): string {
  const { building, level } = neededFor(unit), article = building === 'airfield' ? 'an' : 'a';
  if (level > 1) return `Needs ${building === 'barracks' ? 'barracks' : `${article} ${building}`} of level ${level}`;
  return building === 'barracks' ? 'Build barracks' : `Build ${article} ${building}`;
}
