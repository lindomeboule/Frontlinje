import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { startServer } from '../../server/app';
import { openDb } from '../../server/db';
import { createGame } from '../../src/sim';
import { clearOldMapNotice, deserialize, deserializeStored, loadFromBrowser, readOldMapNotice, SAVE_KEY, serialize } from '../../src/app/save';
import { OLD_MAP_TEXT, WORLD, WORLD_MAP_VERSION } from '../../src/world';
import { isPlayable } from '../../src/world/world';
import { createMatch } from '../../server/match';
import { dailyYield } from '../../src/sim/economy';
import { fullLand, scoreNation } from '../../src/sim/score';
import { SOLO_WIN, ALLIANCE_WIN } from '../../src/sim/balance';
import { createWorldGame, isOldMap } from '../../src/sim/worldSetup';
import type { ServerMessage } from '../../src/match/protocol';

const { nations, provinces } = WORLD;

test('the map version is 3 and the old-map text is plain English', () => {
  expect(WORLD_MAP_VERSION).toBe(3);
  expect(OLD_MAP_TEXT).toBe('This game was played on an older map.');
});

test('everyNationHasSixToTwelveProvincesByItsSize, and enough of them can be played', () => {
  expect(nations.length).toBe(187); // 175 of the atlas and twelve made up for the game
  expect(provinces.length).toBe(1576);
  const count = (k: number) => nations.filter((n) => n.provinces.length === k).length;
  expect([6, 8, 10, 12].map(count)).toEqual([73, 45, 25, 44]);
  for (const n of nations.slice(175)) expect([n.name, n.provinces.length]).toEqual([n.name, 6]);
  expect(nations.filter((_, i) => isPlayable(i)).length).toBeGreaterThanOrEqual(100); // the largest match
  for (const n of ['Denmark', 'Netherlands', 'Belgium', 'Switzerland', 'Austria', 'Portugal', 'Israel']) expect([n, isPlayable(nations.findIndex((m) => m.name === n))]).toEqual([n, true]);
  expect(isPlayable(-1)).toBe(false);
});

test('everyCountryAPersonCanLeadStartsWithAboutTheSame, and the small ones with half', () => {
  const g = createWorldGame(WORLD, { seed: 3, human: 0 });
  for (const n of nations) {
    let goods = 0, money = 0;
    for (const p of n.provinces) {
      const [a, m] = dailyYield(g.provinces[p]);
      goods += a;
      money += m;
    }
    const [low, high] = n.provinces.length >= 8 ? [960, 1015] : [480, 510];
    expect([n.name, goods >= low && goods <= high, money >= low && money <= high]).toEqual([n.name, true, true]);
  }
  expect(deserialize(serialize(g)).provinces.map((p) => p.rich)).toEqual(g.provinces.map((p) => p.rich));
});

test('aSmallCountryIsAlwaysTheComputers', () => {
  const small = nations.findIndex((n) => n.provinces.length === 6), large = nations.findIndex((n) => n.name === 'Sweden');
  expect(createMatch('World', 'Anna', small, 1, 0)).toEqual({ ok: false, reason: 'That country is always led by the computer.' });
  expect(createMatch('World', 'Anna', large, 1, 0).ok).toBe(true);
});

test('everyProvinceHasANameOfItsOwn: a real place, not a point of the compass and not its country', () => {
  const names = provinces.map((p) => p.name);
  expect(new Set(names).size).toBe(names.length);
  for (const p of provinces) {
    expect(p.name).toMatch(/^[A-Z]/);
    expect(p.name).not.toMatch(/[^\x20-\x7e]|\d|[()]/);
    expect(p.name.length).toBeLessThan(23);
    expect([p.name, p.name.includes(nations[p.nation].name) && /^(Inner|North|South|East|West|Central)/.test(p.name)]).toEqual([p.name, false]);
  }
});

