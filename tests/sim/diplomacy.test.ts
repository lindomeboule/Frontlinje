import { noUnits } from '../../src/sim';
import { applyOrder, createGame, step, viewFor } from '../../src/sim';
import { CONQUEST_RULES, DAYS_PROPOSAL_LASTS, SCORE_RULES, STEPS_PER_DAY, VICTORY_OWN_PERCENT } from '../../src/sim/balance';
import { areAtWar, relationOf, setRelation } from '../../src/sim/relations';
import type { GameState, Order, Relation } from '../../src/sim/types';
import { allAtWar, place, tiny } from './helpers';

/** tiny() with the two nations at the given relation (tiny starts at war). */
function at(relation: Relation): GameState {
  const g = tiny();
  setRelation(g, 0, 1, relation);
  return g;
}
const declare = (g: GameState, nation: number, target: number) => applyOrder(g, { type: 'declareWar', nation, target });
const propose = (g: GameState, nation: number, target: number, kind: string, trade?: unknown) =>
  applyOrder(g, { type: 'propose', nation, target, kind, ...(trade ? { trade } : {}) } as unknown as Order);
const respond = (g: GameState, nation: number, proposal: number, accept: boolean) =>
  applyOrder(g, { type: 'respond', nation, proposal, accept });
/** The state just before the order under test; cases that prepare something first call snap() after it. */
let before = '';
const snap = (g: GameState) => void (before = JSON.stringify(g));
const cancel = (g: GameState, nation: number, target: number) => applyOrder(g, { type: 'cancelTreaty', nation, target });
const days = (g: GameState, n: number) => {
  for (let i = 0; i < n * STEPS_PER_DAY; i++) step(g);
};

describe('relations', () => {
  test('a new game starts with every pair of nations at peace', () => {
    const g = createGame({ seed: 3, nations: 5 });
    expect(g.relations).toHaveLength(10);
    for (let a = 0; a < 5; a++)
      for (let b = 0; b < 5; b++) {
        expect(areAtWar(g, a, b)).toBe(false);
        expect(relationOf(g, a, b)).toBe(a === b ? null : 'peace');
      }
  });

  test('relations are the same seen from both sides', () => {
    const g = createGame({ seed: 3, nations: 5 });
    setRelation(g, 3, 1, 'alliance');
    expect(relationOf(g, 1, 3)).toBe('alliance');
    expect(relationOf(g, 3, 1)).toBe('alliance');
    expect(relationOf(g, 1, 4)).toBe('peace');
  });

  test.each(['peace', 'passage', 'alliance'] as Relation[])('armies of nations at %s share a province without fighting or conquering', (r) => {
    const g = at(r);
    place(g, 0, 2);
    days(g, 1);
    expect(g.events.filter((e) => e.type === 'battle' || e.type === 'conquered')).toEqual([]);
    expect(g.provinces[2].owner).toBe(1);
  });
});

describe('marching and borders', () => {
  test('an army may not march into the land of a nation it is only at peace with', () => {
    const g = at('peace');
    const r = applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
    expect(r).toEqual({ ok: false, reason: expect.stringContaining('access') });
    expect(g.armies[0].path).toEqual([]);
  });

  test('right of passage, alliance and war open the border', () => {
    for (const r of ['passage', 'alliance', 'war'] as Relation[]) {
      const g = at(r);
      expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 }).ok).toBe(true);
    }
  });

  test('a route through closed land is refused even when the goal is open', () => {
    const g = at('peace');
    g.provinces[3].owner = 0; // own land on the far side of province 2
    g.nations[1].capital = 2;
    g.armies[1].at = 2;
    expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 }).ok).toBe(false);
    setRelation(g, 0, 1, 'passage');
    expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 }).ok).toBe(true);
  });

  test('an army whose next province has closed stops at the border', () => {
    const g = at('war');
    g.armies.splice(1, 1); // nobody in the way
    applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 }); // path 1, 2, 3
    step(g); // on the road to province 1 (own land)
    setRelation(g, 0, 1, 'peace');
    days(g, 1);
    expect(g.armies[0].at).toBe(1);
    expect(g.armies[0].path).toEqual([]);
    expect(g.provinces[2].owner).toBe(1);
  });
});

