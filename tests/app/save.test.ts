import { clearSave, deserialize, deserializeStored, loadFromBrowser, SAVE_KEY, saveToBrowser, serialize } from '../../src/app/save';
import { createGame } from '../../src/sim';
import { SCORE_RULES, SOLO_RULES } from '../../src/sim/balance';
import { createWorldGame, refreshFromWorld } from '../../src/sim/worldSetup';
import { WORLD } from '../../src/world/world';
import { runWithAi } from '../sim/helpers';

function fakeStorage(initial: Record<string, string> = {}) {
  const store = { ...initial };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  });
  return store;
}
afterEach(() => vi.unstubAllGlobals());

test('round trip keeps the state and the game continues identically', () => {
  const a = createGame({ seed: 4, nations: 6, humanNation: null });
  runWithAi(a, 500);
  const b = deserialize(serialize(a));
  expect(b).toEqual(a);
  runWithAi(a, 500);
  runWithAi(b, 500);
  expect(serialize(b)).toBe(serialize(a));
});

test.each(['', 'not json', '{}', '{"version":3}', '{"version":1,"provinces":"x"}', 'null', '[]', '{"version":1,"provinces":[],"nations":[],"armies":[],"tick":1.5}'])(
  'rejects %j',
  (s) => {
    expect(() => deserialize(s)).toThrow();
  },
);

test('save and load through the browser store', () => {
  const store = fakeStorage();
  const g = createGame({ seed: 4, nations: 6, rules: SOLO_RULES });
  saveToBrowser(g);
  expect(typeof store[SAVE_KEY]).toBe('string');
  expect(loadFromBrowser()).toEqual(g);
  clearSave();
  expect(loadFromBrowser()).toBeNull();
});

test('broken save in the browser is discarded, not thrown', () => {
  const store = fakeStorage({ [SAVE_KEY]: '{oops' });
  expect(loadFromBrowser()).toBeNull();
  expect(store[SAVE_KEY]).toBeUndefined();
});

test('a browser that refuses storage does not crash saving or loading', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('quota'); },
    removeItem: () => { throw new Error('denied'); },
  });
  expect(() => saveToBrowser(createGame({ seed: 4, nations: 6 }))).not.toThrow();
  expect(loadFromBrowser()).toBeNull();
  expect(() => clearSave()).not.toThrow();
});

