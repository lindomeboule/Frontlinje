import { deserialize, serialize } from '../../src/app/save';
import { makeNewspaper } from '../../src/match/newspaper';
import { BOUNTY_FROM_DAY, BOUNTY_MOST, BOUNTY_POINTS, CHALLENGE_RULES, MATCH_RULES, SCORE_RULES, SOLO_RULES, STEPS_PER_DAY } from '../../src/sim/balance';
import { leadersOf } from '../../src/sim/bounty';
import { resolveConquest } from '../../src/sim/conquest';
import { scoreNation } from '../../src/sim/score';
import type { GameState } from '../../src/sim/types';
import { tiny } from './helpers';

const card = (total: number) => ({ land: total, building: 0, army: 0, morale: 0, economy: 0, total });
/** two players at war; 1 leads, and an army of 0 stands in its province 2 */
function game(): GameState {
  const g = tiny();
  g.rules = { ...SCORE_RULES, bounty: true };
  g.nations[1].isHuman = true;
  g.tick = (BOUNTY_FROM_DAY - 1) * STEPS_PER_DAY;
  g.scores = [card(100), card(200)];
  g.armies[0].at = 2;
  return g;
}

test('a province taken from the leader gives points, in the score, the news and the save', () => {
  const g = game();
  expect(leadersOf(g)).toEqual([1]);
  const before = scoreNation(g, 0).total;
  resolveConquest(g);
  expect(g.nations[0].bounty).toBe(BOUNTY_POINTS);
  const after = scoreNation(g, 0);
  expect(after.bounty).toBe(BOUNTY_POINTS);
  expect(after.total).toBeGreaterThanOrEqual(before + BOUNTY_POINTS);
  const e = g.events.find((x) => x.type === 'conquered')!;
  expect(e).toMatchObject({ bounty: BOUNTY_POINTS });
  expect(makeNewspaper(g, [e], []).news.join()).toContain(`the leader: +${BOUNTY_POINTS} points`);
  g.scores = [after, card(200)];
  expect(deserialize(serialize(g))).toEqual(g);
});

test('the same province gives points only once, and there is a most', () => {
  const g = game();
  resolveConquest(g);
  g.provinces[2].owner = 1;
  resolveConquest(g);
  expect(g.nations[0].bounty).toBe(BOUNTY_POINTS);
  const full = game();
  full.nations[0].bounty = BOUNTY_MOST;
  resolveConquest(full);
  expect(full.nations[0].bounty).toBe(BOUNTY_MOST);
});

test('nobody leads early, when it is even, alone, or in a game without the rule', () => {
  const none = (change: (g: GameState) => void) => { const g = game(); change(g); expect(leadersOf(g)).toEqual([]); resolveConquest(g); expect(g.nations[0].bounty).toBeUndefined(); };
  none((g) => { g.tick--; });
  none((g) => { g.scores[0] = card(200); });
  none((g) => { g.nations[1].isHuman = false; });
  none((g) => { delete g.rules.bounty; });
  expect([MATCH_RULES.bounty, CHALLENGE_RULES.bounty, SOLO_RULES.bounty]).toEqual([true, true, undefined]);
});

test('in a challenge the computer can lead, but only a player gets the points', () => {
  const g = game();
  g.rules.challenge = true;
  g.nations[1].isHuman = false;
  expect(leadersOf(g)).toEqual([1]);
  g.scores = [card(300), card(200)];
  g.armies[0].at = 0;
  g.armies[1].at = 1;
  resolveConquest(g);
  expect(g.provinces[1].owner).toBe(1);
  expect(g.nations[1].bounty).toBeUndefined();
});

test('between teams the whole team leads', () => {
  const g = game();
  g.rules.teams = 2;
  g.nations = [0, 1, 2, 3].map((id) => ({ ...g.nations[id % 2], id, team: id < 2 ? 1 : 2, isHuman: true }));
  g.scores = [300, 0, 160, 150].map(card);
  expect(leadersOf(g)).toEqual([2, 3]);
});
