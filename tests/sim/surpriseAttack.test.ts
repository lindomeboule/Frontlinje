import { deserialize, serialize } from '../../src/app/save';
import { applyOrder, step, viewFor, type GameState } from '../../src/sim';
import { SCORE_RULES, CAPITAL_BACK_MORALE, CAPITAL_LOST_MORALE, OPINION_SURPRISE } from '../../src/sim/balance';
import { relationOf, setRelation } from '../../src/sim/relations';
import { dragPlan } from '../../src/game/map/dragMarch';
import { foesOnWay, withSurprise } from '../../src/game/map/surprise';
import { tiny } from './helpers';

/** the row of four provinces, at peace */
const peace = (): GameState => { const g = tiny(); setRelation(g, 0, 1, 'peace'); return g; };
const run = (g: GameState, until: () => boolean) => { for (let i = 0; i < 2000 && !until(); i++) step(g); expect(until()).toBe(true); };

test('an army marches into a country at peace, and the war begins when it crosses into it', () => {
  const g = peace();
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 }).ok).toBe(false);
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2, surprise: [1] })).toEqual({ ok: true });
  run(g, () => g.armies[0].at === 1);
  expect(relationOf(g, 0, 1)).toBe('peace');
  // a save in the middle of it goes on the same way
  g.armies = deserialize(serialize(g)).armies;
  run(g, () => g.armies[0].at === 2);
  expect(relationOf(g, 0, 1)).toBe('war');
  expect(g.events.find((e) => e.type === 'warDeclared')).toMatchObject({ nation: 0, target: 1, surprise: true });
  expect(g.opinion[1][0]).toBeLessThan(OPINION_SURPRISE);
  step(g);
  expect(g.provinces[2].owner).toBe(0);
  expect(g.armies[0].sneak).toBeUndefined();
});

test('a player is safe from it during the peace at the start, also when the army is on its way already', () => {
  const g = peace();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2, surprise: [1] });
  g.rules = { ...g.rules, peaceDays: 5 };
  g.nations[1].isHuman = true;
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2, surprise: [1] }).ok).toBe(false);
  run(g, () => g.armies[0].path.length === 0);
  expect([g.armies[0].at, relationOf(g, 0, 1)]).toEqual([1, 'peace']);
});

test('a new order without it forgets the attack, and nonsense is refused', () => {
  const g = peace();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2, surprise: [1] });
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  expect(g.armies[0].sneak).toBeUndefined();
  for (const surprise of [[9], ['x'], 1] as never[]) expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2, surprise }).ok).toBe(false);
});

test('the map knows which countries it would mean war with, and asks for it', () => {
  const g = peace(), v = viewFor(g, 0), a = v.armies.find((x) => x.id === 0)!;
  expect(foesOnWay(v, a, 1)).toEqual([]);
  expect(foesOnWay(v, a, 2)).toEqual([1]);
  expect(withSurprise(v, { type: 'move', nation: 0, army: 0, to: 2 })).toMatchObject({ surprise: [1] });
  expect(withSurprise(v, { type: 'move', nation: 0, army: 0, to: 1 })).not.toHaveProperty('surprise');
  expect(dragPlan(v, a, [60, 0], 0.2, 2, false)).toMatchObject({ attack: true, order: { to: 2, surprise: [1] }, odds: { odds: 'free' } });
  const w = viewFor(tiny(), 0);
  expect(dragPlan(w, w.armies.find((x) => x.id === 0)!, [60, 0], 0.2, 2, false).attack).toBeUndefined();
});

test('a lost capital costs the whole country morale, once, and taking it back gives some again', () => {
  const g = tiny();
  g.rules = SCORE_RULES;
  g.provinces[2].morale = 80;
  g.armies[0].at = 3;
  g.armies.splice(1);
  step(g);
  expect(g.provinces[3].owner).toBe(0);
  expect(g.provinces[2].morale).toBe(80 - CAPITAL_LOST_MORALE);
  expect(g.nations[1]).toMatchObject({ capital: 2, lostCapital: 3 });
  // it comes back with an army
  g.armies = [{ ...g.armies[0], id: 5, owner: 1, at: 3, path: [], inBattle: false }];
  step(g);
  expect(g.nations[1].capital).toBe(3);
  expect(g.nations[1].lostCapital).toBeUndefined();
  expect(g.provinces[2].morale).toBe(80 - CAPITAL_LOST_MORALE + CAPITAL_BACK_MORALE);
  expect(g.events.filter((e) => e.type === 'capital').map((e) => (e.type === 'capital' ? e.what : ''))).toEqual(['lost', 'back']);
});
