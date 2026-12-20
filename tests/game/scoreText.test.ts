import { PART_NAMES, PARTS, rankGroups, rankNations, toGoal } from '../../src/game/scoreText';
import { setRelation } from '../../src/sim/relations';
import { candidateGroups } from '../../src/sim/score';
import { SCORE_RULES } from '../../src/sim/balance';
import type { GameState, ScoreCard } from '../../src/sim/types';
import { viewFor } from '../../src/sim/view';
import { tiny } from '../sim/helpers';

const card = (total: number): ScoreCard => ({ land: 0, building: 0, army: 0, morale: 0, rule: 0, economy: 0, total });

test('how far a total is from its line', () => {
  expect(toGoal(612, 800)).toBe('612 of 800 – 188 to go');
  expect(toGoal(900, 800)).toBe('900 of 800 – done');
  expect(toGoal(800, 800)).toBe('800 of 800 – done');
  expect(toGoal(0, 1500)).toBe('0 of 1500 – 1500 to go');
});

test('the six parts have English names, in a fixed order', () => {
  expect(PART_NAMES).toEqual({ land: 'Land', building: 'Buildings', army: 'Army', morale: 'Morale', rule: 'Government', economy: 'Economy' });
  expect(PARTS).toEqual(['land', 'building', 'army', 'morale', 'rule', 'economy']);
});

const nation = (id: number, alliedWith: number[] = [], isHuman = false, alive = true) => ({ id, alive, isHuman, alliedWith });

test('nations ranked by total, ties by lowest id, the fallen left out', () => {
  const nations = [nation(0), nation(1), nation(2, [], false, false), nation(3)];
  const scores = [card(100), card(300), card(900), card(100)];
  expect(rankNations(nations, scores)).toEqual([
    { nation: 1, total: 300 },
    { nation: 0, total: 100 },
    { nation: 3, total: 100 },
  ]);
  // before the first score day there are no cards
  expect(rankNations(nations, [])).toEqual([
    { nation: 0, total: 0 },
    { nation: 1, total: 0 },
    { nation: 3, total: 0 },
  ]);
});

test('alliance groups: pairwise allied, listed once at their largest, ranked by total', () => {
  // 0-1-2 all allied; 3-4 allied; 4-5 allied but 3-5 not
  const nations = [nation(0, [1, 2], true), nation(1, [0, 2]), nation(2, [0, 1]), nation(3, [4]), nation(4, [3, 5], true), nation(5, [4])];
  const scores = [card(100), card(100), card(100), card(500), card(400), card(10)];
  expect(rankGroups(nations, scores)).toEqual([
    { members: [3, 4], total: 900, hasPlayer: true },
    { members: [4, 5], total: 410, hasPlayer: true },
    { members: [0, 1, 2], total: 300, hasPlayer: true },
  ]);
});

test('groups made from a view agree with the server rule (candidateGroups)', () => {
  const g: GameState = tiny();
  g.rules = SCORE_RULES;
  const n = 5;
  g.nations = Array.from({ length: n }, (_, id) => ({ ...g.nations[id % 2], id, isHuman: id === 0 || id === 3, alive: true }));
  const pairs = (n * (n - 1)) / 2;
  g.relations = new Array(pairs).fill('peace');
  g.peaceMade = new Array(pairs).fill(-1);
  g.opinion = g.nations.map(() => new Array<number>(n).fill(0));
  setRelation(g, 0, 1, 'alliance');
  setRelation(g, 1, 2, 'alliance');
  setRelation(g, 0, 2, 'alliance');
  setRelation(g, 2, 4, 'alliance');
  g.scores = [card(10), card(20), card(30), card(40), card(50)];
  const view = viewFor(g, 3);
  const fromView = rankGroups(view.nations, view.scores).map((x) => x.members.join('+')).sort();
  const all = candidateGroups(g, g.scores, { requirePlayer: false }).filter((x) => x.members.length > 1);
  const largest = all.filter((x) => !all.some((o) => o.members.length > x.members.length && x.members.every((m) => o.members.includes(m))));
  expect(fromView).toEqual(largest.map((x) => x.members.join('+')).sort());
  expect(rankGroups(view.nations, view.scores).find((x) => x.members.join('+') === '2+4')?.hasPlayer).toBe(false);
});

test('one point to go reads fine', () => {
  expect(toGoal(799, 800)).toBe('799 of 800 – 1 to go');
});