describe('saves that parse but are damaged inside', () => {
  const broken: [string, (s: any) => void][] = [
    ['empty province object', (s) => (s.provinces[0] = {})],
    ['null army', (s) => (s.armies[0] = null)],
    ['army without hp', (s) => delete s.armies[0].hp],
    ['army with negative hp', (s) => (s.armies[0].hp.infantry = -5)],
    ['army in a province that does not exist', (s) => (s.armies[0].at = 999)],
    ['army path to a province that does not exist', (s) => (s.armies[0].path = [999])],
    ['army owned by a nation that does not exist', (s) => (s.armies[0].owner = 99)],
    ['two armies with the same id', (s) => (s.armies[1].id = s.armies[0].id)],
    ['army id not below nextArmyId', (s) => (s.nextArmyId = 0)],
    ['missing winner', (s) => delete s.winner],
    ['winner that does not exist', (s) => (s.winner = 42)],
    ['province owned by nobody known', (s) => (s.provinces[3].owner = 77)],
    ['province id out of order', (s) => (s.provinces[2].id = 5)],
    ['province without a shape', (s) => (s.provinces[1].polygon = [])],
    ['neighbour that does not exist', (s) => (s.provinces[0].neighbors[0].to = 4000)],
    ['a track marked false', (s) => (s.provinces[0].neighbors[0].track = false)],
    ['a track marked with a number', (s) => (s.provinces[0].neighbors[0].track = 1)],
    ['unknown terrain', (s) => (s.provinces[0].terrain = 'lava')],
    ['capital that does not exist', (s) => (s.nations[1].capital = -1)],
    ['nation without a name', (s) => delete s.nations[0].name],
    ['event that is not an object', (s) => s.events.push(7)],
    ['battle event without nations', (s) => s.events.push({ tick: 1, type: 'battle', province: 0 })],
    ['map without a size', (s) => (s.width = 'wide')],
    ['a save from the first version', (s) => (s.version = 1)],
    ['a save from the second version', (s) => (s.version = 2)],
    ['a save from the third version', (s) => (s.version = 3)],
    ['nation without statecraft', (s) => delete s.nations[0].statecraft],
    ['a tax above the highest', (s) => (s.nations[0].statecraft.tax = 61)],
    ['a tax over the limit', (s) => (s.nations[0].statecraft.tax = 90)],
    ['relations missing', (s) => delete s.relations],
    ['one relation too few', (s) => s.relations.pop()],
    ['an unknown relation', (s) => (s.relations[0] = 'feud')],
    ['peace days missing', (s) => delete s.peaceMade],
    ['one peace day too few', (s) => s.peaceMade.pop()],
    ['a peace made in the future', (s) => (s.peaceMade[0] = s.tick + 1)],
    ['a fractional peace day', (s) => (s.peaceMade[0] = 0.5)],
    ['opinions missing a row', (s) => s.opinion.pop()],
    ['an opinion above 100', (s) => (s.opinion[0][1] = 101)],
    ['a fractional opinion', (s) => (s.opinion[0][1] = 0.5)],
    ['a proposal to a nation that does not exist', (s) => s.proposals.push({ id: 0, from: 0, to: 9, kind: 'peace', trade: null, expires: 5, rejected: false })],
    ['a proposal to itself', (s) => s.proposals.push({ id: 0, from: 1, to: 1, kind: 'peace', trade: null, expires: 5, rejected: false })],
    ['a proposal of an unknown kind', (s) => s.proposals.push({ id: 0, from: 0, to: 1, kind: 'feast', trade: null, expires: 5, rejected: false })],
    ['a trade without terms', (s) => s.proposals.push({ id: 0, from: 0, to: 1, kind: 'trade', trade: null, expires: 5, rejected: false })],
    ['a trade of an unknown good', (s) => s.proposals.push({ id: 0, from: 0, to: 1, kind: 'trade', trade: { give: 'gold', giveAmount: 1, get: 'food', getAmount: 1 }, expires: 5, rejected: false })],
    ['a proposal id not below nextProposalId', (s) => s.proposals.push({ id: 0, from: 0, to: 1, kind: 'peace', trade: null, expires: 5, rejected: false })],
    ['a victory event without allies', (s) => s.events.push({ tick: 1, type: 'victory', nation: 0 })],
    ['a war event against nobody known', (s) => s.events.push({ tick: 1, type: 'warDeclared', nation: 0, target: 50 })],
    ['a proposal event without a kind', (s) => s.events.push({ tick: 1, type: 'proposed', nation: 0, target: 1 })],
    ['a treaty event without a kind', (s) => s.events.push({ tick: 1, type: 'treaty', nation: 0, target: 1 })],
    ['a broken treaty that was a trade', (s) => s.events.push({ tick: 1, type: 'treatyBroken', nation: 0, target: 1, kind: 'trade' })],
    ['morale above 100', (s) => (s.provinces[0].morale = 1e9)],
    ['fractional morale', (s) => (s.provinces[0].morale = 50.5)],
    ['nation without a stock', (s) => delete s.nations[0].stock],
    ['negative stock', (s) => (s.nations[0].stock.food = -1)],
    ['fractional stock', (s) => (s.nations[0].stock.money = 1.5)],
    ['province without a resource', (s) => delete s.provinces[0].resource],
    ['unknown resource', (s) => (s.provinces[0].resource = 'gold')],
    ['unknown building', (s) => (s.provinces[0].buildings = ['castle'])],
    ['the same building twice', (s) => (s.provinces[0].buildings = ['barracks', 'barracks'])],
    ['buildings that are not a list', (s) => (s.provinces[0].buildings = 'barracks')],
    ['construction of nothing known', (s) => (s.provinces[0].construction = { building: 'x', done: 5 })],
    ['construction without an end', (s) => (s.provinces[0].construction = { building: 'factory' })],
    ['recruiting an unknown unit', (s) => (s.provinces[0].recruiting = { unit: 'dragon', done: 5 })],
    ['missing recruiting field', (s) => delete s.provinces[0].recruiting],
    ['army missing a unit type', (s) => delete s.armies[0].hp.armored],
    ['army with no units at all', (s) => (s.armies[0].hp.infantry = 0)],
    ['built event without a building', (s) => s.events.push({ tick: 1, type: 'built', nation: 0, province: 0 })],
  ];
  test.each(broken)('rejects %s', (_name, damage) => {
    const s = JSON.parse(serialize(createGame({ seed: 4, nations: 6 })));
    damage(s);
    expect(() => deserialize(JSON.stringify(s))).toThrow();
  });

  test('still accepts a game that has been played for a while', () => {
    const g = createGame({ seed: 4, nations: 6, humanNation: null });
    runWithAi(g, 3000);
    expect(deserialize(serialize(g))).toEqual(g);
  });
});