describe('declaring war', () => {
  test('war begins at once and everyone hears of it', () => {
    const g = createGame({ seed: 3, nations: 3 });
    expect(declare(g, 0, 2)).toEqual({ ok: true });
    expect(areAtWar(g, 0, 2)).toBe(true);
    expect(areAtWar(g, 0, 1)).toBe(false);
    expect(viewFor(g, 1).events).toContainEqual(expect.objectContaining({ type: 'warDeclared', nation: 0, target: 2 }));
  });

  test.each([
    ['on itself', (g: GameState) => declare(g, 0, 0)],
    ['on a nation that does not exist', (g: GameState) => declare(g, 0, 9)],
    ['on a nation that is out', (g: GameState) => ((g.nations[1].alive = false), declare(g, 0, 1))],
    ['on a nation it is already at war with', (g: GameState) => (setRelation(g, 0, 1, 'war'), declare(g, 0, 1))],
    ['with a fractional target', (g: GameState) => declare(g, 0, 0.5)],
  ])('is refused %s', (_n, act) => {
    const g = at('peace');
    const r = act(g);
    const before = JSON.stringify(g);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(g)).toBe(before);
  });

  test('declaring war on an ally breaks the alliance and is remembered twice as badly', () => {
    const g = at('alliance');
    declare(g, 0, 1);
    expect(relationOf(g, 0, 1)).toBe('war');
    expect(g.opinion[1][0]).toBe(-70);
    expect(g.opinion[0][1]).toBe(0);
  });

  test('war ends the open proposals between the two', () => {
    const g = at('peace');
    propose(g, 1, 0, 'alliance');
    declare(g, 0, 1);
    expect(g.proposals).toEqual([]);
  });
});

