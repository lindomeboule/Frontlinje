import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { startServer } from '../../server/app';
import { openDb } from '../../server/db';
import { clearOldMapNotice, deserialize, loadFromBrowser, readOldMapNotice, SAVE_KEY, serialize } from '../../src/app/save';
import { OLD_MAP_TEXT, WORLD, WORLD_MAP_VERSION } from '../../src/world';
import { fullLand, scoreNation } from '../../src/sim/score';
import { SOLO_WIN, ALLIANCE_WIN } from '../../src/sim/balance';
import { createWorldGame, isOldMap } from '../../src/sim/worldSetup';
import type { ServerMessage } from '../../src/match/protocol';

const { nations, provinces } = WORLD;

test('the map version is 2 and the old-map text is plain English', () => {
  expect(WORLD_MAP_VERSION).toBe(2);
  expect(OLD_MAP_TEXT).toBe('This game was played on an older map.');
});

test('everyNationHasEightProvinces: every nation holds exactly eight, and the world has 175 nations', () => {
  expect(nations.length).toBe(175);
  expect(provinces.length).toBe(1400);
  const wrong = nations.filter((n) => n.provinces.length !== 8).map((n) => `${n.name}: ${n.provinces.length}`);
  expect(wrong).toEqual([]);
});

test('provincesAreEnglishAndUnique: no Swedish, no doubled direction words, all names unique', () => {
  const names = provinces.map((p) => p.name);
  expect(new Set(names).size).toBe(names.length);
  const swedish = /(Norra|Södra|Östra|Västra|Nordöstra|Nordvästra|Sydöstra|Sydvästra|Centrala|[åäöÅÄÖ])/;
  const direction = /^(East|West|North|South|Central|Northeast|Northwest|Southeast|Southwest)$/;
  for (const p of provinces) {
    expect(p.name).not.toMatch(swedish);
    expect(p.name).not.toMatch(/\s(I|II|III|IV|V|\d+)$/);
    const words = p.name.split(' ').filter((w) => direction.test(w));
    expect([p.name, new Set(words).size === words.length]).toEqual([p.name, true]);
    expect(p.name.endsWith(nations[p.nation].name)).toBe(true);
  }
});

test('names say where a province lies in its nation: north of south, east of west', () => {
  for (const n of nations) {
    const at = (name: string) => provinces.find((p) => p.nation === nations.indexOf(n) && p.name === name)?.center;
    const north = at('North ' + n.name), south = at('South ' + n.name);
    if (north && south) expect([n.name, north[1] < south[1]]).toEqual([n.name, true]);
    const east = at('East ' + n.name), west = at('West ' + n.name);
    if (east && west) expect([n.name, east[0] > west[0]]).toEqual([n.name, true]);
  }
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
  // a nation with only its own eight provinces scores what five of 875 did
  const start = createWorldGame(WORLD, { seed: 1, human: 0 });
  expect(scoreNation(start, 0).land).toBe(Math.floor((500 * 5) / fullLand(875)));
  expect(fullLand(provinces.length)).toBe(140);
  expect([SOLO_WIN, ALLIANCE_WIN]).toEqual([800, 1500]);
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
