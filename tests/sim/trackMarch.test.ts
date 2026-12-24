import { applyOrder } from '../../src/sim/orders';
import { sendHome } from '../../src/sim/relations';
import { step } from '../../src/sim/step';
import { hasTrack } from '../../src/sim/tracks';
import type { GameState } from '../../src/sim/types';
import { tiny } from './helpers';

/** a track beside the road a–b, both directions */
function addTrack(g: GameState, a: number, b: number): void {
  for (const [x, y] of [[a, b], [b, a]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
}

/** a lone army of nation 0 at province 0 with a track to 1; the enemy army is taken out of the way */
function lone(): GameState {
  const g = tiny();
  g.armies.pop();
  addTrack(g, 0, 1);
  return g;
}

/** steps until the army has no path left; returns the number of steps taken */
function ticksToStop(g: GameState): number {
  const start = g.tick;
  for (let i = 0; i < 2000 && g.armies[0].path.length; i++) step(g);
  return g.tick - start;
}

test('trackIsHalfSpeed', () => {
  const road = lone();
  applyOrder(road, { type: 'move', nation: 0, army: 0, to: 1 });
  const n = ticksToStop(road);
  const track = lone();
  applyOrder(track, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  expect(track.armies[0].routes).toEqual(['track']);
  const m = ticksToStop(track);
  expect(Math.abs(m - 2 * n)).toBeLessThanOrEqual(1);
});

test('railwayDoesNotHelpTrack', () => {
  const plain = lone();
  applyOrder(plain, { type: 'move', nation: 0, army: 0, to: 1 });
  const slowRoad = ticksToStop(plain);

  const road = lone();
  road.provinces[0].buildings = ['railway'];
  applyOrder(road, { type: 'move', nation: 0, army: 0, to: 1 });
  expect(ticksToStop(road)).toBeLessThan(slowRoad);

  const plainTrack = lone();
  applyOrder(plainTrack, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  const slowTrack = ticksToStop(plainTrack);
  const track = lone();
  track.provinces[0].buildings = ['railway'];
  applyOrder(track, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  expect(ticksToStop(track)).toBe(slowTrack);
});

test('preferTracksPicksTrackWhereThereIsOne', () => {
  const g = lone();
  g.provinces[1].owner = 0;
  g.provinces[2].owner = 0;
  addTrack(g, 2, 3);
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3, tracks: true })).toEqual({ ok: true });
  const a = g.armies[0];
  expect(a.path).toEqual([1, 2, 3]);
  expect(a.routes).toEqual([1, 2, 3].map((to, i) => (hasTrack(g, [0, 1, 2][i], to) ? 'track' : 'road')));
  expect(a.routes).toEqual(['track', 'road', 'track']);
  // under way it keeps the step it is on; the new ones are planned afresh
  a.progressM = 1000;
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 });
  expect(a.routes).toEqual(['track', 'road', 'road']);
});

test('routeOrderSwitchesOneStep', () => {
  const g = lone();
  g.provinces[1].owner = 0;
  g.provinces[2].owner = 0;
  addTrack(g, 2, 3);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 });
  expect(g.armies[0].routes).toEqual(['road', 'road', 'road']);
  expect(applyOrder(g, { type: 'route', nation: 0, army: 0, step: 2, route: 'track' })).toEqual({ ok: true });
  expect(g.armies[0].routes).toEqual(['road', 'road', 'track']);
  expect(applyOrder(g, { type: 'route', nation: 0, army: 0, step: 2, route: 'road' })).toEqual({ ok: true });
  expect(g.armies[0].routes).toEqual(['road', 'road', 'road']);
});

test('routeOrderRefusesWithoutTrack', () => {
  const g = lone();
  g.provinces[1].owner = 0;
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
  const before = JSON.stringify(g);
  expect(applyOrder(g, { type: 'route', nation: 0, army: 0, step: 1, route: 'track' })).toEqual({
    ok: false,
    reason: 'There is no track there.',
  });
  expect(JSON.stringify(g)).toBe(before);
  expect(applyOrder(g, { type: 'route', nation: 0, army: 0, step: 5, route: 'road' }).ok).toBe(false);
});

test('oldSaveWithoutRoutesMarchesByRoad', () => {
  const g = lone();
  g.armies[0].path = [1];
  expect('routes' in g.armies[0]).toBe(false);
  expect(ticksToStop(g)).toBe(3);
  expect(g.armies[0].at).toBe(1);
});