describe('proposals', () => {
  test('peace: proposed during war, accepted by the other side; armies in the other land go home', () => {
    const g = at('war');
    place(g, 0, 2); // army of nation 0 deep in nation 1's land
    expect(propose(g, 0, 1, 'peace')).toEqual({ ok: true });
    const id = g.proposals[0].id;
    expect(viewFor(g, 1).proposals).toEqual([expect.objectContaining({ id, from: 0, to: 1, kind: 'peace' })]);
    expect(respond(g, 1, id, true)).toEqual({ ok: true });
    expect(relationOf(g, 0, 1)).toBe('peace');
    expect(g.proposals).toEqual([]);
    expect(g.armies[0].at).toBe(g.nations[0].capital);
    expect(viewFor(g, 0).events).toContainEqual(expect.objectContaining({ type: 'treaty', kind: 'peace' }));
  });

  test('passage and alliance are proposed in peace and take effect when accepted', () => {
    const g = at('peace');
    propose(g, 0, 1, 'passage');
    respond(g, 1, g.proposals[0].id, true);
    expect(relationOf(g, 0, 1)).toBe('passage');
    propose(g, 1, 0, 'alliance');
    respond(g, 0, g.proposals[0].id, true);
    expect(relationOf(g, 0, 1)).toBe('alliance');
  });

  test.each([
    ['peace while at peace', 'peace', (g: GameState) => propose(g, 0, 1, 'peace')],
    ['passage during war', 'war', (g: GameState) => propose(g, 0, 1, 'passage')],
    ['alliance during war', 'war', (g: GameState) => propose(g, 0, 1, 'alliance')],
    ['passage when already allied', 'alliance', (g: GameState) => propose(g, 0, 1, 'passage')],
    ['an alliance twice', 'alliance', (g: GameState) => propose(g, 0, 1, 'alliance')],
    ['to itself', 'peace', (g: GameState) => propose(g, 0, 0, 'alliance')],
    ['to a nation that does not exist', 'peace', (g: GameState) => propose(g, 0, 7, 'alliance')],
    ['to a nation that is out', 'peace', (g: GameState) => ((g.nations[1].alive = false), snap(g), propose(g, 0, 1, 'alliance'))],
    ['an unknown kind', 'peace', (g: GameState) => propose(g, 0, 1, 'marriage')],
    ['the same thing again while it is open', 'peace', (g: GameState) => (propose(g, 0, 1, 'alliance'), snap(g), propose(g, 0, 1, 'alliance'))],
    ['trade during war', 'war', (g: GameState) => propose(g, 0, 1, 'trade', { give: 'food', giveAmount: 5, get: 'iron', getAmount: 5 })],
    ['trade without terms', 'peace', (g: GameState) => propose(g, 0, 1, 'trade')],
    ['trade of nothing', 'peace', (g: GameState) => propose(g, 0, 1, 'trade', { give: 'food', giveAmount: 0, get: 'iron', getAmount: 5 })],
    ['trade of a fraction', 'peace', (g: GameState) => propose(g, 0, 1, 'trade', { give: 'food', giveAmount: 1.5, get: 'iron', getAmount: 5 })],
    ['trade of a thing for itself', 'peace', (g: GameState) => propose(g, 0, 1, 'trade', { give: 'food', giveAmount: 5, get: 'food', getAmount: 5 })],
    ['trade of an unknown good', 'peace', (g: GameState) => propose(g, 0, 1, 'trade', { give: 'gold', giveAmount: 5, get: 'food', getAmount: 5 })],
    ['trade of more than it has', 'peace', (g: GameState) => propose(g, 0, 1, 'trade', { give: 'food', giveAmount: 10001, get: 'iron', getAmount: 5 })],
  ])('refuses %s', (_n, relation, act) => {
    const g = at(relation as Relation);
    snap(g);
    const r = act(g);
    expect(r.ok).toBe(false);
    expect((r as { reason: string }).reason.length).toBeGreaterThan(3);
    expect(JSON.stringify(g)).toBe(before);
  });

  test.each([
    ['by the nation that proposed it', (g: GameState, id: number) => respond(g, 0, id, true)],
    ['to a proposal that does not exist', (g: GameState, id: number) => respond(g, 1, id + 5, true)],
    ['after it has been turned down', (g: GameState, id: number) => (respond(g, 1, id, false), snap(g), respond(g, 1, id, true))],
    ['after it has run out', (g: GameState, id: number) => ((g.tick = g.proposals[0].expires), snap(g), respond(g, 1, id, true))],
    ['when the relation no longer fits', (g: GameState, id: number) => (setRelation(g, 0, 1, 'war'), snap(g), respond(g, 1, id, true))],
  ])('refuses an answer %s', (_n, act) => {
    const g = at('peace');
    propose(g, 0, 1, 'alliance');
    const id = g.proposals[0].id;
    snap(g);
    const r = act(g, id);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(g)).toBe(before);
  });

  test('a turned-down proposal stays shut until it runs out, then may be made again', () => {
    const g = at('peace');
    propose(g, 0, 1, 'alliance');
    respond(g, 1, g.proposals[0].id, false);
    expect(relationOf(g, 0, 1)).toBe('peace');
    expect(viewFor(g, 1).proposals).toEqual([]); // nothing left to answer
    expect(viewFor(g, 0).proposals).toEqual([expect.objectContaining({ rejected: true })]);
    expect(g.opinion[0][1]).toBe(-2);
    expect(propose(g, 0, 1, 'alliance').ok).toBe(false);
    days(g, DAYS_PROPOSAL_LASTS);
    expect(g.proposals).toEqual([]);
    expect(propose(g, 0, 1, 'alliance').ok).toBe(true);
  });

  test('proposals of a nation that is knocked out disappear', () => {
    const g = at('peace');
    propose(g, 0, 1, 'alliance');
    g.nations[0].alive = false;
    step(g);
    expect(g.proposals).toEqual([]);
  });
});