test('everyCountryHasItsCapitalOnItsOwnLand', () => {
  for (const n of nations) {
    expect([n.name, n.provinces.includes(n.capital!)]).toEqual([n.name, true]);
    expect(n.city!.length).toBeGreaterThan(2);
  }
  const at = (n: string) => { const x = nations.find((m) => m.name === n)!; return [x.city, provinces[x.capital!].name]; };
  expect(at('Sweden')).toEqual(['Stockholm', 'Svealand']);
  expect(at('France')).toEqual(['Paris', 'Paris']);
  expect(at('Germany')).toEqual(['Berlin', 'Brandenburg']);
});

test('tracksAboutHalfOnNewMap: exactly half the land links carry a track, never a sea link, same both ways', () => {
  let land = 0, tracks = 0;
  for (const p of provinces)
    for (const l of p.links) {
      if (l.sea) {
        expect(l.track).toBeUndefined();
        continue;
      }
      if (p.id < l.to) {
        land++;
        if (l.track) tracks++;
      }
      expect(!!provinces[l.to].links.find((b) => b.to === p.id)!.track).toBe(!!l.track);
    }
  expect(tracks).toBe(Math.round(land / 2));
  expect([land, tracks]).toEqual([2717, 1359]);
});

test('noPlaceHasMoreRoadsThanCanBeDefended, and every place can still be reached', () => {
  expect(Math.max(...provinces.map((p) => p.links.length))).toBe(5);
  // Gotaland lies beside Oslo and can march there
  const id = (name: string) => provinces.find((p) => p.name === name)!;
  expect(id('Gotaland').links.some((l) => l.to === id('Akershus').id)).toBe(true);
  // a capital has four at most
  expect(nations.every((n) => provinces[n.capital!].links.length <= 4)).toBe(true);
  expect(provinces.every((p) => p.links.length >= 1 && p.links.every((l) => provinces[l.to].links.some((b) => b.to === p.id && b.km === l.km)))).toBe(true);
  const seen = new Set([0]), queue = [0];
  while (queue.length) for (const l of provinces[queue.pop()!].links) if (!seen.has(l.to)) seen.add(l.to), queue.push(l.to);
  expect(seen.size).toBe(provinces.length);
});

test('landScoreStillReachable: the same share of the world scores the same land points as on the old map', () => {
  const oldPoints = (share: number) => Math.min(500, Math.floor((500 * Math.round(share * 875)) / fullLand(875)));
  for (const share of [1 / 175, 0.03, 0.05, 0.1, 0.2]) {
    const g = createWorldGame(WORLD, { seed: 1, human: 0 });
    const owned = Math.round(share * provinces.length);
    g.provinces.forEach((p, i) => (p.owner = i < owned ? 0 : 1 + (i % (nations.length - 1))));
    // owned provinces are whole numbers, so the two maps may differ by what one old province was worth (500 / 88)
    expect(Math.abs(scoreNation(g, 0).land - oldPoints(share))).toBeLessThanOrEqual(6);
  }
  expect(fullLand(provinces.length)).toBe(158);
  expect([SOLO_WIN, ALLIANCE_WIN]).toEqual([650, 1250]);
});

