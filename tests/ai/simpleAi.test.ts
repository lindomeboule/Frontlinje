import { noUnits } from '../../src/sim';
import { AI_GARRISON, decideOrders } from '../../src/ai/simpleAi';
import { applyOrder, createGame, step, STEPS_PER_DAY, unitCount, viewFor } from '../../src/sim';
import { runWithAi, tiny } from '../sim/helpers';

test('every order the AI gives is accepted by the sim', () => {
  const g = createGame({ seed: 3, nations: 6, humanNation: null });
  let given = 0;
  for (let t = 0; t < 3000 && g.winner === null; t++) {
    if (t % 36 === 0)
      for (const n of g.nations)
        if (n.alive)
          for (const o of decideOrders(viewFor(g, n.id))) {
            expect({ o, r: applyOrder(g, o) }).toEqual({ o, r: { ok: true } });
            given++;
          }
    step(g);
  }
  expect(given).toBeGreaterThan(10);
});

test('AI nations expand: provinces change hands within 20 game days', () => {
  const g = createGame({ seed: 3, nations: 6, humanNation: null });
  runWithAi(g, 20 * STEPS_PER_DAY);
  expect(g.events.some((e) => e.type === 'conquered') || g.winner !== null).toBe(true);
});

test.each([5, 11, 42])('a game between AIs (seed %i) ends with a winner within 400 game days', (seed) => {
  const g = createGame({ seed, nations: 4, provincesPerNation: 5, humanNation: null });
  runWithAi(g, 400 * STEPS_PER_DAY);
  expect(g.winner).not.toBeNull();
});

test('capital keeps its garrison', () => {
  const g = createGame({ seed: 3, nations: 6, humanNation: null });
  runWithAi(g, 10 * STEPS_PER_DAY);
  let checked = 0;
  for (const n of g.nations) {
    const besieged = g.armies.some((a) => a.at === n.capital && a.owner !== n.id);
    const moved = n.capital !== createGame({ seed: 3, nations: 6, humanNation: null }).nations[n.id].capital;
    if (!n.alive || besieged || moved) continue;
    const garrison = g.armies
      .filter((a) => a.owner === n.id && a.at === n.capital && a.path.length === 0)
      .reduce((s, a) => s + unitCount(a), 0);
    expect(garrison).toBeGreaterThanOrEqual(AI_GARRISON);
    checked++;
  }
  expect(checked).toBeGreaterThan(0);
});

test('deterministic: same view gives same orders', () => {
  const g = createGame({ seed: 3, nations: 6 });
  runWithAi(g, 5 * STEPS_PER_DAY);
  const v = viewFor(g, 1);
  expect(decideOrders(v)).toEqual(decideOrders(v));
});

test('attacks the weakest neighbouring enemy province when odds are good, holds when they are not', () => {
  const g = tiny(); // nation 0: capital 0, province 1. Enemy province 2 next to province 1.
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 60, cavalry: 0, artillery: 0, armored: 0 }, at: 1, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  expect(decideOrders(viewFor(g, 0))).toContainEqual({ type: 'move', nation: 0, army: 2, to: 2 });
  g.armies[1].at = 2; // 5 defenders: 6 x 100 < 5 x 150
  expect(decideOrders(viewFor(g, 0)).some((o) => o.type === 'move' && o.army === 2)).toBe(false);
});

test('eliminated nation gets no orders', () => {
  const g = tiny();
  g.nations[1].alive = false;
  g.armies.pop();
  g.provinces[2].owner = g.provinces[3].owner = 0;
  expect(decideOrders(viewFor(g, 1))).toEqual([]);
});

test('100 nations: setup plus 1000 steps with AI for everyone runs in under 10 seconds', () => {
  const t = performance.now();
  const g = createGame({ seed: 1, nations: 100, provincesPerNation: 6, humanNation: null });
  runWithAi(g, 1000);
  expect(performance.now() - t).toBeLessThan(10_000);
  expect(g.tick).toBe(1000);
}, 20_000); // the limit is the one above, not the five seconds a test gets by itself

// ---- stage 2: the computer builds and recruits ----
const econ = (g: ReturnType<typeof tiny>) => decideOrders(viewFor(g, 0)).filter((o) => o.type === 'build' || o.type === 'recruit');

