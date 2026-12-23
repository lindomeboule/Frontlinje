import { deserialize, serialize } from '../../src/app/save';
import { applyOrder, step, STEPS_PER_DAY, unitCount, viewFor, type GameState } from '../../src/sim';
import { DAYS_HERO_AWAY, HERO_TRAVEL_STEPS, UNIT_HP } from '../../src/sim/balance';
import { armyMarker } from '../../src/game/map/marks';
import { tiny } from './helpers';

const game = (): GameState => tiny();
const run = (g: GameState, n: number) => { for (let i = 0; i < n; i++) step(g); };
const lone = (g: GameState) => g.armies.find((a) => a.hp.hero > 0);
/** falk stands alone in P1 */
const sent = (): GameState => {
  const g = game();
  expect(applyOrder(g, { type: 'hero', nation: 0, hero: 'falk', province: 1, alone: true })).toEqual({ ok: true });
  run(g, HERO_TRAVEL_STEPS + 1);
  expect(lone(g)).toMatchObject({ owner: 0, at: 1, hero: 'falk' });
  return g;
};

test('a hero comes to a province in a day and stands there as a troop of one', () => {
  const g = sent(), v = viewFor(g, 0), a = v.armies.find((x) => x.composition?.hero)!;
  expect(a).toMatchObject({ units: 1, hero: 'falk' });
  expect(armyMarker(v, a, { selected: false, canOrder: true })).toMatchObject({ lead: 'hero', hero: 'falk' });
  expect(g.nations[0].heroes).toEqual([expect.objectContaining({ hero: 'falk', army: a.id })]);
  expect(deserialize(serialize(g)).armies.find((x) => x.id === a.id)!.hp.hero).toBe(UNIT_HP.hero);
});

test('it marches, beats a small army and takes the town', () => {
  const g = sent();
  g.armies.find((a) => a.owner === 1)!.at = 2;
  g.armies.find((a) => a.owner === 1)!.hp.infantry = 20;
  expect(applyOrder(g, { type: 'move', nation: 0, army: lone(g)!.id, to: 2 }).ok).toBe(true);
  run(g, 3 * STEPS_PER_DAY);
  expect(g.provinces[2].owner).toBe(0);
  expect(lone(g)).toBeDefined();
});

test('beaten by many it is away for some days', () => {
  const g = sent();
  g.armies.find((a) => a.owner === 1)!.at = 2;
  g.armies.find((a) => a.owner === 1)!.hp.infantry = 300;
  applyOrder(g, { type: 'move', nation: 0, army: lone(g)!.id, to: 2 });
  run(g, 2 * STEPS_PER_DAY);
  expect(lone(g)).toBeUndefined();
  expect(applyOrder(g, { type: 'hero', nation: 0, hero: 'falk', province: 1, alone: true }).ok).toBe(false);
  run(g, DAYS_HERO_AWAY * STEPS_PER_DAY);
  expect(applyOrder(g, { type: 'hero', nation: 0, hero: 'falk', province: 0, alone: true }).ok).toBe(true);
});

test('it joins an army and leaves it again, at once when they stand together', () => {
  const g = sent();
  const troops = g.armies.find((a) => a.owner === 0 && a.hp.infantry > 0)!, before = unitCount(troops);
  troops.at = 1;
  expect(applyOrder(g, { type: 'merge', nation: 0, army: lone(g)!.id, into: troops.id })).toEqual({ ok: true });
  expect([unitCount(troops), troops.hero, lone(g)]).toEqual([before, 'falk', undefined]);
  expect(applyOrder(g, { type: 'hero', nation: 0, hero: 'falk', alone: true })).toEqual({ ok: true });
  expect(troops.hero).toBeUndefined();
  expect(lone(g)).toMatchObject({ at: 1, hero: 'falk' });
  // the other way round: the troops join the hero
  expect(applyOrder(g, { type: 'merge', nation: 0, army: troops.id, into: lone(g)!.id })).toEqual({ ok: true });
  expect(g.armies.find((a) => a.owner === 0)).toMatchObject({ hero: 'falk', hp: { hero: 0, infantry: before * UNIT_HP.infantry } });
});

test('called home it leaves the map, and recruits do not gather round it', () => {
  const g = sent();
  g.provinces[1].recruiting = { unit: 'infantry', done: g.tick };
  step(g);
  expect(unitCount(lone(g)!)).toBe(1);
  applyOrder(g, { type: 'hero', nation: 0, hero: 'falk' });
  expect(lone(g)).toBeUndefined();
  expect(applyOrder(g, { type: 'recruit', nation: 0, province: 0, unit: 'hero' }).ok).toBe(false);
});

test('two heroes do not share an army, and a marching army cannot drop its hero', () => {
  const g = sent();
  g.nations[0].heroSlots = 2;
  const troops = g.armies.find((a) => a.owner === 0 && a.hp.infantry > 0)!;
  troops.at = 1;
  applyOrder(g, { type: 'hero', nation: 0, hero: 'moreau', army: troops.id });
  run(g, HERO_TRAVEL_STEPS + 1);
  expect(applyOrder(g, { type: 'merge', nation: 0, army: lone(g)!.id, into: troops.id }).ok).toBe(false);
  applyOrder(g, { type: 'move', nation: 0, army: troops.id, to: 0 });
  step(g);
  expect(applyOrder(g, { type: 'hero', nation: 0, hero: 'moreau', alone: true }).ok).toBe(false);
});
