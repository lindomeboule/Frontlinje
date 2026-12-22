import { KEPT_NEIGHBOURS, neighboursOf, seatOf } from '../../src/world/seats';
import { isPlayable, WORLD } from '../../src/world/world';
import { MAX_PLAYERS } from '../../src/match/settings';

const id = (name: string) => WORLD.nations.findIndex((n) => n.name === name);
const playable = WORLD.nations.map((_, i) => i).filter((i) => isPlayable(i));

test('everyCountryAPersonCanLeadHasTwoNeighbours', () => {
  expect(playable.filter((i) => neighboursOf(i).size < KEPT_NEIGHBOURS)).toEqual([]);
  for (const i of playable) expect(seatOf(i, new Set())).toBe('free');
});

test('twoNeighboursOfAPlayerStayTheComputers', () => {
  const sweden = id('Sweden'), around = [...neighboursOf(sweden)], taken = new Set([sweden]);
  expect(seatOf(sweden, taken)).toBe('taken');
  // whoever comes next may take from around Sweden only while two are left
  for (const n of around) if (seatOf(n, taken) === 'free') taken.add(n);
  expect(around.filter((n) => !taken.has(n)).length).toBeGreaterThanOrEqual(KEPT_NEIGHBOURS);
  for (const n of around) expect(seatOf(n, taken)).not.toBe('free');
  expect(seatOf(id('Luxembourg'), new Set())).toBe('computer');
});

test('theLargestMatchFindsRoomInWhateverOrderTheyCome', () => {
  let x = 7;
  const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let round = 0; round < 40; round++) {
    const taken = new Set<number>();
    for (const n of playable.map((n) => [rnd(), n]).sort((a, b) => a[0] - b[0]).map(([, n]) => n)) if (seatOf(n, taken) === 'free') taken.add(n);
    expect(taken.size).toBeGreaterThanOrEqual(MAX_PLAYERS);
    for (const n of taken) expect([...neighboursOf(n)].filter((o) => !taken.has(o)).length).toBeGreaterThanOrEqual(KEPT_NEIGHBOURS);
  }
});
