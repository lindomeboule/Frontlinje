// What a price lacks, in words. Pure: no React, no DOM.
import { STOCK_KEYS, UNIT_NEEDS, type Resource, type Stock, type UnitType } from '../sim';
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
export function unlockText(unit: UnitType): 'Build barracks' | 'Build a factory' | 'Build a harbour' {
  const needs = UNIT_NEEDS[unit];
  return needs === 'barracks' ? 'Build barracks' : needs === 'harbour' ? 'Build a harbour' : 'Build a factory';
}
