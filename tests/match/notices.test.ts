import { SCORE_RULES } from '../../src/sim/balance';
import { setRelation } from '../../src/sim/relations';
import type { GameEvent, GameState, ScoreCard } from '../../src/sim/types';
import { endedNotice, noticesFor, nearWinKey, Throttle } from '../../src/match/notices';
import { tiny } from '../sim/helpers';

const NAMES = ['Kingdom of North Sweden', 'Republic of East Norway', 'Duchy of West Germany', 'Poland'];
const card = (total: number): ScoreCard => ({ land: 0, building: 0, army: 0, morale: 0, rule: 0, economy: 0, total });

/** four nations, province i owned by nation i, all at peace except where a test says otherwise; nations 0 and 1 are players */
function game(totals = [100, 100, 100, 100]): GameState {
  const g = tiny();
  g.rules = SCORE_RULES;
  g.nations = NAMES.map((name, id) => ({ ...g.nations[id % 2], id, name, isHuman: id < 2, alive: true }));
  g.provinces.forEach((p, i) => {
    p.owner = i;
    p.name = `Prov${i}`;
  });
  g.relations = new Array(6).fill('peace');
  g.peaceMade = new Array(6).fill(-1);
  g.opinion = g.nations.map(() => [0, 0, 0, 0]);
  g.scores = totals.map(card);
  return g;
}

const war = (nation: number, target: number): GameEvent => ({ tick: 5, type: 'warDeclared', nation, target });
const battle = (province: number, nations: number[]): GameEvent => ({ tick: 5, type: 'battle', nations, province });
const arrived = (nation: number, province: number): GameEvent => ({ tick: 5, type: 'arrived', nation, army: 1, province });
const conquered = (nation: number, from: number, province: number): GameEvent => ({ tick: 5, type: 'conquered', nation, from, province });
const proposed = (nation: number, target: number): GameEvent => ({ tick: 5, type: 'proposed', nation, target, kind: 'alliance' });
const broken = (nation: number, target: number): GameEvent => ({ tick: 5, type: 'treatyBroken', nation, target, kind: 'alliance' });

