import { decideOrders } from '../../src/ai/simpleAi';
import { AI_GARRISON } from '../../src/ai/simpleAi';
import { applyOrder, landUnits, noUnits, step, viewFor, type GameState, type Order } from '../../src/sim';
import { tiny } from '../sim/helpers';

const recruits = (orders: Order[], unit: string) => orders.filter((o) => o.type === 'recruit' && o.unit === unit);

/** tiny(), but nation 0 owns 0–1 with a barracks in 0 and a factory in the capital's way kept out of the picture. */
function base(): GameState {
  const g = tiny();
  g.provinces[0].buildings = ['barracks'];
  return g;
}

test('recruits engineers when a river faces the enemy', () => {
  const g = base();
  g.provinces[1].neighbors.find((e) => e.to === 2)!.river = true;
  expect(recruits(decideOrders(viewFor(g, 0)), 'engineer')).toHaveLength(1);
});

test('no engineers without a river', () => {
  const g = base();
  expect(recruits(decideOrders(viewFor(g, 0)), 'engineer')).toHaveLength(0);
});

test('no engineers when the river faces a nation at peace', () => {
  const g = base();
  g.provinces[1].neighbors.find((e) => e.to === 2)!.river = true;
  g.relations = ['peace'];
  expect(recruits(decideOrders(viewFor(g, 0)), 'engineer')).toHaveLength(0);
});

test('no more engineers once there are enough', () => {
  const g = base();
  g.provinces[1].neighbors.find((e) => e.to === 2)!.river = true;
  g.armies[0].hp.engineer = 10; // 1 engineer for 5 + 1 units: ceil(6 / 10) = 1
  expect(recruits(decideOrders(viewFor(g, 0)), 'engineer')).toHaveLength(0);
});

test('mountain nations prefer mountain troops', () => {
  const g = base();
  expect(recruits(decideOrders(viewFor(g, 0)), 'mountain')).toHaveLength(0);
  expect(recruits(decideOrders(viewFor(g, 0)), 'cavalry')).toHaveLength(1);
  g.provinces[2].owner = 0; // three provinces of the nation
  for (const p of g.provinces.slice(0, 3)) p.terrain = 'mountain';
  const orders = decideOrders(viewFor(g, 0));
  expect(recruits(orders, 'mountain')).toHaveLength(1);
  expect(recruits(orders, 'cavalry')).toHaveLength(0);
});

/** Two islands: 0–1 (nation 0, capital 0 on the coast) and 2–3 (nation 1); 0 and 3 sail to each other. */
function islands(): GameState {
  const g = tiny();
  g.provinces[1].neighbors = [{ to: 0, km: 30 }];
  g.provinces[2].neighbors = [{ to: 3, km: 30 }];
  g.provinces[0].neighbors = [{ to: 1, km: 30 }];
  g.provinces[3].neighbors = [{ to: 2, km: 30 }];
  g.provinces[0].terrain = g.provinces[3].terrain = 'coast';
  g.provinces[0].sails = [3];
  g.provinces[3].sails = [0];
  g.provinces[0].buildings = ['factory']; // the factory comes first; the harbour is next
  return g;
}

test('an island nation builds a harbour and ships, then sails', () => {
  const g = islands();
  expect(decideOrders(viewFor(g, 0))).toContainEqual({ type: 'build', nation: 0, province: 0, building: 'harbour' });
  expect(recruits(decideOrders(viewFor(g, 0)), 'ship')).toHaveLength(0);

  g.provinces[0].buildings.push('harbour');
  const orders = decideOrders(viewFor(g, 0));
  expect(orders).not.toContainEqual({ type: 'build', nation: 0, province: 0, building: 'harbour' });
  expect(orders).toContainEqual({ type: 'recruit', nation: 0, province: 0, unit: 'ship' });

  // a field army with enough ships sails to the weakest enemy coast
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 90, ship: 10 }, at: 0, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  const sail = decideOrders(viewFor(g, 0));
  expect(sail).toContainEqual({ type: 'sail', nation: 0, army: 2, to: 3 });
  expect(sail.some((o) => o.type === 'move' && o.army === 2)).toBe(false);
  expect(recruits(sail, 'ship')).toHaveLength(0); // one ship carries ten: enough
});

