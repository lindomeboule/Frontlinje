import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { deserialize, serialize } from '../../src/app/save';
import { ProvinceSection } from '../../src/game/ui/ProvinceSection';
import { applyOrder, buildCost, levelOf, noUnits, plannedLevel, QUEUE_PLACES, recruitSteps, step, viewFor, workSteps, type Building, type GameState, type Order, type Recruit } from '../../src/sim';
import { MSG } from '../../src/sim/messages';
import { tiny } from './helpers';

const build = (building: Building): Order => ({ type: 'build', nation: 0, province: 0, building });
const recruit = (unit: Recruit): Order => ({ type: 'recruit', nation: 0, province: 0, unit });
const off = (list: 'build' | 'recruit', index: number): Order => ({ type: 'unqueue', nation: 0, province: 0, list, index });
const reason = (g: GameState, o: Order) => { const r = applyOrder(g, o); return r.ok ? '' : r.reason; };
const until = (g: GameState, tick: number) => { while (g.tick < tick) step(g); };
function game(): GameState {
  const g = tiny();
  for (const k of ['food', 'wood', 'iron', 'coal', 'oil', 'money'] as const) g.nations[0].stock[k] = 5000;
  g.relations = ['peace'];
  return g;
}

test('buildings wait their turn, are paid when ordered, and start by themselves', () => {
  const g = game(), p = g.provinces[0];
  const money = g.nations[0].stock.money;
  for (const b of ['barracks', 'barracks', 'trade'] as const) expect(reason(g, build(b))).toBe('');
  expect(p.construction!.building).toBe('barracks');
  expect(p.buildQueue).toEqual([{ building: 'barracks', level: 2 }, { building: 'trade', level: 1 }]);
  expect(money - g.nations[0].stock.money).toBe(buildCost('barracks', 1).money! + buildCost('barracks', 2).money! + buildCost('trade', 1).money!);
  expect(plannedLevel(p, 'barracks')).toBe(2);
  expect(reason(g, build('works'))).toBe(MSG.queueFull(QUEUE_PLACES));
  expect(deserialize(serialize(g))).toEqual(g);
  until(g, p.construction!.done);
  expect(levelOf(p, 'barracks')).toBe(1);
  expect(p.construction).toEqual({ building: 'barracks', done: g.tick + workSteps(p, 'barracks') });
  until(g, p.construction!.done);
  expect(levelOf(p, 'barracks')).toBe(2);
  expect(p.construction!.building).toBe('trade');
  expect(p.buildQueue).toBeUndefined();
  until(g, p.construction!.done);
  expect(p.buildings).toEqual(['barracks', 'trade']);
  expect(p.construction).toBeNull();
});

test('units wait their turn too', () => {
  const g = game(), p = g.provinces[0];
  p.buildings = ['barracks'];
  g.armies = [];
  for (const u of ['infantry', 'cavalry', 'infantry'] as const) expect(reason(g, recruit(u))).toBe('');
  expect(reason(g, recruit('infantry'))).toBe(MSG.queueFull(QUEUE_PLACES));
  until(g, 2 * recruitSteps(p, 'infantry') + recruitSteps(p, 'cavalry'));
  expect(g.armies[0].hp).toEqual({ ...noUnits(), infantry: 20, cavalry: 12 });
  expect([p.recruiting, p.recruitQueue]).toEqual([null, undefined]);
});