describe('old games are closed', () => {
  const fakeStorage = (initial: Record<string, string>) => {
    const store = { ...initial };
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    });
    return store;
  };
  afterEach(() => vi.unstubAllGlobals());

  const oldText = () => {
    const s = JSON.parse(serialize(createWorldGame(WORLD, { seed: 1, human: 0 })));
    s.version = 6;
    return JSON.stringify(s);
  };

  test('oldSaveIsRefused: a v6 save loads as null, the start screen is told once, then it is cleared', () => {
    expect(SAVE_KEY).toBe('frontlinje.save.v7');
    const store = fakeStorage({ 'frontlinje.save.v6': oldText() });
    expect(loadFromBrowser()).toBeNull();
    expect(readOldMapNotice()).toBe(true);
    expect(readOldMapNotice()).toBe(true); // asking again (strict mode renders twice) does not use it up
    expect(store['frontlinje.save.v6']).toBeUndefined();
    clearOldMapNotice();
    expect(readOldMapNotice()).toBe(false);
    expect(Object.keys(store)).toEqual([]);
  });

  test('no notice when there was never an old save', () => {
    fakeStorage({});
    expect(readOldMapNotice()).toBe(false);
  });

  test('a version 6 text is refused by deserialize', () => {
    expect(() => deserialize(oldText())).toThrow(/unknown version/);
  });

  test('isOldMap: version 6 and games of another size are old, a new world game is not', () => {
    const g = createWorldGame(WORLD, { seed: 1, human: 0 });
    expect(isOldMap(g)).toBe(false);
    expect(isOldMap({ ...g, version: 6 } as never)).toBe(true);
    expect(isOldMap({ ...g, provinces: g.provinces.slice(0, 875) })).toBe(true);
  });

  test('the map version is stored in a new game, and a missing one is old only by its counts', () => {
    const g = createWorldGame(WORLD, { seed: 1, human: 0 });
    expect(g.mapVersion).toBe(WORLD_MAP_VERSION);
    expect(deserialize(serialize(g)).mapVersion).toBe(3);
    expect(isOldMap({ ...g, mapVersion: 1 })).toBe(true);
    const { mapVersion, ...live } = g;
    expect(isOldMap(live as typeof g)).toBe(false); // a live version 7 match from before the field was stored
  });

  test('a real small-count version 6 state read by deserializeStored is old', () => {
    const small = JSON.parse(serialize(createGame({ seed: 4, nations: 6 })));
    small.version = 6;
    const state = deserializeStored(JSON.stringify(small));
    expect(state.provinces.length).toBeLessThan(WORLD.provinces.length);
    expect(isOldMap(state)).toBe(true);
    expect(() => deserialize(JSON.stringify(small))).toThrow(/unknown version/);
  });

  test('oldMatchIsClosed: a stored match from before is ended, says why, and takes no orders', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'frontlinje-old-'));
    try {
      const db = openDb(join(dir, 'game.db'));
      const state = createWorldGame(WORLD, { seed: 3, human: 0 });
      (state as { version: number }).version = 6;
      db.createMatch({ code: 'OLD222', name: 'Before', creator: 1, status: 'running', state, created: 1000, papersFrom: 0 });
      const key = 'AAAAAAAAAAAAAAAAAAAAAA';
      const { hashKey } = await import('../../server/keys');
      db.addPlayer({ code: 'OLD222', nation: 0, name: 'Anna', keyHash: hashKey(key), lastSeen: 1000, push: null });
      // a player whose id is the creator's
      db.raw.prepare('UPDATE matches SET creator = (SELECT id FROM players LIMIT 1)').run();
      const server = await startServer({ db, stepMs: 50, port: 0, idleCheckMs: 3_600_000 });
      try {
        const info = await fetch(`http://127.0.0.1:${server.port}/api/matches/OLD222`).then((r) => r.json());
        expect(info).toMatchObject({ code: 'OLD222', status: 'over', note: OLD_MAP_TEXT });
        const row = db.raw.prepare('SELECT status FROM matches WHERE code = ?').get('OLD222') as { status: string };
        expect(row.status).toBe('finished');

        const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
        const got: ServerMessage[] = [];
        ws.on('message', (d) => got.push(JSON.parse(d.toString())));
        await new Promise<void>((resolve, reject) => (ws.once('open', () => resolve()), ws.once('error', reject)));
        ws.send(JSON.stringify({ t: 'hello', key }));
        ws.send(JSON.stringify({ t: 'order', id: 1, order: { type: 'declareWar', nation: 0, target: 1 } }));
        await new Promise((r) => setTimeout(r, 400));
        ws.terminate();
        const welcome = got.find((m) => m.t === 'welcome') as Extract<ServerMessage, { t: 'welcome' }>;
        expect(welcome.match).toMatchObject({ status: 'over', note: OLD_MAP_TEXT });
        // no view of a map this version cannot draw, and the order is refused
        expect(got.some((m) => m.t === 'view')).toBe(false);
        expect(got.some((m) => m.t === 'over')).toBe(true);
        const result = got.find((m) => m.t === 'result') as Extract<ServerMessage, { t: 'result' }> | undefined;
        if (result) expect(result.result.ok).toBe(false);
      } finally {
        await server.close();
        db.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