describe('trade', () => {
  test('an accepted trade moves the goods both ways', () => {
    const g = at('peace');
    propose(g, 0, 1, 'trade', { give: 'money', giveAmount: 100, get: 'iron', getAmount: 40 });
    expect(respond(g, 1, g.proposals[0].id, true)).toEqual({ ok: true });
    expect(g.nations[0].stock).toMatchObject({ money: 9900, iron: 10040 });
    expect(g.nations[1].stock).toMatchObject({ money: 10100, iron: 9960 });
    expect(g.opinion[0][1]).toBe(5);
    expect(g.opinion[1][0]).toBe(5);
    expect(relationOf(g, 0, 1)).toBe('peace');
  });

  test('a trade neither side can still pay for is refused and changes nothing', () => {
    for (const poor of [0, 1]) {
      const g = at('peace');
      propose(g, 0, 1, 'trade', { give: 'money', giveAmount: 100, get: 'iron', getAmount: 40 });
      if (poor === 0) g.nations[0].stock.money = 99;
      else g.nations[1].stock.iron = 39;
      const before = JSON.stringify(g);
      expect(respond(g, 1, g.proposals[0].id, true).ok).toBe(false);
      expect(JSON.stringify(g)).toBe(before);
    }
  });
});

describe('ending a treaty', () => {
  test('an alliance or passage can be ended; armies in the other land go home', () => {
    for (const r of ['alliance', 'passage'] as Relation[]) {
      const g = at(r);
      place(g, 0, 2);
      expect(cancel(g, 0, 1)).toEqual({ ok: true });
      expect(relationOf(g, 0, 1)).toBe('peace');
      expect(g.armies[0].at).toBe(0);
      expect(g.opinion[1][0]).toBe(-30);
      expect(viewFor(g, 1).events).toContainEqual(expect.objectContaining({ type: 'treatyBroken', nation: 0, target: 1 }));
    }
  });

  test.each(['peace', 'war'] as Relation[])('there is nothing to end at %s', (r) => {
    const g = at(r);
    const before = JSON.stringify(g);
    expect(cancel(g, 0, 1).ok).toBe(false);
    expect(JSON.stringify(g)).toBe(before);
  });
});

describe('allies', () => {
  test('allies see what the other sees', () => {
    const g = createGame({ seed: 5, nations: 6 });
    const far = g.armies.find((a) => a.owner === 3)!;
    expect(viewFor(g, 0).armies.some((a) => a.id === far.id)).toBe(false);
    setRelation(g, 0, 3, 'alliance');
    expect(viewFor(g, 0).armies.some((a) => a.id === far.id)).toBe(true);
    expect(viewFor(g, 0).provinces[far.at].visible).toBe(true);
  });

  test('a nation wins when it and its allies hold the victory share together', () => {
    const g = at('war');
    // a third nation, allied with nation 0
    g.nations.push({ ...g.nations[1], id: 2, name: 'Två', capital: 1, stock: { ...g.nations[1].stock } });
    g.relations = ['war', 'alliance', 'war'];
    g.peaceMade = [-1, -1, -1];
    g.opinion = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    g.provinces[1].owner = 2; // 0 owns 0, 2 owns 1, 1 owns 2 and 3: together 2 of 4
    g.armies.splice(1, 1);
    place(g, 0, 2);
    days(g, 1);
    expect(g.provinces[2].owner).toBe(0);
    expect(g.winner).toBe(0);
    expect(g.events).toContainEqual(expect.objectContaining({ type: 'victory', nation: 0, allies: [2] }));
  });
});

