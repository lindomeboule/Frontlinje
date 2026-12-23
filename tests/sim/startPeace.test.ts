import { deserialize, serialize } from '../../src/app/save';
import { decideOrders } from '../../src/ai/simpleAi';
import { actionsFor } from '../../src/game/diplomacy';
import { applyOrder, createWorldGame, STEPS_PER_DAY, viewFor, type GameState } from '../../src/sim';
import { SCORE_RULES } from '../../src/sim/balance';
import { peaceForPlayer } from '../../src/sim/diplomacy';
import { MSG } from '../../src/sim/messages';
import { peaceMadeAt, relationOf, setRelation } from '../../src/sim/relations';
import { createMatch } from '../../server/match';
import { paceStepMs, readSettings } from '../../src/match/settings';
import { WORLD } from '../../src/world/world';
import { tiny } from './helpers';

/** nations 0 and 1 at peace, with so many days of peace at the start */
const game = (days: number, humans: boolean[]): GameState => {
  const g = tiny();
  g.rules = { ...SCORE_RULES, ...(days ? { peaceDays: days } : {}) };
  g.nations.forEach((n, i) => (n.isHuman = humans[i]));
  setRelation(g, 0, 1, 'peace');
  return g;
};
const war = (g: GameState, by: number, on: number) => applyOrder(g, { type: 'declareWar', nation: by, target: on });

test('nobody goes to war with a player before the peace is over', () => {
  for (const attacker of [true, false]) {
    const g = game(2, [attacker, true]);
    expect(war(g, 0, 1)).toEqual({ ok: false, reason: MSG.peaceBetweenPlayers(2) });
    g.tick = 2 * STEPS_PER_DAY - 1;
    expect(war(g, 0, 1).ok).toBe(false);
    expect(relationOf(g, 0, 1)).toBe('peace');
    g.tick++;
    expect(war(g, 0, 1).ok).toBe(true);
  }
  expect(MSG.peaceBetweenPlayers(2)).toContain('day 3');
});

test('a player may go to war with a country of the computer, and without the peace with anyone', () => {
  expect(war(game(5, [true, false]), 0, 1).ok).toBe(true);
  expect(war(game(0, [true, true]), 0, 1).ok).toBe(true);
});

test('the button says why it waits', () => {
  const button = (g: GameState) => actionsFor(viewFor(g, 0), 1).find((a) => a.action === 'declareWar')!.disabled;
  expect(button(game(2, [true, true]))).toBe(MSG.peaceBetweenPlayers(2));
  expect(button(game(2, [true, false]))).toBeNull();
  const late = game(2, [true, true]);
  late.tick = 2 * STEPS_PER_DAY;
  expect(button(late)).toBeNull();
});

test('a player who takes over a country during the peace is at war with no other player', () => {
  const g = game(2, [true, true]);
  setRelation(g, 0, 1, 'war');
  g.armies[0].at = 2; // deep in the other's land
  peaceForPlayer(g, 1);
  expect(relationOf(g, 0, 1)).toBe('peace');
  expect(peaceMadeAt(g, 0, 1)).toBe(g.tick);
  expect(g.provinces[g.armies[0].at].owner).toBe(0);
  const after = game(2, [true, true]);
  setRelation(after, 0, 1, 'war');
  after.tick = 2 * STEPS_PER_DAY;
  peaceForPlayer(after, 1);
  expect(relationOf(after, 0, 1)).toBe('war');
});

test('the computer keeps the peace too: it never tries', () => {
  const g = createWorldGame(WORLD, { seed: 5, human: null, rules: { ...SCORE_RULES, peaceDays: 5 } });
  g.nations.forEach((n) => (n.isHuman = n.id % 3 === 0));
  g.tick = 4 * STEPS_PER_DAY;
  const wars = g.nations.filter((n) => n.alive).flatMap((n) => decideOrders(viewFor(g, n.id, true))).filter((o) => o.type === 'declareWar');
  expect(wars.length).toBeGreaterThan(0);
  for (const o of wars) expect(o.type === 'declareWar' && g.nations[o.target].isHuman).toBe(false);
});

test('it is chosen when the game is made, kept in the save and told to those who look', () => {
  for (const bad of [1, 3, -2, '2', null, 1e9]) expect(readSettings({ peace: bad }).ok, String(bad)).toBe(false);
  const s = readSettings({ pace: '8x', peace: 5 });
  if (!s.ok) throw new Error(s.reason);
  expect(s.settings).toMatchObject({ stepMs: paceStepMs('8x'), peace: 5 });
  const sweden = WORLD.nations.findIndex((n) => n.name === 'Sweden');
  const make = (peace?: number) => {
    const r = createMatch('League', 'Ann', sweden, 1, 0, { ...s.settings, peace });
    if (!r.ok) throw new Error(r.reason);
    return r.match;
  };
  const m = make(5);
  expect(m.info(null).peace).toBe(5);
  expect(deserialize(serialize(m.state)).rules.peaceDays).toBe(5);
  expect(make().info(null).peace).toBeUndefined();
  expect(() => deserialize(serialize({ ...m.state, rules: { ...m.state.rules, peaceDays: -1 } }))).toThrow(/rules/);
});
