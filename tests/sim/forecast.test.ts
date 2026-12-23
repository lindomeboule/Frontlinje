import { forecast, step, UNIT_HP, viewFor, type GameState } from '../../src/sim';
import { marchOdds } from '../../src/game/map/odds';
import { dragPlan } from '../../src/game/map/dragMarch';
import { tiny } from './helpers';

/** my army of `mine` infantry next to theirs of `theirs`, standing in P2 */
function face(mine: number, theirs: number): GameState {
  const g = tiny();
  g.armies[0].at = 1;
  g.armies[0].hp.infantry = mine * UNIT_HP.infantry;
  g.armies[1].at = 2;
  g.armies[1].hp.infantry = theirs * UNIT_HP.infantry;
  return g;
}
const ask = (g: GameState, how = {}) => { const v = viewFor(g, 0); return forecast(v, v.armies.find((a) => a.id === 0)!, 2, how); };

test('many against few is good, few against many is bad', () => {
  expect(ask(face(30, 5))!.odds).toBe('good');
  expect(ask(face(5, 30))).toMatchObject({ odds: 'poor', units: 5, lost: 5 });
});

test('the answer agrees with the battle that follows', () => {
  for (const [mine, theirs] of [[30, 5], [20, 10], [5, 30], [8, 16]]) {
    const g = face(mine, theirs), f = ask(g)!;
    g.armies[0].at = 2;
    for (let i = 0; i < 3000 && g.armies.length > 1; i++) step(g);
    expect(f.odds, `${mine} against ${theirs}`).toBe(g.armies[0].owner === 0 ? 'good' : 'poor');
  }
});

test('a fortress and a river make it worse', () => {
  const g = face(20, 12), plain = ask(g)!;
  expect(ask(g, { river: true })!.lost!).toBeGreaterThanOrEqual(plain.lost!);
  g.provinces[2].buildings = ['fortress'];
  g.provinces[2].levels = { fortress: 4 };
  expect(ask(g)!.lost!).toBeGreaterThan(plain.lost!);
});

test('nothing hidden is given away, and there are no odds without a fight', () => {
  const g = face(20, 12), v = viewFor(g, 0), army = v.armies.find((a) => a.id === 0)!;
  delete v.armies.find((a) => a.id === 1)!.composition;
  expect(forecast(v, army, 2)).toEqual({ odds: 'unknown' });
  expect(forecast(viewFor(g, 0), army, 0)).toBeNull();
  v.provinces[3].visible = false;
  expect(forecast(v, army, 3)).toEqual({ odds: 'unknown' });
  g.armies.pop();
  expect(ask(g)).toEqual({ odds: 'free' });
});

test('looking changes nothing', () => {
  const g = face(20, 12), v = viewFor(g, 0), before = JSON.stringify(v);
  forecast(v, v.armies[0], 2, { river: true, track: true });
  expect(JSON.stringify(v)).toBe(before);
});

test('dragging an army to an enemy town shows the odds, to a town of its own none', () => {
  const v = viewFor(face(30, 5), 0), army = v.armies.find((a) => a.id === 0)!;
  expect(marchOdds(v, army, 2, false)).toMatchObject({ odds: 'good', text: expect.stringMatching(/^Good odds · may cost \d+ of 30 units$/) });
  expect(dragPlan(v, army, [60, 0], 0.2, 2, false).odds?.odds).toBe('good');
  expect(dragPlan(v, army, [0, 0], 0.2, 0, false).odds).toBeUndefined();
});