describe('noticesFor', () => {
  test('war declared on you', () => {
    expect(noticesFor(game(), [war(1, 0)], 0)).toEqual([{ kind: 'war', text: 'War! The Republic of East Norway declares war on you' }]);
  });

  test('war between others gives nothing', () => {
    expect(noticesFor(game(), [war(1, 2), battle(3, [2, 3]), conquered(1, 2, 2), proposed(1, 2), broken(1, 2)], 0)).toEqual([]);
  });

  test('a battle in your province names the enemy, not an ally', () => {
    const g = game();
    setRelation(g, 0, 1, 'war');
    setRelation(g, 0, 2, 'alliance');
    expect(noticesFor(g, [battle(0, [0, 1])], 0)).toEqual([{ kind: 'attacked', text: 'The Republic of East Norway attacks Prov0' }]);
    expect(noticesFor(g, [battle(0, [2, 1])], 0)).toEqual([{ kind: 'attacked', text: 'The Republic of East Norway attacks Prov0' }]);
  });

  test('a battle in your province between non-enemies is neutral', () => {
    const g = game();
    setRelation(g, 0, 2, 'alliance');
    expect(noticesFor(g, [battle(0, [2, 3])], 0)).toEqual([{ kind: 'attacked', text: 'Fighting in Prov0' }]);
    expect(noticesFor(g, [battle(0, [0, 1])], 0)).toEqual([{ kind: 'attacked', text: 'Fighting in Prov0' }]);
  });

  test('an enemy army arriving in your province, but not a friendly one', () => {
    const g = game();
    setRelation(g, 0, 1, 'war');
    expect(noticesFor(g, [arrived(1, 0)], 0)).toEqual([{ kind: 'attacked', text: 'The Republic of East Norway attacks Prov0' }]);
    expect(noticesFor(g, [arrived(2, 0)], 0)).toEqual([]);
    expect(noticesFor(g, [arrived(1, 3)], 0)).toEqual([]);
  });

  test('a province conquered from you', () => {
    expect(noticesFor(game(), [conquered(1, 0, 0)], 0)).toEqual([{ kind: 'lost', text: 'You lost Prov0 to the Republic of East Norway' }]);
  });

  test('a proposal to you', () => {
    expect(noticesFor(game(), [proposed(2, 0)], 0)).toEqual([{ kind: 'proposal', text: 'New proposal from the Duchy of West Germany' }]);
  });

  test('a treaty broken against you', () => {
    expect(noticesFor(game(), [broken(2, 0)], 0)).toEqual([{ kind: 'broken', text: 'The Duchy of West Germany broke its treaty with you' }]);
  });

  test('a battle in an ally province where you are not involved', () => {
    const g = game();
    setRelation(g, 0, 2, 'alliance');
    expect(noticesFor(g, [battle(2, [1, 2])], 0)).toEqual([{ kind: 'allyAttacked', text: 'Your ally the Duchy of West Germany is attacked in Prov2' }]);
    expect(noticesFor(g, [battle(2, [0, 2])], 0)).toEqual([]);
    expect(noticesFor(g, [battle(3, [1, 3])], 0)).toEqual([]);
  });

  test('victory ends the match', () => {
    const victory: GameEvent = { tick: 9, type: 'victory', nation: 1, allies: [2] };
    expect(noticesFor(game(), [victory], 0)).toEqual([{ kind: 'over', text: 'The match is over – the Republic of East Norway and the Duchy of West Germany win' }]);
    const solo: GameEvent = { tick: 9, type: 'victory', nation: 1, allies: [] };
    expect(noticesFor(game(), [solo], 0)[0].text).toBe('The match is over – the Republic of East Norway wins');
  });

  test('several of one kind in a batch merge into one', () => {
    const g = game();
    g.provinces[1].owner = 0;
    setRelation(g, 0, 2, 'war');
    setRelation(g, 0, 3, 'war');
    expect(noticesFor(g, [battle(0, [0, 2]), battle(1, [0, 2]), battle(0, [0, 3])], 0)).toEqual([{ kind: 'attacked', text: '2 provinces under attack' }]);
    expect(noticesFor(g, [conquered(2, 0, 0), conquered(2, 0, 1)], 0)).toEqual([{ kind: 'lost', text: '2 provinces lost' }]);
    expect(noticesFor(g, [proposed(1, 0), proposed(2, 0), proposed(3, 0)], 0)).toEqual([{ kind: 'proposal', text: '3 new proposals' }]);
    expect(noticesFor(g, [war(1, 0), war(2, 0)], 0)).toEqual([{ kind: 'war', text: 'The Republic of East Norway and the Duchy of West Germany have declared war on you' }]);
    expect(noticesFor(g, [war(1, 0), war(2, 0), war(3, 0)], 0)).toEqual([{ kind: 'war', text: '3 countries have declared war on you' }]);
  });

  test('singular and plural counts', () => {
    const g = game();
    g.provinces[1].owner = 0;
    setRelation(g, 0, 2, 'war');
    expect(noticesFor(g, [conquered(2, 0, 0)], 0)).toEqual([{ kind: 'lost', text: 'You lost Prov0 to the Duchy of West Germany' }]);
    expect(noticesFor(g, [conquered(2, 0, 0), conquered(2, 0, 1)], 0)[0].text).toBe('2 provinces lost');
    expect(noticesFor(g, [proposed(1, 0)], 0)[0].text).toBe('New proposal from the Republic of East Norway');
    expect(noticesFor(g, [proposed(1, 0), proposed(2, 0)], 0)[0].text).toBe('2 new proposals');
    expect(noticesFor(g, [broken(1, 0), broken(2, 0)], 0)[0].text).toBe('2 countries broke their treaty with you');
  });

  test('different kinds come in a stable order', () => {
    const kinds = noticesFor(game(), [proposed(2, 0), conquered(1, 0, 0), war(1, 0)], 0).map((n) => n.kind);
    expect(kinds).toEqual(['war', 'lost', 'proposal']);
  });

  test('near win: your own group, and a rival group, once per key', () => {
    const g = game([700, 750, 100, 100]); // 750 / 800 = 937 per mille
    expect(noticesFor(g, [], 0)).toEqual([{ kind: 'nearWin', text: 'The Republic of East Norway is close to victory' }]);
    expect(noticesFor(g, [], 1)).toEqual([{ kind: 'nearWin', text: 'You are close to victory!' }]);
    expect(nearWinKey([1])).toBe('1');
    expect(noticesFor(g, [], 0, new Set([nearWinKey([1])]))).toEqual([]);
    expect(noticesFor(g, [], 1, new Set([nearWinKey([1])]))).toEqual([]);
  });

  test('near win: below 90 % gives nothing, an allied group is named together', () => {
    expect(noticesFor(game([700, 719, 100, 100]), [], 0)).toEqual([]);
    const g = game([100, 100, 700, 700]); // allied 2 + 3: 1400 / 1500 = 933
    setRelation(g, 2, 3, 'alliance');
    g.nations[2].isHuman = true;
    expect(noticesFor(g, [], 0)).toEqual([{ kind: 'nearWin', text: 'The Duchy of West Germany and Poland are close to victory' }]);
    expect(nearWinKey([2, 3])).toBe('2-3');
  });

  test('near win: two groups in one batch join with a space, alreadyNear skips one', () => {
    const g = game([750, 750, 100, 100]);
    expect(noticesFor(g, [], 2)).toEqual([{ kind: 'nearWin', text: 'The Kingdom of North Sweden is close to victory The Republic of East Norway is close to victory' }]);
    expect(noticesFor(g, [], 0)).toEqual([{ kind: 'nearWin', text: 'You are close to victory! The Republic of East Norway is close to victory' }]);
    expect(noticesFor(g, [], 2, new Set(['0']))).toEqual([{ kind: 'nearWin', text: 'The Republic of East Norway is close to victory' }]);
  });

  test('takenOver is never produced', () => {
    const all = noticesFor(game([890, 890, 890, 890]), [war(1, 0), battle(0, [1]), conquered(1, 0, 0)], 0);
    expect(all.some((n) => n.kind === 'takenOver')).toBe(false);
  });
});