test('recruits infantry in its barracks when it can pay and feed it', () => {
  const g = tiny();
  g.provinces[0].buildings = ['barracks'];
  expect(econ(g)).toContainEqual({ type: 'recruit', nation: 0, province: 0, unit: 'cavalry' });
  g.nations[0].stock.money = 300;
  expect(econ(g)).toContainEqual({ type: 'recruit', nation: 0, province: 0, unit: 'infantry' });
  g.nations[0].stock.money = 100;
  expect(econ(g).filter((o) => o.type === 'recruit')).toEqual([]);
});

test('does not recruit more mouths than it can feed', () => {
  const g = tiny();
  g.provinces[0].buildings = ['barracks'];
  g.provinces[0].resource = 'wood';
  g.provinces[1].resource = 'wood';
  g.nations[0].stock.food = 250; // 5 units, nothing coming in
  expect(econ(g).filter((o) => o.type === 'recruit')).toEqual([]);
});

test('recruits the strongest unit a factory allows, and does not queue twice in one province', () => {
  const g = tiny();
  g.provinces[0].buildings = ['barracks', 'factory'];
  expect(econ(g).filter((o) => o.type === 'recruit')).toEqual([{ type: 'recruit', nation: 0, province: 0, unit: 'artillery' }]);
  g.provinces[0].levels = { factory: 2 };
  expect(econ(g).filter((o) => o.type === 'recruit')).toEqual([{ type: 'recruit', nation: 0, province: 0, unit: 'armored' }]);
  g.provinces[0].recruiting = { unit: 'infantry', done: 500 };
  expect(econ(g).filter((o) => o.type === 'recruit')).toEqual([]);
});

test('builds a factory in the capital first, then a barracks at the border, then a fortress at home, then makes more of its land', () => {
  const g = tiny();
  g.provinces[0].buildings = ['barracks'];
  expect(econ(g).filter((o) => o.type === 'build')).toEqual([{ type: 'build', nation: 0, province: 0, building: 'factory' }]);
  g.provinces[0].buildings = ['barracks', 'factory'];
  expect(econ(g).filter((o) => o.type === 'build')).toEqual([{ type: 'build', nation: 0, province: 1, building: 'barracks' }]);
  g.provinces[1].buildings = ['barracks'];
  expect(econ(g).filter((o) => o.type === 'build')).toEqual([{ type: 'build', nation: 0, province: 0, building: 'fortress' }]);
  g.provinces[0].buildings = ['barracks', 'factory', 'fortress'];
  g.nations[0].stock = { ...g.nations[0].stock, wood: 5000, money: 20000 };
  expect(econ(g).filter((o) => o.type === 'build')).toEqual([{ type: 'build', nation: 0, province: 0, building: 'works' }]);
  g.nations[0].stock.money = 1000;
  expect(econ(g).filter((o) => o.type === 'build')).toEqual([]);
});

test('does not build what it cannot pay for, or where something is already being built', () => {
  const g = tiny();
  g.provinces[0].buildings = ['barracks'];
  g.nations[0].stock.iron = 100;
  expect(econ(g).filter((o) => o.type === 'build' && o.building === 'factory')).toEqual([]);
  g.nations[0].stock.iron = 10000;
  g.provinces[0].construction = { building: 'railway', done: 900 };
  expect(econ(g).filter((o) => o.type === 'build' && o.province === 0)).toEqual([]);
});

test('keeps a food margin: recruits only while food income covers its units by a quarter more', () => {
  const g = tiny();
  g.provinces[0].buildings = ['barracks'];
  g.nations[0].stock = { food: 400, wood: 0, iron: 0, coal: 0, oil: 0, money: 10000 };
  g.provinces[0].resource = 'food';
  g.provinces[1].resource = 'wood';
  g.provinces[0].morale = 70; // 7 food a day; 5 units eat 5
  const recruits = () => decideOrders(viewFor(g, 0)).filter((o) => o.type === 'recruit');
  expect(recruits()).toEqual([]); // 6 units would want 7.5
  g.provinces[1].resource = 'food'; // 16 a day
  expect(recruits().length).toBe(1);
});