test('alliances alone do not make a winner: the nation itself must hold its own share', () => {
  const g = createGame({ seed: 3, nations: 6 });
  const total = g.provinces.length;
  // nation 0 is small, its four allies hold most of the map
  for (const n of [1, 2, 3, 4]) setRelation(g, 0, n, 'alliance');
  const own = g.provinces.filter((p) => p.owner === 0).length;
  expect(own * 100).toBeLessThan(total * VICTORY_OWN_PERCENT);
  setRelation(g, 0, 5, 'war');
  const victim = g.provinces.find((p) => p.owner === 5 && p.id !== g.nations[5].capital)!;
  g.armies.find((x) => x.owner === 0)!.at = victim.id; // takes one province: conquest checks for a winner
  step(g);
  expect(victim.owner).toBe(0);
  expect(g.winner).toBeNull();
});

describe('memory of how a nation was treated', () => {
  test('war, conquest and broken treaties lower the opinion of the one who suffered', () => {
    const g = at('peace');
    declare(g, 0, 1);
    expect(g.opinion[1][0]).toBe(-40);
    g.armies.splice(1, 1);
    place(g, 0, 2);
    step(g);
    expect(g.opinion[1][0]).toBe(-50);
  });

  test('opinions drift one step a day towards zero', () => {
    const g = at('peace');
    g.opinion[0][1] = -5;
    g.opinion[1][0] = 3;
    days(g, 2);
    expect(g.opinion[0][1]).toBe(-3);
    expect(g.opinion[1][0]).toBe(1);
  });

  test('a shared enemy makes two nations like each other', () => {
    const g = createGame({ seed: 3, nations: 3 });
    declare(g, 0, 2);
    declare(g, 1, 2);
    days(g, 1);
    expect(g.opinion[0][1]).toBe(1); // +2 for the common enemy, -1 drift
    expect(g.opinion[1][0]).toBe(1);
  });

  test('opinions stay within -100..100', () => {
    const g = at('alliance');
    g.opinion[1][0] = -90;
    declare(g, 0, 1);
    expect(g.opinion[1][0]).toBe(-100);
  });

  test('a nation sees how others feel about it, not what they think of each other', () => {
    const g = createGame({ seed: 3, nations: 3 });
    g.opinion[1][0] = -40;
    g.opinion[2][1] = 60;
    const v = viewFor(g, 0);
    expect(v.nations[1].opinionOfMe).toBe(-40);
    expect(v.nations[2].opinionOfMe).toBe(0);
    expect(Object.keys(v)).not.toContain('opinion');
    expect(Object.keys(v.nations[2]).filter((k) => k.toLowerCase().includes('opinion'))).toEqual(['opinionOfMe', 'myOpinion']);
    expect(v.nations[1].myOpinion).toBe(g.opinion[0][1]);
  });
});

/** tiny() with a third nation whose capital is P3 and whose army stands at `at`; every pair at peace. */
function withThird(at: number): GameState {
  const g = tiny();
  g.nations.push({ ...g.nations[1], id: 2, name: 'Tredje', capital: 3, stock: { ...g.nations[1].stock } });
  g.provinces[3].owner = 2;
  g.nations[1].capital = 2;
  g.armies.push({ id: 2, owner: 2, hp: { ...noUnits(), infantry: 50, cavalry: 0, artillery: 0, armored: 0 }, at, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  g.relations = new Array(3).fill('peace');
  g.peaceMade = [-1, -1, -1];
  g.opinion = [0, 1, 2].map(() => [0, 0, 0]);
  return g;
}

test('an army on the road stops before land that a nation it is at peace with took while it marched', () => {
  const g = withThird(3);
  setRelation(g, 1, 2, 'passage');
  expect(applyOrder(g, { type: 'move', nation: 2, army: 2, to: 2 }).ok).toBe(true);
  step(g);
  g.provinces[2].owner = 0; // taken by nation 0, at peace with nation 2
  days(g, 1);
  const army = g.armies.find((a) => a.owner === 2)!;
  expect(army.at).toBe(3);
  expect(army.path).toEqual([]);
});

test('when a province is conquered, armies of nations at peace with the new owner standing there go home', () => {
  const g = withThird(1);
  setRelation(g, 0, 1, 'war');
  setRelation(g, 0, 2, 'passage');
  place(g, 0, 0);
  place(g, 1, 1);
  days(g, 1);
  expect(g.provinces[1].owner).toBe(1);
  const army = g.armies.find((a) => a.owner === 2)!;
  expect(army.at).toBe(3);
  expect(army.inBattle).toBe(false);
});

test('an army in its own land heading for land that closes stops where it is instead of going home', () => {
  const g = at('passage');
  place(g, 0, 1);
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 }).ok).toBe(true);
  step(g);
  expect(cancel(g, 0, 1).ok).toBe(true);
  const army = g.armies.find((a) => a.owner === 0)!;
  expect(army.at).toBe(1);
  expect(army.path).toEqual([]);
  expect(army.progressM).toBe(0);
});

