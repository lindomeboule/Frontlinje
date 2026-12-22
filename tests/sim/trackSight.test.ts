import { noUnits } from '../../src/sim';
import { compactView } from '../../src/match/compact';
import { applyOrder } from '../../src/sim/orders';
import { step } from '../../src/sim/step';
import type { GameState } from '../../src/sim/types';
import { viewFor } from '../../src/sim/view';
import { tiny } from './helpers';

function addTrack(g: GameState, a: number, b: number): void {
  for (const [x, y] of [[a, b], [b, a]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
}

/** nation 0's army marches 0 → 1 by track; nation 1 (at war) owns 2 and so sees province 1 but not 0 */
function march(): GameState {
  const g = tiny();
  g.armies.pop();
  addTrack(g, 0, 1);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  return g;
}

/** a third nation, allied to nation 0 and at war with nation 1 */
function withAlly(g: GameState): GameState {
  g.nations.push({ ...g.nations[1], id: 2, name: 'Två', capital: 3 });
  g.relations = ['war', 'alliance', 'war'];
  g.peaceMade = [-1, -1, -1];
  g.opinion = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  return g;
}

const LENGTH = 30000;
const seen = (g: GameState, nation: number) => viewFor(g, nation).armies.find((a) => a.id === 0);

test('trackArmyHiddenFromNeighbour', () => {
  const g = march();
  g.armies[0].progressM = LENGTH * 0.74;
  expect(seen(g, 1)).toBeUndefined();
  expect(seen(g, 0)).toBeDefined();
});

test('trackArmyShowsInLastQuarter', () => {
  const g = march();
  g.armies[0].progressM = LENGTH * 0.75;
  const a = seen(g, 1)!;
  expect(a).toBeDefined();
  expect(a.onTrack).toBe(true);
});

test('lastQuarterIsSeenOnlyByWhoSeesTheDestination', () => {
  // marching 1 → 0: nation 1 sees province 1 (where it stands) but not 0 (where it goes)
  const g = tiny();
  g.armies.pop();
  addTrack(g, 0, 1);
  g.armies[0].at = 1;
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 0, tracks: true });
  g.armies[0].progressM = LENGTH * 0.9;
  expect(seen(g, 1)).toBeUndefined();
});

test('allySeesTrackArmyAllTheWay', () => {
  const g = withAlly(march());
  g.armies[0].hp = { ...noUnits(), infantry: 25, cavalry: 0, artillery: 10, armored: 0 };
  g.armies[0].progressM = 100;
  const a = seen(g, 2)!;
  expect(a).toBeDefined();
  expect(a.composition).toEqual({ ...noUnits(), infantry: 3, cavalry: 0, artillery: 1, armored: 0 });
  expect(a.routes).toEqual(['track']);
  expect(a.path).toEqual([1]);
});

test('enemyGetsNoComposition', () => {
  const g = withAlly(march());
  g.armies[0].progressM = LENGTH * 0.8;
  g.armies[0].returning = true;
  g.armies[0].surprise = true;
  g.armies[0].path = [1, 2];
  g.armies[0].routes = ['track', 'road'];
  const a = seen(g, 1)!;
  for (const k of ['composition', 'routes', 'surprise', 'returning']) expect(k in a).toBe(false);
  expect(a.path).toEqual([1]); // only the next step
  const wire = compactView(viewFor(g, 1));
  const back = JSON.parse(JSON.stringify(wire)).armies[0];
  for (const k of ['composition', 'routes', 'surprise', 'returning']) expect(k in back).toBe(false);
  // neutral too
  g.relations = ['peace', 'alliance', 'war'];
  const n = seen(g, 1)!;
  expect('composition' in n).toBe(false);
  // an ally gets everything the view carries, and it survives JSON
  const ally = JSON.parse(JSON.stringify(viewFor(g, 2))).armies[0];
  expect(ally.composition.infantry).toBe(5);
  expect(ally.path).toEqual([1, 2]);
});

