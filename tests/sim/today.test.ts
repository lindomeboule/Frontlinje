import { createWorldGame, dailyYield, dayPercent, SCORE_RULES, SOLO_RULES, step, STEPS_PER_DAY, touches, viewFor, type DayEvent, type GameState } from '../../src/sim';
import { drawDayEvent } from '../../src/sim/today';
import { makeNewspaper } from '../../src/match/newspaper';
import { concernsMe, describeEvent, nearbyNations } from '../../src/game/text';
import { WORLD } from '../../src/world/world';

const game = (): GameState => createWorldGame(WORLD, { seed: 3, human: 0, rules: SOLO_RULES });

test('one event a day, somewhere it matters, and not twice running in the same region', () => {
  const g = game(), kinds = new Map<string, number>();
  let before: DayEvent | undefined;
  for (let day = 1; day <= 120; day++) {
    g.tick = day * STEPS_PER_DAY;
    drawDayEvent(g);
    expect(g.today).toBeDefined();
    expect(g.today!.region).not.toBe(before?.region);
    expect(g.provinces.some((p) => touches(g.today!, p))).toBe(true);
    kinds.set(g.today!.kind, (kinds.get(g.today!.kind) ?? 0) + 1);
    before = g.today;
  }
  expect(kinds.size).toBe(4);
  for (const n of kinds.values()) expect(n).toBeGreaterThan(10);
});

test('it leaves the game\'s own dice alone, and games without cards have none', () => {
  const g = game(), rng = g.rng;
  drawDayEvent(g);
  expect(g.rng).toBe(rng);
  const old = createWorldGame(WORLD, { seed: 3, human: 0, rules: SCORE_RULES });
  for (let i = 0; i < STEPS_PER_DAY; i++) step(old);
  expect(old.today).toBeUndefined();
});

test('it counts for the provinces it touches only', () => {
  const farm = { region: 1, resource: 'food' as const }, well = { region: 1, resource: 'oil' as const }, away = { region: 2, resource: 'food' as const };
  expect(dayPercent({ kind: 'poorHarvest', region: 1 }, farm)).toEqual({ goods: 50, money: 100 });
  expect(dayPercent({ kind: 'poorHarvest', region: 1 }, well).goods).toBe(100);
  expect(dayPercent({ kind: 'poorHarvest', region: 1 }, away).goods).toBe(100);
  expect(dayPercent({ kind: 'oilFind', region: 1 }, well).goods).toBe(200);
  const p = { morale: 80, buildings: [] };
  const [goods, money] = dailyYield(p);
  expect(dailyYield(p, 0, 0, dayPercent({ kind: 'strike', region: 1 }, well))).toEqual([Math.floor(goods / 2), Math.floor(money / 2)]);
});

test('the income a player is shown is what comes in, event and all', () => {
  const g = game(), mine = g.provinces.find((p) => p.owner === 0 && p.resource === 'food')!;
  const usual = viewFor(g, 0).income.food;
  g.today = { kind: 'richHarvest', region: mine.region! };
  expect(viewFor(g, 0).income.food).toBeGreaterThan(usual);
});

test('the paper and the chronicle tell of it', () => {
  const g = game(), mine = g.provinces.find((p) => p.owner === 0)!;
  const e = { tick: 0, type: 'today' as const, kind: 'strike' as const, region: mine.region! };
  const paper = makeNewspaper(g, [e], []);
  expect(paper.headline).toMatch(/^Strike in /);
  expect(paper.news[0]).toContain('half');
  const v = viewFor(g, 0);
  expect(concernsMe(v, e, nearbyNations(v))).toBe(true);
  expect(describeEvent(v, e)).toMatch(/^Strike in .*today\.$/);
});
