import { deserialize, serialize } from '../../src/app/save';
import { describeEvent } from '../../src/game/text';
import {
  applyOrder, buildCost, buildSteps, BUILDINGS, dailyUpdate, dailyYield, defensePercent, levelOf, MAX_LEVEL, moraleCap, railPercent, recruitSteps,
  scoreNation, step, viewFor, type Building, type GameState,
} from '../../src/sim';
import { tiny } from './helpers';

function rich(): GameState {
  const g = tiny();
  g.relations = ['peace'];
  g.nations[0].stock = { food: 9999, wood: 9999, iron: 9999, coal: 9999, oil: 9999, money: 9999 };
  g.provinces[0].buildings = [];
  return g;
}
const build = (g: GameState, building: Building) => applyOrder(g, { type: 'build', nation: 0, province: 0, building });

test('aBuildingIsRaisedLevelByLevelToFourAndNoFurther', () => {
  const g = rich(), p = g.provinces[0];
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const before = g.nations[0].stock.money;
    expect(build(g, 'works')).toEqual({ ok: true });
    expect(before - g.nations[0].stock.money).toBe(buildCost('works', level).money);
    expect(p.construction!.done - g.tick).toBe(buildSteps('works', level));
    expect(levelOf(p, 'works')).toBe(level - 1); // the old level works on meanwhile
    g.tick = p.construction!.done - 1;
    step(g);
    expect(levelOf(p, 'works')).toBe(level);
    expect(p.buildings).toEqual(['works']);
  }
  const refused = build(g, 'works');
  expect(!refused.ok && refused.reason).toMatch(/highest level/);
  const e = g.events.filter((x) => x.type === 'built');
  p.resource = 'iron';
  expect(e.map((x) => describeEvent(viewFor(g, 0), x))).toEqual([
    `Iron mine finished in ${p.name}.`, ...[2, 3, 4].map((l) => `Iron mine raised to level ${l} in ${p.name}.`),
  ]);
});

test('everyLevelCostsMoreAndGivesMore', () => {
  for (const b of BUILDINGS)
    for (let l = 2; l <= MAX_LEVEL; l++) {
      expect(buildCost(b, l).money!).toBeGreaterThan(buildCost(b, l - 1).money!);
      expect(buildSteps(b, l)).toBeGreaterThan(buildSteps(b, l - 1));
    }
  const at = (b: Building, level: number) => ({ morale: 80, buildings: [b], levels: level > 1 ? { [b]: level } : undefined });
  for (let l = 2; l <= MAX_LEVEL; l++) {
    expect(dailyYield(at('works', l))[0]).toBeGreaterThan(dailyYield(at('works', l - 1))[0]);
    expect(dailyYield(at('trade', l))[1]).toBeGreaterThan(dailyYield(at('trade', l - 1))[1]);
    expect(dailyYield({ ...at('factory', l), morale: 100 })[0]).toBeGreaterThan(dailyYield({ ...at('factory', l - 1), morale: 100 })[0]);
    expect(defensePercent(at('fortress', l))).toBeGreaterThan(defensePercent(at('fortress', l - 1)));
    expect(railPercent(at('railway', l))).toBeGreaterThan(railPercent(at('railway', l - 1)));
    expect(moraleCap(at('hospital', l))).toBeGreaterThan(moraleCap(at('hospital', l - 1)));
    expect(recruitSteps(at('barracks', l), 'infantry')).toBeLessThan(recruitSteps(at('barracks', l - 1), 'infantry'));
    expect(recruitSteps(at('harbour', l), 'ship')).toBeLessThan(recruitSteps(at('harbour', l - 1), 'ship'));
  }
});

test('aHospitalHealsWhoRestsThereAndLiftsMorale', () => {
  const g = rich(), p = g.provinces[0], a = g.armies.find((x) => x.owner === 0)!;
  a.at = 0;
  a.hp.infantry = 13;
  p.morale = 80;
  dailyUpdate(g);
  expect([a.hp.infantry, p.morale]).toEqual([13, 80]);
  p.buildings = ['hospital'];
  dailyUpdate(g);
  expect([a.hp.infantry, p.morale]).toEqual([20, 85]);
});

test('levelsAreSavedSeenOnlyByThoseWhoSeeTheProvinceAndCountForPoints', () => {
  const g = rich(), p = g.provinces[0];
  p.buildings = ['fortress'];
  const before = scoreNation(g, 0).building;
  p.levels = { fortress: 4 };
  expect(scoreNation(g, 0).building).toBeGreaterThan(before);
  expect(deserialize(serialize(g)).provinces[0].levels).toEqual({ fortress: 4 });
  for (const bad of [{ fortress: 5 }, { fortress: 1 }, { barracks: 2 }, 3]) {
    const s = JSON.parse(serialize(g));
    s.provinces[0].levels = bad;
    expect(() => deserialize(JSON.stringify(s))).toThrow(/building levels/);
  }
  const mine = viewFor(g, 0).provinces[0];
  expect(mine.levels).toEqual({ fortress: 4 });
  expect(mine.levels).not.toBe(p.levels);
  for (const n of g.nations) for (const q of viewFor(g, n.id).provinces) if (!q.visible) expect(q.levels).toBeUndefined();
});