test('returningArmyOnTrackStaysHiddenUntilThreeQuarters', () => {
  const g = march();
  g.armies[0].progressM = LENGTH * 0.5;
  applyOrder(g, { type: 'turnBack', nation: 0, army: 0 });
  expect(g.armies[0].returning).toBe(true);
  // now at 1, heading for 0 with half the track behind it: hidden from nation 1, which sees province 1
  expect(seen(g, 1)).toBeUndefined();
  expect(seen(g, 0)).toBeDefined();
  // and in its last quarter it shows to whoever sees where it is going (nation 0 does; nation 1 does not)
  g.armies[0].progressM = LENGTH * 0.8;
  expect(seen(g, 1)).toBeUndefined();
  // the other way round: heading for 1 it shows to nation 1
  const h = march();
  h.armies[0].progressM = LENGTH * 0.5;
  applyOrder(h, { type: 'turnBack', nation: 0, army: 0 });
  h.armies[0].at = 0;
  h.armies[0].path = [1];
  h.armies[0].progressM = LENGTH * 0.5;
  expect(seen(h, 1)).toBeUndefined();
  h.armies[0].progressM = LENGTH * 0.8;
  expect(seen(h, 1)).toBeDefined();
});

test('standingArmySeenAsToday', () => {
  const g = tiny();
  g.armies.pop();
  g.armies[0].at = 1;
  const a = seen(g, 1)!;
  expect(a).toBeDefined();
  expect(a.onTrack).toBe(false);
  expect(a.path).toEqual([]);
  expect('composition' in a).toBe(false);
  g.armies[0].at = 0;
  expect(seen(g, 1)).toBeUndefined();
});

test('roadArmyStillSeenByNeighbour', () => {
  const g = tiny();
  g.armies.pop();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  step(g);
  expect(seen(g, 1)!.onTrack).toBe(false);
});

// fog of war by distance: viewer is nation 0; the enemy army stands in province 2, next to our province 1
function enemyAt2(): GameState {
  const g = tiny();
  g.armies[1].at = 2;
  g.armies[1].hp = { ...noUnits(), infantry: 25, cavalry: 0, artillery: 10, armored: 0 };
  return g;
}
const enemy = (g: GameState) => viewFor(g, 0).armies.find((a) => a.id === 1)!;

test('nearEnemyShowsComposition', () => {
  const g = enemyAt2();
  g.armies[0].at = 1; // own army in the province next door
  const e = enemy(g);
  expect(e.units).toBe(4);
  expect(e.composition).toEqual({ ...noUnits(), infantry: 3, cavalry: 0, artillery: 1, armored: 0 });
  expect('size' in e).toBe(false);
  expect('routes' in e || 'surprise' in e || 'returning' in e).toBe(false);
});

test('farEnemyShowsSizeBandOnly', () => {
  const g = enemyAt2();
  g.armies[0].at = 0; // two provinces from it; province 2 is still in sight through our province 1
  g.provinces[1].owner = 0;
  const e = enemy(g);
  expect(e.size).toBe('small');
  expect('units' in e).toBe(false);
  expect('composition' in e).toBe(false);
  const wire = JSON.parse(JSON.stringify(compactView(viewFor(g, 0)))).armies.find((a: { id: number }) => a.id === 1);
  for (const k of ['units', 'composition', 'speedM']) expect(k in wire).toBe(false);
  expect(wire.size).toBe('small');
});

test('allyArmyMakesEnemyNear', () => {
  const g = withAlly(enemyAt2());
  g.armies.push({ id: 2, owner: 2, hp: { ...noUnits(), infantry: 50, cavalry: 0, artillery: 0, armored: 0 }, at: 1, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  g.armies[0].at = 0;
  expect(enemy(g).composition).toBeDefined();
});

test('marchingArmyOnALinkAtTheEnemyMakesItNear', () => {
  const g = enemyAt2();
  g.armies[0].at = 0;
  g.armies[0].path = [1];
  expect(enemy(g).size).toBe('small'); // the link 0–1 does not touch province 2
  g.armies[0].at = 1;
  g.armies[0].path = [0];
  expect(enemy(g).composition).toBeDefined();
});

test('bandBoundaries', () => {
  const g = enemyAt2();
  g.armies[0].at = 0;
  for (const [units, size] of [[1, 'small'], [5, 'small'], [6, 'medium'], [15, 'medium'], [16, 'large'], [40, 'large']] as const) {
    g.armies[1].hp = { ...noUnits(), infantry: units * 10, cavalry: 0, artillery: 0, armored: 0 };
    expect(enemy(g).size).toBe(size);
  }
});
