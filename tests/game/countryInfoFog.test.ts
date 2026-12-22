import { noUnits } from '../../src/sim';
import { countryInfo } from '../../src/game/countryInfo';
import { SCORE_RULES } from '../../src/sim/balance';
import { viewFor } from '../../src/sim/view';
import { createWorldGame } from '../../src/sim/worldSetup';
import { WORLD } from '../../src/world/world';

/** a world game where another nation's army stands in a province next to nation 0's land */
function setup() {
  const g = createWorldGame(WORLD, { seed: 1, human: 0, rules: SCORE_RULES });
  const p = g.provinces.find((q) => q.owner !== 0 && q.neighbors.some((e) => g.provinces[e.to].owner === 0))!;
  const mine = g.provinces[p.neighbors.find((e) => g.provinces[e.to].owner === 0)!.to];
  const foe = g.armies.find((a) => a.owner === p.owner)!;
  foe.at = p.id;
  foe.path = [];
  foe.hp = { ...noUnits(), infantry: 30, cavalry: 0, artillery: 0, armored: 0 }; // 3 units
  g.armies = g.armies.filter((a) => a.owner !== 0 && (a === foe || a.owner !== p.owner));
  return { g, p, mine, foe };
}

test('a nation with a distant army shows sizes, not units', () => {
  const { g, p } = setup();
  const info = countryInfo(viewFor(g, 0), p.id, false, () => undefined)!;
  expect(info.armies).toBe(1);
  expect(info.units).toBeNull();
  expect(info.sizes).toBe('1 small');
});

test('a nation whose armies are all near shows exact units', () => {
  const { g, p, mine } = setup();
  g.armies.push({ id: 900, owner: 0, hp: { ...noUnits(), infantry: 50, cavalry: 0, artillery: 0, armored: 0 }, at: mine.id, path: [], progressM: 0, inBattle: false });
  const info = countryInfo(viewFor(g, 0), p.id, false, () => undefined)!;
  expect(info.units).toBe(3);
});
