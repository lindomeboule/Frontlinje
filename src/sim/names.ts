import { nextU32, type RngState } from './rng';

const FIRST = [
  'West', 'East', 'North', 'South', 'Grey', 'Black', 'White', 'Red', 'Gold', 'Silver',
  'Iron', 'Stone', 'Birch', 'Oak', 'Pine', 'Ash', 'Elm', 'Alder', 'Hazel', 'Rowan',
  'Wolf', 'Bear', 'Eagle', 'Raven', 'Stag', 'Fox', 'Hawk', 'Thrush', 'Salmon', 'Seal',
  'Storm', 'Mist', 'Frost', 'Sun', 'Moon', 'Star', 'Ember', 'Flint', 'Crag', 'High',
  'Deep', 'Long', 'Broad', 'Dark', 'Bright',
];
const LAST = [
  'mark', 'wick', 'holm', 'berg', 'dale', 'force', 'heath', 'grove', 'ness', 'isle',
  'strand', 'by', 'thorpe', 'burg', 'haven', 'mere', 'brook', 'ridge', 'sound', 'field',
  'wood', 'hill', 'bridge', 'ford', 'moor', 'fell',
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

/** world names that read with "the" (from the English worldData nation names) */
const TAKES_THE = new Set([
  'United Kingdom', 'USA', 'United Arab Emirates', 'Netherlands', 'Bahamas', 'Philippines', 'Gambia',
  'Central African Republic', 'Dominican Republic', 'Solomon Islands', 'Falkland Islands', 'Ivory Coast',
  'Congo', 'DR Congo', 'Western Sahara', 'Danelaw', 'Abbasid Caliphate', 'Aghlabid Emirate',
]);

/**
 * A nation's name inside a sentence. Titled names ("Kingdom of Westwick") take "the" ("the Kingdom of
 * Westwick"); plain ones ("Poland") stand as they are. `capital` is for the start of a sentence.
 */
export function theNation(name: string, capital = false): string {
  if (!/^(?:[A-Z][a-z]+ )+of /.test(name) && !TAKES_THE.has(name)) return name;
  return (capital ? 'The ' : 'the ') + name;
}

/** "A", "A and B", "A, B and C"; with an Oxford comma when a name holds "and" itself */
export function joinNames(list: string[]): string {
  if (list.length <= 1) return list[0] ?? '';
  const comma = list.length > 2 && list.some((n) => n.includes(' and ')) ? ',' : '';
  return `${list.slice(0, -1).join(', ')}${comma} and ${list[list.length - 1]}`;
}
