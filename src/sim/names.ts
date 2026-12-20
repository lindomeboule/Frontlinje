import { nextU32, type RngState } from './rng';

const FIRST = [
  'Väst', 'Öst', 'Norr', 'Söder', 'Grå', 'Svart', 'Vit', 'Röd', 'Gyllen', 'Silver',
  'Järn', 'Sten', 'Björk', 'Ek', 'Gran', 'Tall', 'Asp', 'Lind', 'Hassel', 'Rönn',
  'Varg', 'Björn', 'Örn', 'Korp', 'Hjort', 'Räv', 'Falk', 'Trast', 'Lax', 'Säl',
  'Storm', 'Dimm', 'Frost', 'Sol', 'Mån', 'Stjärn', 'Glim', 'Brand', 'Ås', 'Klipp',
  'Hög', 'Djup', 'Lång', 'Bred', 'Mörk', 'Ljus',
];
const LAST = [
  'mark', 'vik', 'holm', 'berg', 'dal', 'fors', 'hed', 'lund', 'näs', 'ö',
  'strand', 'by', 'torp', 'borg', 'hamn', 'sjö', 'å', 'ås', 'ryd', 'sund',
  'fält', 'skog', 'kulle', 'bro', 'gård', 'slätt',
];

/** `count` unique invented place names. */
export function makeNames(s: RngState, count: number): string[] {
  const all: string[] = [];
  for (const a of FIRST) for (const b of LAST) all.push(a + b);
  if (count > all.length) throw new Error(`cannot make ${count} unique names`);
  for (let i = all.length - 1; i > 0; i--) {
    const j = nextU32(s) % (i + 1);
    const t = all[i];
    all[i] = all[j];
    all[j] = t;
  }
  return all.slice(0, count);
}
