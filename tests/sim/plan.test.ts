import { deserialize, serialize } from '../../src/app/save';
import { applyOrder, buildCost, noUnits, QUEUE_PLACES, recruitCost, standings, step, viewFor, type Building, type GameState, type Order, type Recruit } from '../../src/sim';
import { MSG } from '../../src/sim/messages';
import { tiny } from './helpers';

// tiny(): provinces 0-1 are nation 0's
const plan = (province: number, what: { building?: Building; unit?: Recruit }): Order => ({ type: 'plan', nation: 0, province, ...what });
const move = (id: number, to: number | null): Order => ({ type: 'planChange', nation: 0, id, to });
const reason = (g: GameState, o: Order) => { const r = applyOrder(g, o); return r.ok ? '' : r.reason; };
function game(stock = 5000): GameState {
  const g = tiny();
  for (const k of ['food', 'wood', 'iron', 'coal', 'oil', 'money'] as const) g.nations[0].stock[k] = stock;
  g.relations = ['peace'];
  return g;
}
const stands = (g: GameState) => standings(g.nations[0].plan ?? [], 0, g.nations[0].stock, g.provinces, g.flights).map((s) => s.is);

test('a line is paid for when it starts, not when it is put on the list', () => {
  const g = game(), n = g.nations[0], money = n.stock.money;
  expect(reason(g, plan(0, { building: 'trade' }))).toBe('');
  expect(n.stock.money).toBe(money);
  expect(deserialize(serialize(g))).toEqual(g);
  step(g);
  expect(g.provinces[0].construction!.building).toBe('trade');
  expect(n.stock.money).toBe(money - buildCost('trade', 1).money!);
  expect(n.plan).toBeUndefined();
});

test('one building at a time in a province; the next starts by itself when the first is done, a level higher', () => {
  const g = game(), p = g.provinces[0];
  const until = (tick: number) => { while (g.tick < tick) step(g); };
  for (let i = 0; i < 2; i++) expect(reason(g, plan(0, { building: 'barracks' }))).toBe('');
  step(g);
  expect(stands(g)).toEqual(['turn']);
  until(p.construction!.done);
  expect(p.levels?.barracks ?? 1).toBe(1);
  expect(p.construction!.building).toBe('barracks');
  until(p.construction!.done);
  expect(p.levels!.barracks).toBe(2);
});

test('what cannot be paid keeps its goods from the lines below, and the order decides who gets them', () => {
  const g = game(0), n = g.nations[0], cost = buildCost('factory', 1), small = buildCost('trade', 1);
  applyOrder(g, plan(0, { building: 'factory' }));
  applyOrder(g, plan(1, { building: 'trade' }));
  Object.assign(n.stock, small); // enough for the second only
  const stock = { ...n.stock };
  const lacks = Object.keys(cost).some((k) => (cost[k as 'money'] ?? 0) > stock[k as 'money']);
  expect(lacks).toBe(true);
  expect(stands(g)).toEqual(['lacks', 'lacks']);
  step(g);
  expect(g.provinces[1].construction).toBeNull();
  expect(reason(g, move(2, 0))).toBe('');
  step(g);
  expect(g.provinces[1].construction!.building).toBe('trade');
  expect(n.plan!.map((i) => i.id)).toEqual([1]);
});

test('lines move, are struck, and unknown ones are refused', () => {
  const g = game();
  g.provinces[0].buildings = ['barracks'];
  for (const o of [plan(0, { building: 'trade' }), plan(1, { building: 'trade' }), plan(0, { unit: 'infantry' })]) expect(reason(g, o)).toBe('');
  const ids = () => (g.nations[0].plan ?? []).map((i) => i.id);
  applyOrder(g, move(3, 0));
  expect(ids()).toEqual([3, 1, 2]);
  applyOrder(g, move(3, 99));
  expect(ids()).toEqual([1, 2, 3]);
  applyOrder(g, move(1, null));
  expect(ids()).toEqual([2, 3]);
  expect(reason(g, move(1, 0))).toBe(MSG.notInQueue);
  expect(reason(g, { ...move(2, 0), to: -1 } as Order)).toBe(MSG.invalidOrder);
  applyOrder(g, move(2, null)); applyOrder(g, move(3, null));
  expect(g.nations[0].plan).toBeUndefined();
  applyOrder(g, plan(0, { building: 'trade' }));
  expect(ids()).toEqual([4]); // a number is never used twice
});

