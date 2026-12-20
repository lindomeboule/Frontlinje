import { SCORE_RULES } from '../../src/sim/balance';
import { setRelation } from '../../src/sim/relations';
import type { GameEvent, GameState, ScoreCard } from '../../src/sim/types';
import { makeNewspaper } from '../../src/match/newspaper';
import { tiny } from '../sim/helpers';

const NAMES = ['Sverige', 'Norge', 'Tyskland', 'Polen', 'Frankrike', 'Italien', 'Spanien'];
const card = (total: number): ScoreCard => ({ land: 0, building: 0, army: 0, morale: 0, rule: 0, economy: 0, total });

/** n nations in a score game, all at peace; today's scores are `totals` (default all 100) */
function game(n: number, totals?: number[]): GameState {
  const g = tiny();
  g.rules = SCORE_RULES;
  g.nations = Array.from({ length: n }, (_, id) => ({
    ...g.nations[id % 2],
    id,
    name: NAMES[id],
    isHuman: id === 0,
    alive: true,
    stock: { food: 1000 + id, wood: 1000, iron: 1000, coal: 1000, oil: 1000, money: 1000 },
  }));
  const pairs = (n * (n - 1)) / 2;
  g.relations = new Array(pairs).fill('peace');
  g.peaceMade = new Array(pairs).fill(-1);
  g.opinion = g.nations.map(() => new Array<number>(n).fill(0));
  g.scores = (totals ?? new Array(n).fill(100)).map(card);
  return g;
}

const war = (nation: number, target: number): GameEvent => ({ tick: 5, type: 'warDeclared', nation, target });
const eliminated = (nation: number): GameEvent => ({ tick: 6, type: 'eliminated', nation });
const conquered = (nation: number, from: number, province = 0): GameEvent => ({ tick: 7, type: 'conquered', nation, from, province });

test('an elimination outranks a war declaration in the headline', () => {
  const g = game(4);
  const paper = makeNewspaper(g, [war(0, 1), eliminated(3)], []);
  expect(paper.headline).toBe('Polen är utslaget');
  expect(paper.news).toContain('Krig! Sverige förklarar Norge krig');
});

test('headline priority: victory, eliminated, alliance, war, conquest, calm', () => {
  const g = game(4);
  const victory: GameEvent = { tick: 9, type: 'victory', nation: 0, allies: [1] };
  const alliance: GameEvent = { tick: 8, type: 'treaty', nation: 1, target: 2, kind: 'alliance' };
  const all = [conquered(2, 3), war(0, 1), alliance, eliminated(3), victory];
  expect(makeNewspaper(g, all, []).headline).toMatch(/^Seger!.*Sverige.*Norge/);
  expect(makeNewspaper(g, all.slice(0, 4), []).headline).toBe('Polen är utslaget');
  expect(makeNewspaper(g, [conquered(2, 3), war(0, 1), alliance], []).headline).toBe('Norge och Tyskland bildar allians');
  expect(makeNewspaper(g, [conquered(2, 3), war(0, 1)], []).headline).toBe('Krig! Sverige förklarar Norge krig');
  expect(makeNewspaper(g, [conquered(2, 3)], []).headline).toBe('Tyskland erövrade 1 provins från Polen');
  expect(makeNewspaper(g, [], []).headline).toBe('Lugn dag i världen');
});

test('conquests are summed per winner and loser, uprisings per nation', () => {
  const g = game(4);
  const events: GameEvent[] = [
    conquered(2, 3, 0),
    conquered(2, 3, 1),
    conquered(2, 3, 2),
    conquered(0, 3, 3),
    { tick: 8, type: 'uprising', nation: 1, province: 0 },
    { tick: 9, type: 'uprising', nation: 1, province: 1 },
  ];
  const paper = makeNewspaper(g, events, []);
  expect(paper.news).toContain('Tyskland erövrade 3 provinser från Polen');
  expect(paper.news).toContain('Sverige erövrade 1 provins från Polen');
  expect(paper.news).toContain('Uppror i Norge (2 provinser)');
  expect(paper.headline).toBe('Tyskland erövrade 3 provinser från Polen');
});

test('the biggest conquest makes the headline', () => {
  const g = game(4);
  const paper = makeNewspaper(g, [conquered(0, 3, 0), conquered(2, 1, 1), conquered(2, 1, 2)], []);
  expect(paper.headline).toBe('Tyskland erövrade 2 provinser från Norge');
});

test('treaties, breaches and eliminations use their templates', () => {
  const g = game(4);
  const paper = makeNewspaper(
    g,
    [
      { tick: 1, type: 'treaty', nation: 0, target: 1, kind: 'peace' },
      { tick: 2, type: 'treaty', nation: 1, target: 2, kind: 'passage' },
      { tick: 3, type: 'treaty', nation: 2, target: 3, kind: 'alliance' },
      { tick: 4, type: 'treatyBroken', nation: 0, target: 3, kind: 'alliance' },
    ],
    [],
  );
  expect(paper.news).toEqual([
    'Sverige och Norge sluter fred',
    'Norge och Tyskland sluter avtal om fri passage',
    'Tyskland och Polen bildar allians',
    'Sverige bryter avtalet med Polen',
  ]);
});

