import { decideOrders } from '../../src/ai/simpleAi';
import { setRelation } from '../../src/sim/relations';
import { applyOrder, CHALLENGE_RULES, createWorldGame, SOLO_RULES, step, STEPS_PER_DAY, viewFor } from '../../src/sim';
import { layoutOf, worldOf } from '../../src/world/scenarios';

/** 25 days on the states map with the computer everywhere else; the player gives no orders but the first ones */
function play(first: (g: ReturnType<typeof createWorldGame>, me: number) => void) {
  const me = layoutOf('states').names.indexOf('Kansas');
  const g = createWorldGame(worldOf('states'), { seed: 4, human: me, rules: SOLO_RULES, map: 'states' });
  first(g, me);
  const start = g.provinces.filter((p) => p.owner === me).map((p) => p.id);
  for (let i = 0; i < 25 * STEPS_PER_DAY; i++) {
    for (const n of g.nations) if (n.alive && !n.isHuman && (g.tick + n.id) % 36 === 0) for (const o of decideOrders(viewFor(g, n.id, true))) applyOrder(g, o);
    step(g);
  }
  return { g, me, start };
}

test('the computer leaves a player in peace, and one who fights all neighbours and then does nothing loses no land', () => {
  const quiet = play(() => {});
  expect(quiet.g.events.some((e) => e.type === 'warDeclared' && e.target === quiet.me)).toBe(false);
  const { g, me, start } = play((game, id) => {
    const near = new Set(game.provinces.filter((p) => p.owner === id).flatMap((p) => p.neighbors.map((e) => game.provinces[e.to].owner)));
    for (const n of near) if (n !== id) expect(applyOrder(game, { type: 'declareWar', nation: id, target: n }).ok).toBe(true);
  });
  expect(start.every((p) => g.provinces[p].owner === me)).toBe(true);
  // and it wants peace
  expect(g.events.some((e) => e.type === 'proposed' && e.target === me && e.kind === 'peace')).toBe(true);
}, 60_000);

test('in a challenge the player gets some days, one enemy at a time, and peace for the asking when beaten', () => {
  const me = layoutOf('states').names.indexOf('Kansas');
  const g = createWorldGame(worldOf('states'), { seed: 4, human: me, rules: CHALLENGE_RULES, map: 'states' });
  const mine = g.provinces.filter((p) => p.owner === me);
  // a neighbour that has nobody weaker than the player to go for
  const foe = g.provinces[mine.flatMap((p) => p.neighbors).find((e) => g.provinces[e.to].owner !== me)!.to].owner;
  for (const n of g.nations) if (n.id !== me && n.id !== foe) setRelation(g, n.id, foe, 'passage');
  const goes = () => decideOrders(viewFor(g, foe, true)).some((o) => o.type === 'declareWar' && o.target === me);
  g.tick = 9 * STEPS_PER_DAY;
  expect(goes()).toBe(false);
  g.tick = 10 * STEPS_PER_DAY;
  expect(goes()).toBe(true);
  const other = g.nations.find((n) => n.id !== me && n.id !== foe)!.id;
  setRelation(g, me, other, 'war');
  expect(goes()).toBe(false);

  setRelation(g, me, foe, 'war');
  applyOrder(g, { type: 'propose', nation: me, target: foe, kind: 'peace' });
  const answer = () => decideOrders(viewFor(g, foe, true)).find((o) => o.type === 'respond');
  // it is winning: no peace yet
  g.provinces.filter((p) => p.owner === other).forEach((p) => (p.owner = foe));
  expect(answer()).toMatchObject({ accept: false });
  mine.slice(0, 2).forEach((p) => (p.owner = other));
  expect(answer()).toMatchObject({ accept: true });
});