test('the same rules as for an order at once: whose land, which buildings, how many may wait', () => {
  const g = game();
  expect(reason(g, plan(2, { building: 'trade' }))).toBe(MSG.notYourProvince);
  expect(reason(g, plan(0, { unit: 'infantry' }))).toBe(MSG.buildingMissing);
  expect(reason(g, plan(0, {}))).toBe(MSG.invalidOrder);
  expect(reason(g, plan(0, { building: 'trade', unit: 'infantry' }))).toBe(MSG.invalidOrder);
  expect(reason(g, plan(0, { building: 'nonsense' as Building }))).toBe(MSG.unknownBuilding);
  for (let i = 0; i < QUEUE_PLACES; i++) expect(reason(g, plan(0, { building: (['trade', 'barracks'] as const)[i] }))).toBe('');
  expect(reason(g, plan(0, { building: 'factory' }))).toBe(MSG.queueFull(QUEUE_PLACES));
});

test('a unit is paid for once; without its building it waits and holds nothing back', () => {
  const g = game(), n = g.nations[0];
  g.provinces[0].buildings = ['barracks'];
  applyOrder(g, plan(0, { unit: 'infantry' }));
  applyOrder(g, plan(1, { building: 'trade' }));
  g.provinces[0].buildings = [];
  expect(stands(g)).toEqual(['blocked', 'starts']);
  step(g);
  g.provinces[0].buildings = ['barracks'];
  const money = n.stock.money;
  step(g);
  expect(g.provinces[0].recruiting!.unit).toBe('infantry');
  // paid once, less the little that came in meanwhile
  expect(Math.abs(money - n.stock.money - recruitCost('infantry').money!)).toBeLessThan(5);
});

test('a repeated unit starts again and again, and lets the others of its province in between', () => {
  const g = game(), p = g.provinces[0], again = (id: number, on: boolean): Order => ({ type: 'planRepeat', nation: 0, id, on });
  p.buildings = ['barracks'];
  applyOrder(g, plan(0, { unit: 'infantry' }));
  applyOrder(g, plan(0, { unit: 'cavalry' }));
  applyOrder(g, plan(1, { building: 'trade' }));
  expect(reason(g, again(1, true))).toBe('');
  expect(reason(g, again(3, true))).toBe(MSG.onlyUnitsRepeat);
  expect(reason(g, again(9, true))).toBe(MSG.notInQueue);
  expect(deserialize(serialize(g))).toEqual(g);
  const made: string[] = [];
  for (let i = 0; i < 4; i++) {
    step(g);
    made.push(p.recruiting!.unit);
    const done = p.recruiting!.done;
    while (g.tick < done - 1) step(g);
  }
  expect(made).toEqual(['infantry', 'cavalry', 'infantry', 'infantry']);
  expect(g.nations[0].plan!.map((i) => i.id)).toEqual([1]);
  applyOrder(g, again(1, false));
  step(g);
  while (p.recruiting) step(g);
  expect(g.nations[0].plan).toBeUndefined();
});

test('lost land leaves the list, and nobody else sees it', () => {
  const g = game();
  applyOrder(g, plan(0, { building: 'trade' }));
  expect(viewFor(g, 0).plan).toHaveLength(1);
  expect(viewFor(g, 1).plan).toBeUndefined();
  g.relations = ['war'];
  g.armies = [{ id: 5, owner: 1, hp: { ...noUnits(), infantry: 50 }, at: 0, path: [], progressM: 0, inBattle: false }];
  step(g);
  expect(g.provinces[0].owner).toBe(1);
  expect(g.provinces[0].construction).toBeNull();
  expect(g.nations[0].plan).toBeUndefined();
});