test('trade treaties and proposals never appear', () => {
  const g = game(4);
  g.proposals = [{ id: 1, from: 0, to: 1, kind: 'trade', expires: 99 } as never];
  const paper = makeNewspaper(
    g,
    [
      { tick: 1, type: 'treaty', nation: 1, target: 0, kind: 'trade' },
      { tick: 2, type: 'proposed', nation: 0, target: 1, kind: 'alliance' },
      { tick: 3, type: 'rejected', nation: 1, target: 0, kind: 'alliance' },
      { tick: 4, type: 'battle', nations: [0, 1], province: 1 },
      { tick: 5, type: 'built', nation: 0, province: 0, building: 'farm' as never },
    ],
    [],
  );
  expect(paper.news).toEqual([]);
  expect(paper.headline).toBe('Lugn dag i världen');
});

test('no stock numbers appear', () => {
  const g = game(5);
  g.nations[0].stock = { food: 4321, wood: 777, iron: 1234, coal: 55, oil: 9876, money: 24680 };
  const paper = makeNewspaper(g, [war(0, 1), conquered(2, 3)], [100, 100, 100, 100, 100].map(card));
  const text = JSON.stringify(paper);
  for (const n of g.nations) {
    const s = n.stock;
    for (const v of [...Object.values(s), s.food + s.wood + s.iron + s.coal + s.oil + s.money]) expect(text).not.toContain(String(v));
  }
  expect(Object.keys(paper).sort()).toEqual(['alliances', 'fallers', 'day', 'headline', 'leaders', 'news', 'richest', 'risers', 'topIncome', 'wars'].sort());
  for (const l of paper.richest) expect(typeof l).toBe('number');
});

test('wars list matches relations, a < b, dead nations excluded', () => {
  const g = game(4);
  setRelation(g, 0, 1, 'war');
  setRelation(g, 3, 2, 'war');
  setRelation(g, 1, 3, 'war');
  expect(makeNewspaper(g, [], []).wars).toEqual([[0, 1], [1, 3], [2, 3]]);
  g.nations[3].alive = false;
  expect(makeNewspaper(g, [], []).wars).toEqual([[0, 1]]);
});

test('leaders are the top five by total, ties by lowest id, share against 800', () => {
  const g = game(7, [100, 400, 400, 800, 50, 300, 200]);
  const paper = makeNewspaper(g, [], []);
  expect(paper.leaders.map((l) => l.nation)).toEqual([3, 1, 2, 5, 6]);
  expect(paper.leaders[0]).toEqual({ nation: 3, total: 800, share: 1000 });
  expect(paper.leaders[1]).toEqual({ nation: 1, total: 400, share: 500 });
  g.nations[3].alive = false;
  expect(makeNewspaper(g, [], []).leaders.map((l) => l.nation)).toEqual([1, 2, 5, 6, 0]);
});

test('alliance groups of 2-4 are ranked by share, non-players included', () => {
  const g = game(5, [500, 300, 600, 100, 400]);
  setRelation(g, 1, 2, 'alliance');
  setRelation(g, 3, 4, 'alliance');
  setRelation(g, 0, 4, 'alliance');
  const paper = makeNewspaper(g, [], []);
  expect(paper.alliances).toEqual([
    { members: [0, 4], total: 900, share: 600 },
    { members: [1, 2], total: 900, share: 600 },
    { members: [3, 4], total: 500, share: 333 },
  ]);
});

test('risers and fallers come from yesterday; empty yesterday gives empty lists', () => {
  const g = game(5, [100, 300, 150, 90, 100]);
  const yesterday = [100, 100, 200, 100, 150].map(card);
  const paper = makeNewspaper(g, [], yesterday);
  expect(paper.risers).toEqual([{ nation: 1, change: 200 }]);
  expect(paper.fallers).toEqual([
    { nation: 4, change: -50 },
    { nation: 2, change: -50 },
    { nation: 3, change: -10 },
  ].sort((a, b) => a.change - b.change || a.nation - b.nation));
  const none = makeNewspaper(g, [], []);
  expect(none.risers).toEqual([]);
  expect(none.fallers).toEqual([]);
});

test('richest ranks by total stock and topIncome by daily net, ids only', () => {
  const g = game(4);
  g.nations[2].stock.money = 9000;
  g.nations[1].stock.money = 5000;
  const paper = makeNewspaper(g, [], []);
  expect(paper.richest).toEqual([2, 1, 3, 0]);
  expect(paper.topIncome.length).toBe(4);
  expect(paper.day).toBe(0);
  g.provinces.forEach((p) => (p.owner = 3));
  expect(makeNewspaper(g, [], []).topIncome[0]).toBe(3);
  g.nations[2].alive = false;
  expect(makeNewspaper(g, [], []).richest).not.toContain(2);
});

test('an alliance of three is listed once, not with its sub-pairs', () => {
  const g = game(5, [300, 300, 300, 200, 200]);
  setRelation(g, 0, 1, 'alliance');
  setRelation(g, 0, 2, 'alliance');
  setRelation(g, 1, 2, 'alliance');
  setRelation(g, 3, 4, 'alliance');
  const paper = makeNewspaper(g, [], []);
  expect(paper.alliances).toEqual([
    { members: [0, 1, 2], total: 900, share: 600 },
    { members: [3, 4], total: 400, share: 266 },
  ]);
});

test('without stored scores they are computed', () => {
  const g = game(2);
  g.scores = [];
  const paper = makeNewspaper(g, [], []);
  expect(paper.leaders.length).toBe(2);
  expect(paper.leaders[0].total).toBeGreaterThan(0);
});