describe('saves from the old map', () => {
  const oldSave = () => {
    const s = JSON.parse(serialize(createWorldGame(WORLD, { seed: 1, human: 0 })));
    s.version = 5;
    return JSON.stringify(s);
  };

  test('the save key is new, so the browser never reads an old-map save as the current one', () => {
    expect(SAVE_KEY).toBe('frontlinje.save.v7');
  });

  test('a game saved under the old key is not offered for loading, and saving removes it', () => {
    const store = fakeStorage({ 'frontlinje.save.v5': oldSave() });
    expect(loadFromBrowser()).toBeNull();
    saveToBrowser(createGame({ seed: 4, nations: 6 }));
    expect(store['frontlinje.save.v5']).toBeUndefined();
  });

  test('an old-version save found under the current key is thrown away, not loaded', () => {
    const store = fakeStorage({ [SAVE_KEY]: oldSave() });
    expect(loadFromBrowser()).toBeNull();
    expect(store[SAVE_KEY]).toBeUndefined();
  });
});

describe('match rules and scores (save version 6)', () => {
  const card = (n: number) => ({ land: n, building: 1, army: 2, morale: 3, economy: 5, total: n + 11 });
  const scoreGame = () => {
    const g = createWorldGame(WORLD, { seed: 1, human: 0, rules: SCORE_RULES });
    g.scores = g.nations.map((_, i) => card(i % 400));
    return g;
  };
  const damaged = (edit: (s: any) => void) => {
    const s = JSON.parse(serialize(scoreGame()));
    edit(s);
    return JSON.stringify(s);
  };

  test('a game with the old score part for government is read without it', () => {
    const old = damaged((s) => s.scores.forEach((c: any) => { c.rule = 4; c.total += 4; }));
    expect(deserialize(old).scores).toEqual(scoreGame().scores);
  });

  test('round-trips rules and scores', () => {
    const g = scoreGame();
    expect(deserialize(serialize(g))).toEqual(g);
  });

  test('refuses version 4', () => {
    expect(() => deserialize(damaged((s) => (s.version = 4)))).toThrow(/unknown version/);
  });

  test('refuses version 5: it was made on the old map of some 500 provinces', () => {
    expect(() => deserialize(damaged((s) => (s.version = 5)))).toThrow(/unknown version/);
  });

  test.each<[string, (s: any) => void]>([
    ['unknown victory', (s) => (s.rules.victory = 'x')],
    ['negative last day', (s) => (s.rules.lastDay = -1)],
    ['zero allies', (s) => (s.rules.maxAllies = 0)],
    ['missing rules', (s) => delete s.rules],
  ])('refuses bad rules: %s', (_, edit) => {
    expect(() => deserialize(damaged(edit))).toThrow(/rules/);
  });

  test.each<[string, (s: any) => void]>([
    ['negative part', (s) => (s.scores[0].land = -1)],
    ['part above 500', (s) => (s.scores[0].army = 501)],
    ['wrong total', (s) => (s.scores[0].total += 1)],
    ['wrong length', (s) => s.scores.pop()],
    ['not a list', (s) => (s.scores = {})],
  ])('refuses bad scores: %s', (_, edit) => {
    expect(() => deserialize(damaged(edit))).toThrow(/scores/);
  });
});