test('accepting a treaty drops the other open treaty proposals between the two, but not trades', () => {
  const g = at('peace');
  propose(g, 0, 1, 'alliance');
  propose(g, 0, 1, 'passage');
  propose(g, 0, 1, 'trade', { give: 'food', giveAmount: 5, get: 'iron', getAmount: 5 });
  expect(respond(g, 1, g.proposals[0].id, true).ok).toBe(true);
  expect(g.proposals.map((p) => p.kind)).toEqual(['trade']);
});

test('cancelling a treaty drops the open treaty proposals between the two', () => {
  const g = at('passage');
  propose(g, 1, 0, 'alliance');
  expect(cancel(g, 1, 0).ok).toBe(true);
  expect(g.proposals).toEqual([]);
});

test('an army stopped at a closed border while itself standing in closed land goes home', () => {
  const g = at('passage');
  place(g, 0, 2);
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 }).ok).toBe(true);
  step(g);
  setRelation(g, 0, 1, 'peace'); // closed without anyone sending the army home (as when a province changes hands)
  step(g);
  const army = g.armies.find((a) => a.owner === 0)!;
  expect(army.at).toBe(g.nations[0].capital);
  expect(army.path).toEqual([]);
});

describe('the ally cap', () => {
  /** Five nations at peace; nation 0 is allied with the first `allies` of 1, 2, 3. */
  function five(rules: GameState['rules'], allies: number): GameState {
    const g = tiny();
    for (const id of [2, 3, 4]) g.nations.push({ ...g.nations[1], id, name: `N${id}`, stock: { ...g.nations[1].stock } });
    allAtWar(g);
    for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) setRelation(g, a, b, 'peace');
    for (let i = 1; i <= allies; i++) setRelation(g, 0, i, 'alliance');
    g.rules = rules;
    return g;
  }

  test('a nation with three allies cannot propose a fourth', () => {
    const g = five(SCORE_RULES, 3);
    snap(g);
    expect(propose(g, 0, 4, 'alliance')).toEqual({ ok: false, reason: 'You may have at most 3 allies.' });
    expect(JSON.stringify(g)).toBe(before);
  });

  test('accepting a fourth alliance is refused', () => {
    const g = five(SCORE_RULES, 2);
    expect(propose(g, 4, 0, 'alliance').ok).toBe(true); // 4 has room, 0 has two allies
    setRelation(g, 0, 3, 'alliance'); // 0 now has three
    snap(g);
    expect(respond(g, 0, g.proposals[0].id, true)).toEqual({ ok: false, reason: 'One of you already has 3 allies.' });
    expect(JSON.stringify(g)).toBe(before);
  });

  test('no cap in conquest games', () => {
    const g = five(CONQUEST_RULES, 3);
    expect(propose(g, 0, 4, 'alliance').ok).toBe(true);
    expect(respond(g, 4, g.proposals[0].id, true).ok).toBe(true);
    expect(relationOf(g, 0, 4)).toBe('alliance');
  });
});