test('taken off the list it is paid back, and the levels that build on it go too', () => {
  const g = game(), p = g.provinces[0], before = { ...g.nations[0].stock };
  p.buildings = ['barracks'];
  applyOrder(g, build('works'));
  const after = { ...g.nations[0].stock };
  applyOrder(g, build('barracks'));
  applyOrder(g, build('barracks'));
  expect(p.buildQueue!.map((q) => q.level)).toEqual([2, 3]);
  expect(reason(g, off('build', 0))).toBe('');
  expect(p.buildQueue).toBeUndefined();
  expect(g.nations[0].stock).toEqual(after);
  expect(g.nations[0].stock).not.toEqual(before);
  applyOrder(g, recruit('infantry'));
  const one = { ...g.nations[0].stock };
  applyOrder(g, recruit('cavalry'));
  expect(reason(g, off('recruit', 0))).toBe('');
  expect(g.nations[0].stock).toEqual(one);
  expect(reason(g, off('recruit', 0))).toBe(MSG.notInQueue);
  expect(reason(g, off('build', -1))).toBe(MSG.invalidOrder);
  expect(reason(g, { ...off('build', 0), province: 3 } as Order)).toBe(MSG.notYourProvince);
});

test('what can no longer be made is paid back and passed over', () => {
  const g = game(), p = g.provinces[0];
  p.buildings = ['barracks', 'factory'];
  applyOrder(g, recruit('infantry'));
  applyOrder(g, recruit('artillery'));
  applyOrder(g, recruit('infantry'));
  p.buildings = ['barracks']; // the factory was bombed
  const iron = g.nations[0].stock.iron;
  g.tick = p.recruiting!.done - 1;
  step(g);
  expect(p.recruiting!.unit).toBe('infantry');
  expect(g.nations[0].stock.iron - iron).toBeGreaterThanOrEqual(30);
});

test('no more than the highest level can be ordered', () => {
  const g = game();
  g.provinces[0].buildings = ['barracks'];
  g.provinces[0].levels = { barracks: 3 };
  expect(reason(g, build('barracks'))).toBe('');
  expect(reason(g, build('barracks'))).toBe(MSG.fullyBuilt);
});

test('planes and drones that wait count as taking room', () => {
  const g = game(), p = g.provinces[0];
  p.buildings = ['factory', 'airfield'];
  p.levels = { factory: 4 };
  p.planes = { scout: 12 };
  expect(reason(g, recruit('scout'))).toBe('');
  expect(reason(g, recruit('scout'))).toBe('');
  expect(reason(g, recruit('scout'))).toBe(MSG.airfieldFull(4));
  p.drones = 5;
  expect(reason(g, recruit('drone'))).toBe(MSG.dronesFull(5));
});

test('a lost province loses what waits, and only its owner sees the list', () => {
  const g = game(), p = g.provinces[0];
  for (const b of ['barracks', 'trade'] as const) applyOrder(g, build(b));
  expect(viewFor(g, 0).provinces[0].buildQueue).toHaveLength(1);
  g.provinces[2].owner = 1;
  expect(viewFor(g, 1).provinces[0].buildQueue).toBeUndefined();
  expect(viewFor(g, 1, true)).toEqual(viewFor(g, 1));
  g.relations = ['war'];
  g.armies = [{ id: 5, owner: 1, hp: { ...noUnits(), infantry: 50 }, at: 0, path: [], progressM: 0, inBattle: false }];
  step(g);
  expect(p.owner).toBe(1);
  expect([p.construction, p.buildQueue]).toEqual([null, undefined]);
});

test('the panel says queue while something is made, lists what waits, and says when it is full', () => {
  const g = game();
  const show = () => renderToStaticMarkup(h(ProvinceSection, { province: viewFor(g, 0).provinces[0], ownerName: 'Noll', isCapital: true, stock: g.nations[0].stock, tick: g.tick, onBuild: () => undefined, onRecruit: () => undefined, onUnqueue: () => undefined }));
  expect(show()).toContain('Build: Barracks');
  applyOrder(g, build('barracks'));
  expect(show()).toContain('Queue: Trading house');
  expect(show()).toContain('Queue: Barracks'); // its second level, before the first is finished
  applyOrder(g, build('trade'));
  expect(show()).toContain('Take off the list: trading house');
  applyOrder(g, build('barracks'));
  expect(show()).toContain('barracks, level 2');
  expect(show()).toContain('2 are waiting already');
});