test('an old world save with Swedish names loads with the current names', () => {
  const g = createWorldGame(WORLD, { seed: 3, human: null });
  g.nations[0].name = 'Sverige';
  g.provinces[0].name = 'Norra Sverige';
  fakeStorage({ [SAVE_KEY]: serialize(g) });
  const loaded = loadFromBrowser()!;
  expect(loaded.nations[0].name).toBe(WORLD.nations[0].name);
  expect(loaded.provinces[0].name).toBe(WORLD.provinces[0].name);
});

test('routes, surprise and returning survive a round trip; an old save without routes loads', () => {
  const g = createGame({ seed: 4, nations: 6, humanNation: null });
  const a = g.armies[0];
  const [n0, n1] = g.provinces[a.at].neighbors.map((e) => e.to);
  a.path = [n0, a.at]; a.routes = ['track', 'road']; a.progressM = 100;
  g.armies[1].surprise = true;
  g.armies[2].returning = true;
  const b = deserialize(serialize(g));
  expect(b.armies[0]).toMatchObject({ path: [n0, a.at], routes: ['track', 'road'] });
  expect(b.armies[1].surprise).toBe(true);
  expect(b.armies[2].returning).toBe(true);
  expect(n1).toBeDefined();

  const old = JSON.parse(serialize(g));
  delete old.armies[0].routes;
  const c = deserialize(JSON.stringify(old));
  expect(c.armies[0].routes).toBeUndefined();
  expect(c.armies[0].path).toEqual([n0, a.at]);

  const bad = JSON.parse(serialize(g));
  bad.armies[0].routes = ['track'];
  expect(() => deserialize(JSON.stringify(bad))).toThrow();
});

test('a sailing army round-trips', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: 0 });
  const a = g.armies[0];
  const to = g.provinces.find((p) => p.sails && p.sails.length)!.sails![0];
  a.hp = { ...a.hp, ship: 20 };
  a.path = [to];
  a.routes = ['sail'];
  a.progressM = 1234;
  expect(deserialize(serialize(g))).toEqual(g);
  const bad = JSON.parse(serialize(g));
  bad.armies[0].routes = ['swim'];
  expect(() => deserialize(JSON.stringify(bad))).toThrow();
});

