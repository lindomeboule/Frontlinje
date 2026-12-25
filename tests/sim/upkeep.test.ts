import { deserialize, serialize } from '../../src/app/save';
import { describeEvent } from '../../src/game/text';
import { applyOrder, dailyNeeds, dailyUpdate, noUnits, SHORTAGE_MORALE_FLOOR, SHORTAGE_MORALE_LOSS, UNIT_HP, viewFor, type GameState } from '../../src/sim';
import { tiny } from './helpers';

const plenty = () => ({ food: 1000, wood: 1000, iron: 1000, coal: 1000, oil: 1000, money: 10000 });
/** two provinces of nation 0 that make food only, a mixed army, and buildings */
function game(): GameState {
  const g = tiny();
  g.relations = ['peace'];
  g.nations[0].stock = plenty();
  for (const p of g.provinces) if (p.owner === 0) (p.resource = 'food'), (p.buildings = []), (p.morale = 80);
  g.provinces[0].buildings = ['barracks', 'factory', 'railway'];
  g.armies = g.armies.filter((a) => a.owner !== 0);
  g.nextArmyId = 91;
  g.armies.push({ id: 90, owner: 0, hp: { ...noUnits(), infantry: 3 * UNIT_HP.infantry, artillery: 2 * UNIT_HP.artillery, armored: UNIT_HP.armored, ship: UNIT_HP.ship }, at: 0, path: [], progressM: 0, inBattle: false });
  return g;
}

test('everyGoodHasItsUse', () => {
  expect(dailyNeeds(game())[0]).toEqual({ food: 70, wood: 30, iron: 30, coal: 40, oil: 20 });
  expect(viewFor(game(), 0).needs).toEqual({ food: 70, wood: 30, iron: 30, coal: 40, oil: 20 });
});

test('aDayUsesThemUpAndNobodyMindsWhileTheyLast', () => {
  const g = game(), before = viewFor(g, 0);
  dailyUpdate(g);
  for (const good of ['food', 'wood', 'iron', 'coal', 'oil'] as const) expect(g.nations[0].stock[good]).toBe(1000 + before.income[good] - before.needs[good]);
  expect(g.provinces[0].morale).toBe(80);
  expect(g.events.some((e) => e.type === 'shortage')).toBe(false);
});

test('eachGoodThatRunsOutCostsMoraleInTheWholeCountryAndTheStoreStopsAtNothing', () => {
  const g = game();
  g.nations[0].stock = { ...plenty(), iron: 10, coal: 0 };
  dailyUpdate(g);
  expect(g.nations[0].stock).toMatchObject({ iron: 0, coal: 0 });
  expect(g.provinces.filter((p) => p.owner === 0).map((p) => p.morale)).toEqual([80 - 2 * SHORTAGE_MORALE_LOSS, 80 - 2 * SHORTAGE_MORALE_LOSS]);
  expect(g.provinces.filter((p) => p.owner === 1).every((p) => p.morale === 80)).toBe(true);
  const e = g.events.find((x) => x.type === 'shortage')!;
  expect(e).toMatchObject({ nation: 0, goods: ['iron', 'coal'] });
  expect(describeEvent(viewFor(g, 0), e)).toBe('Out of iron and coal: morale is falling across the country.');
  expect(viewFor(g, 1).events.some((x) => x.type === 'shortage')).toBe(false);
  expect(deserialize(serialize(g)).events).toEqual(g.events);
  for (let i = 0; i < 30; i++) dailyUpdate(g);
  expect(g.provinces[0].morale).toBe(SHORTAGE_MORALE_FLOOR);
  g.nations[0].stock = { ...plenty(), iron: 9990, coal: 9990, food: 9990, wood: 9990, oil: 9990 };
  dailyUpdate(g);
  expect(g.provinces[0].morale).toBeGreaterThan(SHORTAGE_MORALE_FLOOR);
});

test('whatRunsLowIsBoughtWhenAskedFor', () => {
  const g = game();
  g.nations[0].stock = { ...plenty(), iron: 0, coal: 20, money: 3000 };
  applyOrder(g, { type: 'autoFood', nation: 0, on: true });
  dailyUpdate(g);
  expect(g.events.some((e) => e.type === 'shortage')).toBe(false);
  expect(g.nations[0].stock.iron).toBeGreaterThan(0);
});

test('aGameFromBeforePoliticsAndTaxesWereDroppedIsReadAndLosesThem', () => {
  const old = JSON.parse(serialize(game()));
  for (const n of old.nations) n.statecraft = ({ tax: 60, government: 'monarchy', stability: 60, discontent: 25, influence: 20, lastReformDay: null, spending: 120, budget: { military: 40, administration: 20, infrastructure: 20, welfare: 20 } });
  const read = deserialize(JSON.stringify(old));
  expect(read.nations[0]).not.toHaveProperty('statecraft');
  expect(serialize(read)).toBe(serialize(game()));
});
