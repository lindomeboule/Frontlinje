import { deserialize, serialize } from '../../src/app/save';
import { addPaper } from '../../src/app/soloPapers';
import { GameLoop } from '../../src/app/loop';
import { stepsDone } from '../../src/game/ui/FirstSteps';
import { distanceFrom } from '../../src/game/text';
import { ownersAt } from '../../src/match/finale';
import { applyOrder, SCORE_RULES, step, STEPS_PER_DAY, viewFor, type GameEvent } from '../../src/sim';
import { tiny } from './helpers';

test('the end tells of the war, and nothing of it is known before', () => {
  const g = tiny(), start = g.provinces.map((p) => p.owner);
  g.rules = SCORE_RULES;
  g.nations[0].mission = { kind: 'land', count: 3 };
  g.armies[0].hp.infantry = 400;
  g.armies[0].at = 2;
  g.armies[1].at = 2;
  while (g.provinces[2].owner === 1) step(g);
  expect(viewFor(g, 0).finale).toBeUndefined();
  expect(JSON.stringify(viewFor(g, 1))).not.toContain('changes');
  expect(deserialize(serialize(g)).changes).toEqual(g.changes);
  g.winner = 0;
  const f = viewFor(g, 1).finale!;
  expect(f).toMatchObject({ winner: 0, missions: [{ nation: 0, done: false }], fiercest: { province: 2, armies: 1 }, conqueror: { nation: 0, provinces: 1 } });
  expect(ownersAt(start, f.changes, 0)).toEqual(start);
  expect(ownersAt(start, f.changes, 99)).toEqual(g.provinces.map((p) => p.owner));
});

test('the paper against the computer has what happened that day, once', () => {
  const g = tiny();
  g.rules = { ...SCORE_RULES, lastDay: null };
  g.relations = ['peace'];
  g.nations[1].isHuman = true; // nobody but the player moves
  const days: GameEvent[][] = [];
  const l = new GameLoop(g, { onDay: (_s, events) => days.push([...events]) });
  l.speed = 600;
  l.submit({ type: 'declareWar', nation: 0, target: 1 });
  for (let i = 0; i < STEPS_PER_DAY; i++) l.advance(1000);
  expect(days).toHaveLength(1);
  expect(days[0].filter((e) => e.type === 'warDeclared')).toHaveLength(1);
  const papers = addPaper([], g, days[0], []);
  expect(papers[0].day).toBe(0);
  expect(papers[0].news.join()).toContain('declares war');
  expect(addPaper(papers, g, [], [])).toHaveLength(1); // the same day is not told twice
});

test('the first steps are ticked off by what has been done', () => {
  const g = tiny();
  expect(stepsDone(viewFor(g, 0))).toEqual([]);
  applyOrder(g, { type: 'build', nation: 0, province: 0, building: 'works' });
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  expect(stepsDone(viewFor(g, 0))).toEqual(['build', 'march']);
});

test('the nearest wars come first', () => {
  const d = distanceFrom(viewFor(tiny(), 0));
  expect([d(0), d(1), d(7)]).toEqual([0, 1, 2]);
});