describe('Throttle', () => {
  const MIN = 60 * 1000;

  test('second same-kind notice within 30 minutes is refused, another kind or player is allowed', () => {
    const t = new Throttle();
    expect(t.allow(1, 'war', 0)).toBe(true);
    expect(t.allow(1, 'war', 29 * MIN)).toBe(false);
    expect(t.allow(1, 'lost', 29 * MIN)).toBe(true);
    expect(t.allow(2, 'war', 29 * MIN)).toBe(true);
  });

  test('allowed again after 30 minutes, measured from the last allowed one', () => {
    const t = new Throttle();
    expect(t.allow(1, 'war', 0)).toBe(true);
    expect(t.allow(1, 'war', 30 * MIN)).toBe(true);
    expect(t.allow(1, 'war', 59 * MIN)).toBe(false);
    expect(t.allow(1, 'war', 60 * MIN)).toBe(true);
  });
});

describe('endedNotice', () => {
  test('a match that ends without a victory event still says so, with the winner if any', () => {
    const g = game();
    expect(endedNotice(g, [])).toEqual({ kind: 'over', text: 'The match is over.' });
    g.winner = 2;
    expect(endedNotice(g, [])).toEqual({ kind: 'over', text: 'The match is over. The Duchy of West Germany wins.' });
    g.events.push({ tick: 1, type: 'victory', nation: 2, allies: [3] });
    expect(endedNotice(g, [])).toEqual({ kind: 'over', text: 'The match is over. The Duchy of West Germany and Poland win.' });
  });

  test('nothing extra when the batch has its own victory event', () => {
    const g = game();
    g.winner = 2;
    expect(endedNotice(g, [{ tick: 1, type: 'victory', nation: 2, allies: [] }])).toBeNull();
  });
});