test('an army that the ships cannot carry stays, and ships alone never march or sail', () => {
  const g = islands();
  g.provinces[0].buildings.push('harbour');
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 110, ship: 10 }, at: 0, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  const moves = (o: Order) => (o.type === 'move' || o.type === 'sail') && o.army === 2;
  expect(decideOrders(viewFor(g, 0)).some(moves)).toBe(false); // 11 land units, one ship carries 10
  expect(recruits(decideOrders(viewFor(g, 0)), 'ship').length).toBeGreaterThan(0); // and it asks for another
  g.armies[2].hp.infantry = 0; // ships only
  expect(decideOrders(viewFor(g, 0)).some(moves)).toBe(false);
});

test('the fleet sails to the enemy coast with the fewest visible defenders, lowest id on a tie', () => {
  const g = islands();
  g.provinces[0].sails = [2, 3];
  g.provinces[2].terrain = 'coast';
  g.provinces[0].buildings.push('harbour');
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 90, ship: 10 }, at: 0, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  expect(decideOrders(viewFor(g, 0))).toContainEqual({ type: 'sail', nation: 0, army: 2, to: 2 });
});

test('no ships when the enemy can be reached by land', () => {
  const g = tiny();
  g.provinces[0].terrain = 'coast';
  g.provinces[0].sails = [3];
  g.provinces[0].buildings = ['factory', 'harbour'];
  expect(recruits(decideOrders(viewFor(g, 0)), 'ship')).toHaveLength(0);
});

test('the same view gives the same orders', () => {
  const g = islands();
  g.provinces[0].buildings.push('harbour', 'barracks');
  g.provinces[1].neighbors.push({ to: 2, km: 30, river: true });
  const v = viewFor(g, 0);
  expect(decideOrders(v)).toEqual(decideOrders(v));
});

test('a ship recruited into the garrison: the capital keeps its garrison and a landing force sails', () => {
  const g = islands();
  g.provinces[0].buildings.push('harbour');
  g.armies[0].hp = { ...noUnits(), infantry: 120 }; // 12 units at home
  expect(applyOrder(g, { type: 'recruit', nation: 0, province: 0, unit: 'ship' })).toEqual({ ok: true });
  while (g.provinces[0].recruiting) step(g); // finishWork puts the ship into the garrison army
  expect(g.armies.find((a) => a.owner === 0 && a.at === 0)!.hp.ship).toBeGreaterThan(0);

  let sailed = false;
  for (let t = 0; t < 400 && !sailed; t++) {
    if (t % 36 === 0) for (const o of decideOrders(viewFor(g, 0))) applyOrder(g, o);
    step(g);
    sailed = g.armies.some((a) => a.owner === 0 && a.path.length > 0);
    // the capital is never left bare
    const home = g.armies.filter((a) => a.owner === 0 && a.at === 0 && a.path.length === 0).reduce((n, a) => n + landUnits(a), 0);
    expect(home).toBeGreaterThanOrEqual(AI_GARRISON);
  }
  expect(sailed).toBe(true);
  const fleet = g.armies.find((a) => a.owner === 0 && a.path.length > 0)!;
  expect(fleet.hp.ship).toBeGreaterThan(0);
  expect(landUnits(fleet)).toBeGreaterThan(0);
  expect(landUnits(fleet)).toBeLessThanOrEqual(10 * Math.ceil(fleet.hp.ship / 10));
});

test('a ships-only army at the capital is merged into the garrison', () => {
  const g = islands();
  g.provinces[0].buildings.push('harbour');
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), ship: 10 }, at: 0, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  expect(decideOrders(viewFor(g, 0))).toContainEqual({ type: 'merge', nation: 0, army: 2, into: 0 });
});

test('a coast out of sight is assumed defended, so the odds are checked', () => {
  const g = islands();
  g.provinces[0].sails = [2, 3];
  g.provinces[2].terrain = 'coast';
  g.provinces[0].buildings.push('harbour');
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 40, ship: 10 }, at: 0, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  const v = viewFor(g, 0);
  expect(v.provinces[2].visible || v.provinces[3].visible).toBe(false); // both blind
  // 4 units against the assumed garrison of 3: 400 < 450, so it does not sail blind
  expect(decideOrders(v).some((o) => o.type === 'sail')).toBe(false);
  g.armies[2].hp.infantry = 60; // 6 units: 600 >= 450
  expect(decideOrders(viewFor(g, 0))).toContainEqual({ type: 'sail', nation: 0, army: 2, to: 2 });
});