/** two enemy armies about to cross the link 1–2 from opposite ends */
function crossing(routeA: 'road' | 'track', routeB: 'road' | 'track'): GameState {
  const g = tiny();
  addTrack(g, 1, 2);
  Object.assign(g.armies[0], { at: 1, path: [2], routes: [routeA], progressM: 16000 });
  Object.assign(g.armies[1], { at: 2, path: [1], routes: [routeB], progressM: 16000 });
  return g;
}

test('armiesMeetOnlyOnSameRoute', () => {
  const apart = crossing('road', 'track');
  step(apart);
  expect(apart.armies.every((a) => !a.inBattle)).toBe(true);
  expect(apart.events.filter((e) => e.type === 'battle')).toEqual([]);

  const roadBoth = crossing('road', 'road');
  step(roadBoth);
  expect(roadBoth.armies.every((a) => a.inBattle)).toBe(true);

  const trackBoth = crossing('track', 'track');
  step(trackBoth);
  expect(trackBoth.armies.every((a) => a.inBattle)).toBe(true);
});

/** nation 0 arrives in the defended province 2 on the next step */
function assault(route: 'road' | 'track'): GameState {
  const g = tiny();
  addTrack(g, 1, 2);
  g.provinces[1].owner = 0;
  g.armies[1].at = 2;
  Object.assign(g.armies[0], { at: 1, path: [2], routes: [route], progressM: 29900 });
  return g;
}

test('surpriseGivesFirstRoundOnly', () => {
  const road = assault('road');
  const track = assault('track');
  step(road);
  step(track);
  expect(track.armies[0].surprise).toBeUndefined(); // spent in the first round
  const lost = (g: GameState) => 50 - g.armies[1].hp.infantry;
  expect(lost(road)).toBeGreaterThan(0);
  expect(lost(track)).toBeGreaterThan(lost(road));

  // second round: same strength on both sides, so the same damage with the same dice
  const hp = (g: GameState) => g.armies.map((a) => ({ ...a.hp }));
  for (let i = 0; i < 6; i++) { step(road); step(track); }
  track.armies.forEach((a, i) => { a.hp = { ...road.armies[i].hp }; });
  expect(hp(track)).toEqual(hp(road));
  for (let i = 0; i < 6; i++) { step(road); step(track); }
  expect(hp(track)).toEqual(hp(road));
});

test('surpriseIsSetOnArrivalByTrackAndEndsWhenMovingOn', () => {
  const g = lone();
  g.provinces[1].owner = 0;
  g.tick = 2; // not on the hour when it arrives, when unspent surprise is dropped
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  g.armies[0].progressM = 29900;
  step(g);
  expect(g.armies[0]).toMatchObject({ at: 1, path: [], surprise: true });
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 0 });
  step(g);
  expect(g.armies[0].surprise).toBeUndefined();
});

test('turnBackReturnsHome', () => {
  const g = lone();
  g.provinces[1].owner = 0;
  g.provinces[2].owner = 0;
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
  const a = g.armies[0];
  a.progressM = 12000; // 40 % of the 30 km
  expect(applyOrder(g, { type: 'turnBack', nation: 0, army: 0 })).toEqual({ ok: true });
  expect(a).toMatchObject({ at: 1, path: [0], routes: ['road'], progressM: 18000 });
  expect(a.surprise).toBeUndefined();
  const ticks = ticksToStop(g);
  expect(ticks).toBe(Math.ceil(12000 / 10500));
  expect(a).toMatchObject({ at: 0, path: [] });
  expect(a.routes ?? []).toEqual([]);
  expect(a.surprise).toBeUndefined();
});

test('turnBackOnTrackKeepsTrackSpeed', () => {
  const g = lone();
  g.provinces[1].owner = 0;
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  const a = g.armies[0];
  a.progressM = 12000;
  applyOrder(g, { type: 'turnBack', nation: 0, army: 0 });
  expect(a.routes).toEqual(['track']);
  expect(ticksToStop(g)).toBe(Math.ceil(12000 / 5250));
  expect(a).toMatchObject({ at: 0, path: [] });
  expect(a.surprise).toBeUndefined(); // an army that turned back gets no surprise
});

test('turnBackRefusals', () => {
  const g = lone();
  expect(applyOrder(g, { type: 'turnBack', nation: 0, army: 0 })).toEqual({ ok: false, reason: 'The army is not marching.' });
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  g.armies[0].inBattle = true;
  expect(applyOrder(g, { type: 'turnBack', nation: 0, army: 0 })).toEqual({ ok: false, reason: 'The army is in battle.' });
});

