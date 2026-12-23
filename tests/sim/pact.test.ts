import { decideOrders } from '../../src/ai/simpleAi';
import { deserialize, serialize } from '../../src/app/save';
import { actionsFor, proposalText } from '../../src/game/diplomacy';
import { applyOrder, step, STEPS_PER_DAY, viewFor, type GameState } from '../../src/sim';
import { scoreDay } from '../../src/sim/score';
import { CHALLENGE_RULES, PACT_BROKEN_MORALE, SCORE_RULES, SOLO_WIN } from '../../src/sim/balance';
import { pactUntil, relationOf, setRelation } from '../../src/sim/relations';
import { tiny } from './helpers';

/** 0 and 1 have promised each other peace for some days */
function promised(days = 5, from: 'peace' | 'war' = 'peace'): GameState {
  const g = tiny();
  g.rules = { ...SCORE_RULES, lastDay: null };
  setRelation(g, 0, 1, from);
  expect(applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'pact', days }).ok).toBe(true);
  expect(proposalText(viewFor(g, 1), g.proposals[0])).toContain(`for ${days} days`);
  expect(applyOrder(g, { type: 'respond', nation: 1, proposal: g.proposals[0].id, accept: true }).ok).toBe(true);
  return g;
}

test('a promise holds for its days, and is gone after them', () => {
  const g = promised(3);
  expect(viewFor(g, 1).nations[0].pactUntil).toBe(3 * STEPS_PER_DAY);
  expect(actionsFor(viewFor(g, 0), 1).find((a) => a.action === 'declareWar')!.help).toContain('until day 4');
  expect(pactUntil(deserialize(serialize(g)), 1, 0)).toBe(3 * STEPS_PER_DAY);
  g.tick = 3 * STEPS_PER_DAY;
  const morale = g.provinces[0].morale;
  applyOrder(g, { type: 'declareWar', nation: 0, target: 1 });
  expect(g.provinces[0].morale).toBe(morale);
  expect(g.events.some((e) => e.type === 'pactBroken')).toBe(false);
});

test('made in the middle of a day it holds to the end of the last one', () => {
  const g = tiny();
  g.tick = 60;
  applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'pact', days: 5 });
  applyOrder(g, { type: 'respond', nation: 1, proposal: 0, accept: true });
  expect(pactUntil(g, 0, 1)).toBe(6 * STEPS_PER_DAY);
  expect(actionsFor(viewFor(g, 0), 1).find((a) => a.action === 'declareWar')!.help).toContain('until day 7');
});

test('at war it makes peace, and a shorter promise does not cut a longer one', () => {
  const g = promised(10, 'war');
  expect(relationOf(g, 0, 1)).toBe('peace');
  applyOrder(g, { type: 'propose', nation: 1, target: 0, kind: 'pact', days: 3 });
  applyOrder(g, { type: 'respond', nation: 0, proposal: g.proposals[0].id, accept: true });
  expect(pactUntil(g, 0, 1)).toBe(10 * STEPS_PER_DAY);
});

test('breaking it costs morale at home only, and trust, by declaration and by a sudden attack alike', () => {
  for (const sudden of [false, true]) {
    const g = promised(10), mine = g.provinces[0].morale, theirs = g.provinces[3].morale;
    if (sudden) {
      applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2, surprise: [1] });
      while (relationOf(g, 0, 1) !== 'war') step(g);
    } else applyOrder(g, { type: 'declareWar', nation: 0, target: 1 });
    expect(g.provinces[0].morale).toBe(mine - PACT_BROKEN_MORALE);
    expect(g.provinces[3].morale).toBe(theirs);
    expect(g.opinion[1][0]).toBeLessThan(-20);
    expect(g.events.filter((e) => e.type === 'pactBroken')).toHaveLength(1);
    expect(pactUntil(g, 0, 1)).toBe(-1);
  }
});

test('in a challenge the computer can win, but not before day 80', () => {
  const g = tiny();
  g.rules = CHALLENGE_RULES;
  g.nations[0].isHuman = false;
  for (const p of g.provinces) if (p.id) p.owner = 1;
  g.provinces.forEach((p) => { p.buildings = p.owner ? ['fortress', 'factory', 'works', 'trade'] : []; });
  g.tick = 20 * STEPS_PER_DAY;
  scoreDay(g);
  expect(g.scores[1].total).toBeGreaterThan(SOLO_WIN);
  expect(g.winner).toBeNull();
  g.tick = 79 * STEPS_PER_DAY - 1;
  scoreDay(g);
  expect(g.winner).toBeNull();
  g.tick = 79 * STEPS_PER_DAY;
  scoreDay(g);
  expect(g.winner).toBe(1);
});

test('only the lengths there are, and only with a number of days', () => {
  const g = tiny();
  for (const days of [undefined, 0, 4, 400]) expect(applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'pact', days }).ok).toBe(false);
});

test('the computer promises, and in a challenge it keeps its word and otherwise may attack', () => {
  const g = tiny();
  applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'pact', days: 5 });
  expect(decideOrders(viewFor(g, 1))).toContainEqual({ type: 'respond', nation: 1, proposal: 0, accept: true });
  const war = (h: GameState) => decideOrders(viewFor(h, 1)).some((o) => o.type === 'declareWar');
  const calm = tiny();
  setRelation(calm, 0, 1, 'peace');
  calm.tick = 10 * STEPS_PER_DAY;
  expect(war(calm)).toBe(false);
  calm.rules = CHALLENGE_RULES;
  expect(war(calm)).toBe(true);
  calm.pacts = [[0, 1, 20 * STEPS_PER_DAY]];
  expect(war(calm)).toBe(false);
  expect(deserialize(serialize(calm)).rules.challenge).toBe(true);
});
