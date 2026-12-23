import { decideOrders } from '../../src/ai/simpleAi';
import { applyOrder, createWorldGame, SOLO_RULES, step, STEPS_PER_DAY, viewFor } from '../../src/sim';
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