describe('special troops, the harbour and world flags', () => {
  const worldText = () => serialize(createWorldGame(WORLD, { seed: 1, human: 0 }));
  const flagsOf = (g: ReturnType<typeof deserialize>) =>
    g.provinces.map((p) => [p.sails, p.neighbors.map((e) => [e.river, e.sea])]);

  test.each([['deserialize', deserialize], ['deserializeStored', deserializeStored]] as const)(
    'old save loads with the new units at 0 and the world flags (%s)',
    (_name, read) => {
      const fresh = createWorldGame(WORLD, { seed: 1, human: 0 });
      const s = JSON.parse(serialize(fresh));
      for (const a of s.armies) for (const k of ['engineer', 'mountain', 'ship']) delete a.hp[k];
      for (const p of s.provinces) {
        delete p.sails;
        for (const e of p.neighbors) {
          delete e.river;
          delete e.sea;
        }
      }
      const g = read(JSON.stringify(s));
      for (const a of g.armies) expect([a.hp.engineer, a.hp.mountain, a.hp.ship]).toEqual([0, 0, 0]);
      expect(flagsOf(g)).not.toEqual(flagsOf(fresh));
      refreshFromWorld(g);
      expect(flagsOf(g)).toEqual(flagsOf(fresh));
      expect(g).toEqual(fresh);
    },
  );

  test('a save with a harbour and new units round-trips', () => {
    const g = createWorldGame(WORLD, { seed: 1, human: 0 });
    g.provinces[0].buildings = ['barracks', 'harbour'];
    g.provinces[0].construction = { building: 'harbour', done: 10 };
    g.provinces[0].recruiting = { unit: 'ship', done: 20 };
    g.provinces[0].fieldworks = true;
    g.armies[0].hp = { ...g.armies[0].hp, engineer: 10, mountain: 20, ship: 30 };
    expect(deserialize(serialize(g))).toEqual(g);
  });

  test('a damaged new unit is refused', () => {
    const s = JSON.parse(worldText());
    s.armies[0].hp.ship = -1;
    expect(() => deserialize(JSON.stringify(s))).toThrow();
    const t = JSON.parse(worldText());
    t.armies[0].hp.engineer = 1.5;
    expect(() => deserialize(JSON.stringify(t))).toThrow();
  });

  test.each([
    ['a river marked false', (s: any) => (s.provinces[0].neighbors[0].river = false)],
    ['a sea link marked with a number', (s: any) => (s.provinces[0].neighbors[0].sea = 1)],
    ['sails that are not a list', (s: any) => (s.provinces[0].sails = 'x')],
    ['sails to a province that does not exist', (s: any) => (s.provinces[0].sails = [99999])],
    ['field works marked false', (s: any) => (s.provinces[0].fieldworks = false)],
  ])('refuses %s', (_name, damage) => {
    const s = JSON.parse(worldText());
    damage(s);
    expect(() => deserialize(JSON.stringify(s))).toThrow();
  });
});

describe('work, field works and paved tracks', () => {
  const fresh = () => createWorldGame(WORLD, { seed: 1, human: 0 });

  test('work, field works and paved tracks round-trip', () => {
    const g = fresh();
    g.provinces[3].fieldworks = true;
    g.paved = [[0, 1], [4, 9]];
    g.armies[0].work = { kind: 'dig', done: 77 };
    g.armies[1].work = { kind: 'pave', to: 2, done: 500 };
    expect(deserialize(serialize(g))).toEqual(g);
  });

  test.each([
    ['a pair with the higher id first', (s: any) => (s.paved = [[5, 2]])],
    ['a pair of the same province', (s: any) => (s.paved = [[2, 2]])],
    ['a pair outside the map', (s: any) => (s.paved = [[0, 99999]])],
    ['a pair of three', (s: any) => (s.paved = [[0, 1, 2]])],
    ['paved that is not a list', (s: any) => (s.paved = 'x')],
    ['an unsorted list', (s: any) => (s.paved = [[3, 4], [0, 1]])],
    ['work of an unknown kind', (s: any) => (s.armies[0].work = { kind: 'rest', done: 3 })],
    ['work that is never done', (s: any) => (s.armies[0].work = { kind: 'dig', done: -1 })],
    ['paving to a province that does not exist', (s: any) => (s.armies[0].work = { kind: 'pave', to: 99999, done: 3 })],
  ])('refuses %s', (_name, damage) => {
    const s = JSON.parse(serialize(fresh()));
    damage(s);
    expect(() => deserialize(JSON.stringify(s))).toThrow();
  });
});

test('a game from when every unit had 10 hit points keeps the same units', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: 0 });
  Object.assign(g.armies[0].hp, { infantry: 25, cavalry: 20, artillery: 15, tank: 10 });
  const old = JSON.parse(serialize(g));
  delete old.unitHp;
  const hp = deserialize(JSON.stringify(old)).armies[0].hp;
  expect(hp).toMatchObject({ infantry: 25, cavalry: 24, artillery: 12, tank: 25 });
  expect(deserialize(serialize(g)).armies[0].hp).toEqual(g.armies[0].hp);
});
