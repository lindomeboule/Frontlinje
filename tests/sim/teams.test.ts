import { deserialize, serialize } from '../../src/app/save';
import { actionsFor } from '../../src/game/diplomacy';
import { rankTeams } from '../../src/game/scoreText';
import { makeNewspaper } from '../../src/match/newspaper';
import { applyOrder, SCORE_RULES, viewFor, type GameState, type Order } from '../../src/sim';
import { MSG } from '../../src/sim/messages';
import { relationOf, setRelation } from '../../src/sim/relations';
import { candidateGroups, scoreDay } from '../../src/sim/score';
import { joinTeam, leaveTeam, teamLine, teamRoom } from '../../src/sim/teams';
import { tiny } from './helpers';

/** players 0 and 1 in team 1, 2 and 3 in team 2, and 4 led by the computer */
function game(): GameState {
  const g = tiny();
  g.rules = { ...SCORE_RULES, teams: 2 };
  g.nations = Array.from({ length: 5 }, (_, id) => ({ ...g.nations[id % 2], id, name: `N${id}`, capital: Math.min(id, 3), isHuman: id < 4, alive: true }));
  g.provinces.forEach((p, i) => (p.owner = i));
  g.armies = [];
  g.relations = new Array(10).fill('peace');
  g.peaceMade = new Array(10).fill(-1);
  g.opinion = g.nations.map(() => new Array<number>(5).fill(0));
  setRelation(g, 0, 1, 'war');
  setRelation(g, 0, 4, 'alliance');
  for (const [n, t] of [[0, 1], [1, 1], [2, 2], [3, 2]] as const) joinTeam(g, n, t);
  return g;
}
const why = (g: GameState, o: Order) => { const r = applyOrder(g, o); return r.ok ? null : r.reason; };

test('a team is allied from the start, whatever was before, and to nobody else', () => {
  const g = game();
  expect([relationOf(g, 0, 1), relationOf(g, 2, 3), relationOf(g, 0, 2), relationOf(g, 0, 4)]).toEqual(['alliance', 'alliance', 'peace', 'peace']);
  expect([teamRoom(g, 1), teamRoom(g, 2)]).toEqual([0, 0]);
  expect(viewFor(g, 0).provinces[1].visible).toBe(true);
});

test('nobody gets out of a team or into another alliance, but the other team can be fought', () => {
  const g = game();
  expect(why(g, { type: 'declareWar', nation: 0, target: 1 })).toBe(MSG.teammate);
  expect(why(g, { type: 'cancelTreaty', nation: 0, target: 1 })).toBe(MSG.teammate);
  for (const target of [2, 4]) expect(why(g, { type: 'propose', nation: 0, target, kind: 'alliance' })).toBe(MSG.teamsAreSet);
  expect(why(g, { type: 'propose', nation: 4, target: 0, kind: 'alliance' })).toBe(MSG.teamsAreSet);
  const actions = (n: number) => actionsFor(viewFor(g, 0), n).map((a) => a.action);
  expect(actions(1)).toEqual(['trade']);
  expect(actions(2)).toEqual(['pact', 'passage', 'trade', 'declareWar']);
  expect(why(g, { type: 'declareWar', nation: 0, target: 2 })).toBeNull();
});

test('only the teams can win, and their line follows how many they are', () => {
  const g = game();
  expect([teamLine(2), teamLine(3)]).toEqual([1250, 1875]);
  const scores = [700, 540, 300, 300, 2000].map((total) => ({ land: 0, building: 0, army: 0, morale: 0, economy: 0, total }));
  expect(candidateGroups(g, scores).map((x) => [x.members, x.total, x.threshold])).toEqual([[[0, 1], 1240, 1250], [[2, 3], 600, 1250]]);
  expect(rankTeams(viewFor(g, 0).nations, scores)[0]).toEqual({ team: 1, members: [0, 1], total: 1240 });
  g.scores = scores;
  const paper = makeNewspaper(g, [], []);
  expect(paper.teams).toBe(2);
  expect(paper.alliances.map((a) => a.members)).toEqual([[0, 1], [2, 3]]);
});

test('on the last day the best team wins, those who fell for it too', () => {
  const g = game();
  g.rules.lastDay = 1;
  g.tick = 144;
  g.provinces.forEach((p) => (p.owner = 0));
  g.nations[1].alive = false;
  scoreDay(g);
  expect(g.winner).toBe(0);
  expect(g.events.at(-1)).toMatchObject({ type: 'victory', nation: 0, allies: [1] });
});

test('a country without its player is out of the team, and the place is free', () => {
  const g = game();
  leaveTeam(g, 1);
  expect(relationOf(g, 0, 1)).toBe('peace');
  expect(teamRoom(g, 1)).toBe(1);
});

test('teams are saved, and a team in a game without teams is refused', () => {
  const g = game();
  expect(deserialize(serialize(g))).toEqual(g);
  delete g.rules.teams;
  expect(() => deserialize(serialize(g))).toThrow();
});
