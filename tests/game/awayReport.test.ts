import { awayFigures, awayReport } from '../../src/game/awayReport';
import { viewFor, type GameEvent } from '../../src/sim';
import { tiny } from '../sim/helpers';

// tiny(): provinces 0-1 are mine (nation 0), 2-3 are nation 1's, at war
const report = (events: GameEvent[], change: (g: ReturnType<typeof tiny>) => void = () => {}) => {
  const g = tiny();
  change(g);
  return awayReport(viewFor(g, 0), { since: 0, events });
};
const part = (r: ReturnType<typeof report>, name: string) => r.parts.find((p) => p.part === name)?.lines.map((l) => l.text);

test('land counts by who had it before and who has it now', () => {
  const take = (nation: number, from: number, province: number, tick: number): GameEvent => ({ tick, type: 'conquered', nation, from, province });
  const r = report([take(1, 0, 1, 1), take(0, 1, 2, 2), take(1, 0, 0, 3), take(0, 1, 0, 4), take(0, 1, 3, 5), take(1, 0, 3, 6)], (g) => {
    g.provinces[1].owner = 1;
    g.provinces[2].owner = 0;
  });
  expect(part(r, 'lost')).toEqual(['P1, to Ett', 'P3, taken and lost again']);
  expect(part(r, 'won')).toEqual(['P2, from Ett', 'P0, lost and taken back']);
  expect(r.rest).toEqual([]);
});

test('trouble comes first, and the same trouble is told once', () => {
  const r = report([
    { tick: 1, type: 'built', nation: 0, province: 0, building: 'barracks' },
    { tick: 2, type: 'unpaid', nation: 0 }, { tick: 146, type: 'unpaid', nation: 0 },
    { tick: 150, type: 'warDeclared', nation: 1, target: 0 },
  ]);
  expect(r.parts.map((p) => p.part)).toEqual(['urgent', 'work']);
  expect(r.parts[0].lines).toHaveLength(2);
  expect(r.parts[0].lines[0]).toMatchObject({ province: 3 }); // the capital of who declared it
  expect(r.parts[0].lines[1].province).toBeUndefined();
});

test('an offer that has been answered or has run out is not urgent any more', () => {
  const e: GameEvent = { tick: 1, type: 'proposed', nation: 1, target: 0, kind: 'peace' };
  expect(report([e]).parts).toEqual([]);
  expect(report([e]).rest).toHaveLength(1);
  expect(part(report([e], (g) => { g.proposals = [{ id: 0, from: 1, to: 0, kind: 'peace', tick: 1 } as never]; }), 'urgent')).toHaveLength(1);
});

test('battles are one line a province with what was lost, and only the player\'s own', () => {
  const r = report([
    { tick: 1, type: 'battle', nations: [0, 1], province: 2 }, { tick: 9, type: 'battle', nations: [0, 1], province: 2 },
    { tick: 10, type: 'armyDestroyed', nation: 1, province: 2 }, { tick: 11, type: 'armyDestroyed', nation: 0, province: 2 }, { tick: 12, type: 'armyDestroyed', nation: 1, province: 2 },
  ]);
  expect(r.parts).toHaveLength(1);
  expect(r.parts[0].lines).toMatchObject([{ text: 'P2, against Ett', note: 'You lost 1 army, they lost 2 armies', province: 2 }]);
});

test('finished work is one line a province and leads to its orders', () => {
  const events: GameEvent[] = [
    { tick: 1, type: 'recruited', nation: 0, province: 0, unit: 'infantry' }, { tick: 2, type: 'recruited', nation: 0, province: 0, unit: 'infantry' },
    { tick: 3, type: 'built', nation: 0, province: 1, building: 'barracks', level: 2 }, { tick: 4, type: 'arrived', nation: 0, army: 0, province: 1 },
  ];
  const r = report(events);
  expect(r.parts[0].lines).toMatchObject([{ text: 'Infantry ×2', note: 'P0', to: 'recruit' }, { text: 'Barracks, level 2', note: 'P1', to: 'build' }]);
  expect(r.rest.map((l) => l.text)).toEqual(['Your army reached P1.']);
  expect(awayFigures(events, r, 0).map((f) => `${f.n} ${f.label}`)).toEqual(['1 built', '2 new units']);
});

test('nothing at all is an empty report', () => expect(report([])).toEqual({ parts: [], rest: [] }));
