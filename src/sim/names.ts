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

/**
 * A nation's name inside a sentence. Titled names ("Kingdom of Westwick") take "the" ("the Kingdom of
 * Westwick"); plain ones ("Poland") stand as they are. `capital` is for the start of a sentence.
 */
export function theNation(name: string, capital = false): string {
  const titled = /^[A-Z][a-z]+ of /.test(name);
  if (!titled) return name;
  return (capital ? 'The ' : 'the ') + name;
}

/** "A", "A and B", "A, B and C" */
export function joinNames(list: string[]): string {
  return list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}
