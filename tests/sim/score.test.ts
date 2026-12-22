import { fullLand, scoreAll, scoreNation } from '../../src/sim/score';
import { createWorldGame } from '../../src/sim/worldSetup';
import { WORLD } from '../../src/world/world';

const fresh = () => createWorldGame(WORLD, { seed: 1, human: 0 });

test('full land is 10 percent rounded up', () => {
  expect(fullLand(875)).toBe(88);
  expect(fullLand(WORLD.provinces.length)).toBe(158);
  expect(fullLand(10)).toBe(1);
});

test('a nation with only its starting provinces cannot score high', () => {
  const g = fresh();
  for (const n of g.nations) {
    const s = scoreNation(g, n.id);
    expect([18, 25, 31, 37]).toContain(s.land);
    expect(s.morale).toBeLessThanOrEqual(39);
    expect(s.rule).toBeLessThanOrEqual(39);
  }
});

test('parts cap at 500 and total is their sum', () => {
  const g = fresh();
  for (const p of g.provinces) {
    p.owner = 0;
    p.morale = 80;
  }
  g.nations[0].statecraft.stability = 100;
  g.nations[0].statecraft.discontent = 0;
  const s = scoreNation(g, 0);
  expect(s.land).toBe(500);
  expect(s.morale).toBe(500);
  expect(s.rule).toBe(500);
  expect(s.total).toBe(s.land + s.building + s.army + s.morale + s.rule + s.economy);
  expect(s.total).toBeLessThanOrEqual(3000);
});

test('nobody starts near a win', () => {
  const g = fresh();
  expect(Math.max(...scoreAll(g).map((s) => s.total))).toBeLessThan(800);
});

test('dead nations score zero', () => {
  const g = fresh();
  g.nations[3].alive = false;
  expect(scoreNation(g, 3)).toEqual({ land: 0, building: 0, army: 0, morale: 0, rule: 0, economy: 0, total: 0 });
});
