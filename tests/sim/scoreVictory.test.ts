import { SCORE_RULES } from '../../src/sim/balance';
import { resolveConquest } from '../../src/sim/conquest';
import { candidateGroups, pickWinner, scoreDay, type ScoreGroup } from '../../src/sim/score';
import { setRelation } from '../../src/sim/relations';
import { step } from '../../src/sim/step';
import type { GameState, ScoreCard } from '../../src/sim/types';
import { tiny } from './helpers';

const card = (total: number): ScoreCard => ({ land: 0, building: 0, army: 0, morale: 0, rule: 0, economy: 0, total });

/** n nations in a score game, all at peace, ids 0..n-1; `humans` are players */
function game(n: number, humans: number[]): GameState {
  const g = tiny();
  g.rules = SCORE_RULES;
  g.nations = Array.from({ length: n }, (_, id) => ({ ...g.nations[id % 2], id, isHuman: humans.includes(id), alive: true }));
  const pairs = (n * (n - 1)) / 2;
  g.relations = new Array(pairs).fill('peace');
  g.peaceMade = new Array(pairs).fill(-1);
  g.opinion = g.nations.map(() => new Array<number>(n).fill(0));
  return g;
}
const ally = (g: GameState, a: number, b: number) => setRelation(g, a, b, 'alliance');
const scoresOf = (...totals: number[]) => totals.map(card);
const key = (gs: ScoreGroup[]) => gs.map((x) => x.members.join('+')).sort();

test('a player at 800 wins alone', () => {
  const g = game(3, [0]);
  const group = pickWinner(candidateGroups(g, scoresOf(800, 0, 0)), () => 1);
  expect(group?.members).toEqual([0]);
  expect(group?.share).toBe(1000);
});

test('a computer nation at 900 does not win', () => {
  const g = game(3, [0]);
  expect(pickWinner(candidateGroups(g, scoresOf(100, 900, 0)), () => 1)).toBeNull();
});

test('two allied nations with 1500 together win, even if one is a computer', () => {
  const g = game(3, [0]);
  ally(g, 0, 1);
  const group = pickWinner(candidateGroups(g, scoresOf(700, 800, 0)), () => 1);
  expect(group?.members).toEqual([0, 1]);
});

test('two allies with 1499 do not', () => {
  const g = game(3, [0]);
  ally(g, 0, 1);
  expect(pickWinner(candidateGroups(g, scoresOf(700, 799, 0)), () => 1)).toBeNull();
});

test('a chain A-B, B-C without A-C is two groups, not one', () => {
  const g = game(3, [0, 1, 2]);
  ally(g, 0, 1);
  ally(g, 1, 2);
  expect(key(candidateGroups(g, scoresOf(1, 1, 1)))).toEqual(['0', '0+1', '1', '1+2', '2']);
  ally(g, 0, 2);
  expect(key(candidateGroups(g, scoresOf(1, 1, 1)))).toContain('0+1+2');
});

test('groups are listed once, capped at four, and dead nations drop out', () => {
  const g = game(6, [0]);
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) ally(g, a, b);
  const all = key(candidateGroups(g, scoresOf(1, 1, 1, 1, 1, 1)));
  expect(new Set(all).size).toBe(all.length);
  expect(all.filter((k) => k.split('+').length === 5)).toEqual([]);
  expect(all).toContain('1+2+3+4'.replace('1', '0'));
  g.nations[4].alive = false;
  expect(key(candidateGroups(g, scoresOf(1, 1, 1, 1, 1, 1))).some((k) => k.split('+').includes('4'))).toBe(false);
});

test('requirePlayer false also returns computer-only nations and groups', () => {
  const g = game(3, [0]);
  ally(g, 1, 2);
  expect(key(candidateGroups(g, scoresOf(0, 0, 0)))).toEqual(['0']);
  expect(key(candidateGroups(g, scoresOf(0, 0, 0), { requirePlayer: false }))).toEqual(['0', '1', '1+2', '2']);
});

const grp = (members: number[], total: number, threshold: number): ScoreGroup => ({ members, total, threshold, share: Math.floor((total * 1000) / threshold) });

test('when two groups reach their line the same day the higher share wins', () => {
  const solo = grp([2], 900, 800); // 1125
  const duo = grp([0, 1], 1650, 1500); // 1100
  expect(pickWinner([duo, solo], () => 1)).toBe(solo);
  expect(pickWinner([solo, grp([0, 1], 1800, 1500)], () => 1)?.members).toEqual([0, 1]);
});

test('equal share: more provinces wins', () => {
  const a = grp([0], 800, 800);
  const b = grp([1, 2], 1500, 1500);
  expect(pickWinner([a, b], (m) => (m.length === 2 ? 5 : 3))).toBe(b);
  expect(pickWinner([a, b], (m) => (m.length === 2 ? 3 : 5))).toBe(a);
});

test('then lowest id', () => {
  const a = grp([3], 800, 800);
  const b = grp([1, 2], 1500, 1500);
  expect(pickWinner([a, b], () => 4)).toBe(b);
  expect(pickWinner([b, a], () => 4)).toBe(b);
});

test('day 80 without anyone reaching: highest share among player groups wins', () => {
  const a = grp([0], 600, 800); // 750
  const b = grp([1, 2], 1200, 1500); // 800
  expect(pickWinner([a, b], () => 1)).toBeNull();
  expect(pickWinner([a, b], () => 1, true)).toBe(b);
  expect(pickWinner([], () => 0, true)).toBeNull();
});

test('scoreDay names the highest-scoring player of the winning group and records the victory', () => {
  const g = game(2, [0]);
  g.provinces.forEach((p) => (p.owner = 0));
  g.nations[1].alive = false;
  scoreDay(g);
  expect(g.scores).toHaveLength(2);
  expect(g.scores[0].total).toBeGreaterThanOrEqual(800);
  expect(g.winner).toBe(0);
  expect(g.events.at(-1)).toMatchObject({ type: 'victory', nation: 0, allies: [] });
});

test('scoreDay on the last day ends the game with the best player group; with no players nobody wins', () => {
  const g = game(2, [0]);
  g.tick = 80 * 144;
  scoreDay(g);
  expect(g.winner).toBe(0);
  const h = game(2, []);
  h.tick = 80 * 144;
  scoreDay(h);
  expect(h.winner).toBeNull();
  const early = game(2, [0]);
  early.provinces.forEach((p) => (p.owner = 1));
  early.tick = 79 * 144;
  scoreDay(early);
  expect(early.winner).toBeNull();
});

test('step scores each day change in a score game, not in a conquest game', () => {
  const g = game(2, [0]);
  g.tick = 144 - 1;
  step(g);
  expect(g.scores).toHaveLength(2);
  const c = tiny();
  c.tick = 144 - 1;
  step(c);
  expect(c.scores).toEqual([]);
});

test('conquest of 60 percent does not end a score game', () => {
  const g = tiny();
  g.rules = SCORE_RULES;
  g.armies[0].at = 2; // nation 0's army stands in nation 1's province at war
  resolveConquest(g);
  expect(g.provinces[2].owner).toBe(0);
  g.armies[0].at = 3;
  resolveConquest(g);
  expect(g.provinces.every((p) => p.owner === 0) || g.nations[1].alive === false).toBe(true);
  expect(g.winner).toBeNull();
});

test('a conquest game is unchanged', () => {
  const g = tiny();
  g.armies[0].at = 2;
  resolveConquest(g);
  g.armies[0].at = 3;
  resolveConquest(g);
  expect(g.winner).toBe(0);
});