test('ownerChangeMidTrackStops', () => {
  const g = lone();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  for (let i = 0; i < 2; i++) step(g);
  g.relations = ['peace'];
  g.provinces[1].owner = 1;
  step(g);
  const a = g.armies[0];
  expect(a).toMatchObject({ at: 0, path: [], progressM: 0 });
  expect(a.routes ?? []).toEqual([]);
  expect(a.surprise).toBeUndefined();
});

test('returningEndsWithTheReturnStep', () => {
  const g = lone();
  g.provinces[1].owner = 0;
  g.provinces[2].owner = 0;
  addTrack(g, 1, 2);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  g.armies[0].progressM = 12000;
  applyOrder(g, { type: 'turnBack', nation: 0, army: 0 });
  expect(g.armies[0].returning).toBe(true);
  ticksToStop(g);
  expect(g.armies[0].returning).toBeUndefined();
  g.tick = 2; // not on the hour when it arrives
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2, tracks: true });
  g.armies[0].progressM = 0;
  const army = g.armies[0];
  army.path = [1, 2]; army.routes = ['track', 'track'];
  for (let i = 0; i < 2000 && army.path.length; i++) { step(g); if (army.path.length === 0) break; }
  expect(army).toMatchObject({ at: 2, surprise: true });
});

test('aNewMoveOrderEndsReturningUnlessItTurnsAgain', () => {
  const g = lone();
  g.provinces[1].owner = 0;
  g.provinces[2].owner = 0;
  addTrack(g, 1, 2);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  g.armies[0].progressM = 12000;
  applyOrder(g, { type: 'turnBack', nation: 0, army: 0 });
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2, tracks: true });
  expect(g.armies[0]).toMatchObject({ at: 0, path: [1, 2], progressM: 12000, returning: true });
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
  expect(g.armies[0].returning).toBeUndefined();
});

test('aReturnGetsNoRailwayBonus', () => {
  const run = (rail: boolean) => {
    const g = lone();
    g.provinces[1].owner = 0;
    if (rail) g.provinces[1].buildings = ['railway']; // at the far end, where the army turns
    applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
    g.armies[0].progressM = 12000;
    applyOrder(g, { type: 'turnBack', nation: 0, army: 0 });
    return ticksToStop(g);
  };
  expect(run(true)).toBe(run(false));
});

test('aReturningArmyKeepsWalkingBackWhenTheBorderCloses', () => {
  const g = tiny();
  g.armies.pop();
  g.provinces[1].owner = 0;
  g.provinces[2].owner = 1;
  Object.assign(g.armies[0], { at: 1, path: [2], routes: ['road'], progressM: 12000 });
  applyOrder(g, { type: 'turnBack', nation: 0, army: 0 });
  expect(g.armies[0]).toMatchObject({ at: 2, path: [1] });
  g.relations = ['peace'];
  sendHome(g, 0, 1);
  expect(g.armies[0]).toMatchObject({ at: 2, path: [1], returning: true });
  ticksToStop(g);
  expect(g.armies[0]).toMatchObject({ at: 1, path: [] }); // not teleported to the capital at 0
});

test('routeOrderRefusesToChangeTheStepUnderWay', () => {
  const g = lone();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  g.armies[0].progressM = 100;
  expect(applyOrder(g, { type: 'route', nation: 0, army: 0, step: 0, route: 'track' })).toEqual({
    ok: false,
    reason: 'The army is already on its way there.',
  });
  expect(g.armies[0].routes).toEqual(['road']);
  expect(applyOrder(g, { type: 'route', nation: 0, army: 0, step: 0, route: 'road' })).toEqual({ ok: true });
});

test('turnBackAtProgressZeroJustStays', () => {
  const g = lone();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  expect(applyOrder(g, { type: 'turnBack', nation: 0, army: 0 })).toEqual({ ok: true });
  expect(g.armies[0]).toMatchObject({ at: 0, path: [], routes: [] });
  expect(g.armies[0].returning).toBeUndefined();
});

test('mergeKeepsSurpriseOnlyIfBothHadIt', () => {
  const merged = (a: boolean, b: boolean) => {
    const g = tiny();
    g.armies.pop();
    g.armies.push({ ...g.armies[0], id: 5, hp: { ...g.armies[0].hp } });
    if (a) g.armies[0].surprise = true;
    if (b) g.armies[1].surprise = true;
    expect(applyOrder(g, { type: 'merge', nation: 0, army: 5, into: 0 })).toEqual({ ok: true });
    return g.armies[0].surprise;
  };
  expect(merged(true, true)).toBe(true);
  expect(merged(true, false)).toBeUndefined();
  expect(merged(false, true)).toBeUndefined();
});
