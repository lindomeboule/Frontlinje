import { decideOrders } from '../../src/ai/simpleAi';
import { deserialize, serialize } from '../../src/app/save';
import { describeEvent } from '../../src/game/text';
import {
  AIR_DEFENCE_PERCENT, applyOrder, canRecruit, countryBonuses, DRONE_RANGE_KM, DRONES_MAX, dailyUpdate, flightSteps, levelOf, step, viewFor, type GameState, type Order,
} from '../../src/sim';
import { DRONE_STEPS } from '../../src/sim/balance';
import { tiny } from './helpers';

/** nation 0 (province 0, 1) at war with nation 1 (province 2), a full factory at home */
function game(): GameState {
  const g = tiny();
  g.armies = [];
  g.nations[0].stock = { food: 9990, wood: 9990, iron: 9990, coal: 9990, oil: 9990, money: 9990 };
  g.provinces[0].buildings = ['barracks', 'factory'];
  g.provinces[0].levels = { factory: 4 };
  g.provinces[2].buildings = ['works'];
  return g;
}
const at = (g: GameState) => g.provinces.findIndex((p) => p.owner === 1);
const send = (g: GameState, target = at(g)): Order => ({ type: 'launchDrone', nation: 0, province: 0, target });
const reason = (g: GameState, o: Order) => { const r = applyOrder(g, o); return r.ok ? '' : r.reason; };

test('betterFactoriesAndBarracksUnlockBetterUnits', () => {
  const p = (building: 'factory' | 'barracks', level: number) => ({ buildings: [building], levels: level > 1 ? { [building]: level } : undefined });
  const from = { artillery: ['factory', 1], armored: ['factory', 2], tank: ['factory', 3], drone: ['factory', 4], infantry: ['barracks', 1], machinegun: ['barracks', 2] } as const;
  for (const [unit, [building, level]] of Object.entries(from))
    for (let l = 1; l <= 4; l++) expect([unit, l, canRecruit(p(building, l), unit as never)]).toEqual([unit, l, l >= level]);
  const g = game();
  g.provinces[0].levels = { factory: 2 };
  expect(reason(g, { type: 'recruit', nation: 0, province: 0, unit: 'tank' })).toMatch(/lacks the building/);
});

test('aDroneIsBuiltWaitsFliesAndTakesALevelOffABuilding', () => {
  const g = game(), target = at(g);
  expect(reason(g, send(g))).toMatch(/No drone/);
  expect(applyOrder(g, { type: 'recruit', nation: 0, province: 0, unit: 'drone' })).toEqual({ ok: true });
  expect(g.provinces[0].recruiting!.done - g.tick).toBeLessThan(DRONE_STEPS); // a factory of level 4 is quick
  g.tick = g.provinces[0].recruiting!.done - 1;
  step(g);
  expect([g.provinces[0].drones, g.armies.length]).toEqual([1, 0]);
  expect(viewFor(g, 0).provinces[0].drones).toBe(1);
  expect(viewFor(g, 1).provinces[0].drones).toBeUndefined();
  g.provinces[target].buildings = ['works'];
  g.provinces[target].levels = { works: 3 };
  expect(applyOrder(g, send(g))).toEqual({ ok: true });
  expect(g.provinces[0].drones).toBeUndefined();
  expect([0, 1].map((n) => viewFor(g, n).flights.length)).toEqual([1, 1]);
  expect(deserialize(serialize(g)).flights).toEqual(g.flights);
  for (let i = 0; i < flightSteps(g.provinces[0], g.provinces[target]); i++) step(g);
  expect(g.flights).toBeUndefined();
  expect(levelOf(g.provinces[target], 'works')).toBe(2);
  const e = g.events.find((x) => x.type === 'drone')!;
  expect(describeEvent(viewFor(g, 0), e)).toMatch(/^Your drone damaged the /);
  expect(describeEvent(viewFor(g, 1), e)).toMatch(/^A drone from .* damaged the /);
  expect(deserialize(serialize(g)).events).toEqual(g.events);
});

test('airDefenceShootsDownItsShare', () => {
  for (const [i, percent] of AIR_DEFENCE_PERCENT.entries()) {
    const g = game(), target = at(g);
    let shot = 0;
    for (let n = 0; n < 400; n++) {
      g.provinces[target].buildings = ['airdefence'];
      g.provinces[target].levels = i ? { airdefence: i + 1 } : undefined;
      g.provinces[0].drones = 1;
      g.events = [];
      applyOrder(g, send(g));
      g.flights![0].done = g.tick;
      step(g);
      const e = g.events.find((x) => x.type === 'drone');
      if (e?.type === 'drone' && e.result === 'shot') shot++;
    }
    expect(Math.abs(shot / 4 - percent)).toBeLessThan(8);
  }
});

test('aDroneNeedsWarAndReach_and_peaceCallsItOff', () => {
  const g = game();
  g.provinces[0].drones = 2;
  expect(reason(g, send(g, 1))).toMatch(/at war/); // its own land
  expect(reason(g, { ...send(g), target: 99 } as Order)).toMatch(/No such province/);
  const c = g.provinces[at(g)].center;
  const [x, y] = g.provinces[0].center;
  g.provinces[at(g)].center = [x + DRONE_RANGE_KM + 1, y];
  expect(reason(g, send(g))).toMatch(/at most 800 km/);
  g.provinces[at(g)].center = c;
  expect(applyOrder(g, send(g)).ok).toBe(true);
  g.relations = ['peace'];
  g.flights![0].done = g.tick;
  const before = JSON.stringify(g.provinces[at(g)]);
  step(g);
  expect(JSON.stringify(g.provinces[at(g)])).toBe(before);
  g.provinces[0].drones = DRONES_MAX;
  expect(reason(g, { type: 'recruit', nation: 0, province: 0, unit: 'drone' })).toMatch(/at most 5/);
});

test('factoriesHelpTheWholeCountryUpToALimit', () => {
  const f = (level: number, owner = 0) => ({ owner, buildings: ['factory' as const], levels: { factory: level } });
  expect(countryBonuses([f(4), f(2), f(3, 1)], 2)).toEqual([12, 6]);
  expect(countryBonuses([f(4), f(4), f(4)], 1)).toEqual([20]);
  const g = game();
  g.relations = ['peace'];
  g.provinces[1].resource = 'wood';
  g.provinces[1].morale = 80;
  const stock = g.nations[0].stock.wood, v = viewFor(g, 0);
  expect(v.factoryBonus).toBe(8);
  dailyUpdate(g);
  expect(g.nations[0].stock.wood).toBe(stock + v.income.wood - v.needs.wood);
});

test('theComputerOnlyOrdersWhatItCanMake', () => {
  const g = game();
  g.provinces[0].levels = { factory: 3 };
  const o = decideOrders(viewFor(g, 0)).filter((x) => x.type === 'recruit');
  expect(o).toEqual([{ type: 'recruit', nation: 0, province: 0, unit: 'tank' }]);
});
