import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WebSocket } from 'ws';
import { startServer } from '../../server/app';
import { openDb } from '../../server/db';
import { deserialize, serialize } from '../../src/app/save';
import { Flag } from '../../src/game/art/flags';
import { LookEditor } from '../../src/game/lobby/LookEditor';
import { armyRows } from '../../src/game/mobile/shell';
import { ArmyCardBody } from '../../src/game/ui/ArmyCard';
import { applyOrder, NATION_PALETTE, viewFor, type GameState, type Order } from '../../src/sim';
import { cleanArmyName, COUNTRY_COLORS, FLAG_COLORS, FLAG_PATTERNS, FLAG_SIGNS, flagShapes, readFlag, readLook, type FlagDesign } from '../../src/sim/looks';
import { MSG } from '../../src/sim/messages';
import { playableOn } from '../../src/world/scenarios';
import { seatOf } from '../../src/world/seats';
import { WORLD } from '../../src/world/world';
import { tiny } from '../sim/helpers';

const FLAG: FlagDesign = { pattern: 'nordic', colors: [6, 2, 0], sign: 'star', signColor: 9 };

describe('what can be chosen', () => {
  test('only places in the fixed lists; anything else is refused', () => {
    expect(readLook({ color: 3, flag: FLAG })).toEqual({ color: 3, flag: FLAG });
    expect(readLook({})).toEqual({});
    expect(readLook({ flag: { ...FLAG, extra: '<svg>' } })).toEqual({ flag: FLAG });
    for (const bad of [null, [], 'x', { color: 12 }, { color: -1 }, { color: 1.5 }, { color: '#fff' }, { flag: null }, { flag: { ...FLAG, pattern: 'disc' } }, { flag: { ...FLAG, sign: 'M0 0' } }, { flag: { ...FLAG, colors: [1, 2] } }, { flag: { ...FLAG, colors: [1, 2, 99] } }, { flag: { ...FLAG, signColor: null } }])
      expect(readLook(bad), JSON.stringify(bad)).toBeNull();
    expect(readFlag({ ...FLAG, colors: '123' })).toBeNull();
  });
  test('every pattern and sign can be drawn, and there is no black', () => {
    for (const pattern of FLAG_PATTERNS) for (const sign of FLAG_SIGNS) for (const s of flagShapes({ ...FLAG, pattern, sign })) expect(s.d).toMatch(/^M[-\d .a-zA-Z]+Z$/);
    const light = (hex: string) => Math.max(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    for (const c of FLAG_COLORS) expect(light(c), c).toBeGreaterThan(70);
    expect(new Set([...COUNTRY_COLORS, ...NATION_PALETTE]).size).toBe(COUNTRY_COLORS.length + NATION_PALETTE.length);
  });
  test('names of armies are short and plain', () => {
    expect(cleanArmyName("  Björn's  1st Guard ")).toBe("Björn's 1st Guard");
    expect(cleanArmyName('   ')).toBe('');
    for (const bad of ['x'.repeat(21), '<b>', '-a', 'a\nb;', 7, null]) expect(cleanArmyName(bad), String(bad)).toBeNull();
  });
});

describe('in a game', () => {
  const game = (): GameState => {
    const g = tiny();
    g.nations[0].look = { color: COUNTRY_COLORS[2], flag: FLAG };
    g.armies.push({ ...structuredClone(g.armies[0]), id: 7 });
    g.nextArmyId = 8;
    return g;
  };
  const name = (army: number, text: string, nation = 0): Order => ({ type: 'nameArmy', nation, army, name: text });
  test('everyone sees the colour and the flag, and it is kept in a save', () => {
    const g = game();
    for (const n of [0, 1]) expect(viewFor(g, n).nations[0]).toMatchObject({ color: COUNTRY_COLORS[2], flag: FLAG });
    expect(viewFor(g, 1).nations[1].color).toBe('#33c');
    expect(g.nations[0].color).toBe('#c33'); // the country's own comes back with the end of the membership
    expect(deserialize(serialize(g))).toEqual(g);
    expect(() => deserialize(serialize({ ...g, nations: g.nations.map((n) => ({ ...n, look: { color: 'url(x)' } })) }))).toThrow(/look/);
  });
  test('armies are named by members, and only friends are told', () => {
    const g = game();
    g.armies[0].at = 1;
    g.armies[1].at = 2;
    expect(applyOrder(g, name(1, 'Guard', 1))).toEqual({ ok: false, reason: MSG.namesForMembers });
    expect(applyOrder(g, name(0, '<x>'))).toEqual({ ok: false, reason: MSG.badArmyName });
    expect(applyOrder(g, name(0, ' Iron  Guard '))).toEqual({ ok: true });
    const seen = (n: number) => viewFor(g, n).armies.find((a) => a.id === 0)!;
    expect(seen(0).name).toBe('Iron Guard');
    expect(seen(1)).toBeDefined();
    expect(seen(1).name).toBeUndefined();
    g.relations = ['alliance'];
    expect(seen(1).name).toBe('Iron Guard');
    expect(armyRows(viewFor(g, 0))[0].name).toBe('Iron Guard');
    expect(deserialize(serialize(g))).toEqual(g);
    g.armies[0].at = 0;
    applyOrder(g, { type: 'merge', nation: 0, army: 0, into: 7 });
    expect(g.armies.find((a) => a.id === 7)!.name).toBe('Iron Guard');
    applyOrder(g, name(7, ''));
    expect(g.armies.find((a) => a.id === 7)!.name).toBeUndefined();
  });
  test('the card shows the name, and offers one only to those who may', () => {
    const g = game();
    applyOrder(g, name(0, 'Iron Guard'));
    const card = () => { const view = viewFor(g, 0); return renderToStaticMarkup(h(ArmyCardBody, { view, army: view.armies[0], order: () => undefined, onHalt: () => undefined, onSplit: () => undefined, onMerge: () => undefined })); };
    expect(card()).toContain('Iron Guard');
    expect(card()).toContain('Change name');
    delete g.nations[0].look;
    expect(card()).not.toContain('Change name');
  });
});

test('on the page: a flag is drawn from its design, and the editor is for silver and gold', () => {
  const html = renderToStaticMarkup(h(Flag, { nation: 0, own: FLAG, width: 54 }));
  expect(html.match(/<path/g)).toHaveLength(flagShapes(FLAG).length);
  expect(renderToStaticMarkup(h(Flag, { nation: 0, width: 54 }))).toContain('flags.png');
  expect(renderToStaticMarkup(h(LookEditor, { look: {}, tier: 'bronze' }))).toContain('With Silver and Gold');
  const editor = renderToStaticMarkup(h(LookEditor, { look: { color: 1, flag: FLAG }, tier: 'silver' }));
  for (const s of ['Colour on the map', 'Pattern', 'Nordic cross', 'Colour of the sign', 'Third colour']) expect(editor).toContain(s);
});

test('on the server: silver chooses, others are refused; the first with a colour keeps it; it ends with the membership', async () => {
  const DAY = 24 * 3600 * 1000, db = openDb(':memory:');
  const server = await startServer({ db, port: 0, stepMs: 3600_000 * 1000, now: () => 20_000 * DAY, needAccount: true, trustProxy: true });
  const taken = new Set<number>();
  for (let i = 0; taken.size < 2; i++) if (playableOn(i, 'world') && seatOf(i, taken) === 'free') taken.add(i);
  const [a, b] = [...taken];
  const person = async (n: number) => {
    let cookie = '';
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await fetch(`http://127.0.0.1:${server.port}${path}`, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${n}`, ...(cookie ? { cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: r.status, json: (await r.json()) as any };
    };
    await call('POST', '/api/account/create', { name: `Player ${n}`, email: `p${n}@example.com`, password: 'long enough' });
    return call;
  };
  const nationsSeen = (key: string): Promise<any[]> => new Promise((done, fail) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    ws.on('error', fail);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', key })));
    ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.t === 'view') { ws.close(); done(m.view.nations); } });
  });
  const member = (account: number, tier: string) => db.raw.prepare('INSERT OR REPLACE INTO members (account, tier, until) VALUES (?, ?, ?)').run(account, tier, 20_010 * DAY);
  try {
    const anna = await person(1), berit = await person(2);
    const { code, key } = (await anna('POST', '/api/matches', { name: 'League', nation: a, open: true, fair: true })).json;
    await berit('POST', `/api/matches/${code}/join`, { nation: b });
    member(1, 'bronze');
    expect((await anna('POST', '/api/account/look', { look: { color: 2 } })).status).toBe(403);
    member(1, 'silver');
    member(2, 'gold');
    expect((await anna('POST', '/api/account/look', { look: { color: 99 } })).status).toBe(400);
    expect((await anna('POST', '/api/account/look', { look: { color: 2, flag: FLAG } })).json.account.look).toEqual({ color: 2, flag: FLAG });
    expect((await berit('POST', '/api/account/look', { look: { color: 2 } })).status).toBe(200);
    let seen = await nationsSeen(key);
    expect(seen[a]).toMatchObject({ color: COUNTRY_COLORS[2], flag: FLAG }); // in a fair game too
    expect(seen[b].color).not.toBe(COUNTRY_COLORS[2]);
    await berit('POST', '/api/account/look', { look: { color: 5 } });
    expect((await nationsSeen(key))[b].color).toBe(COUNTRY_COLORS[5]);
    db.raw.prepare('DELETE FROM members WHERE account = 1').run();
    member(1, 'bronze');
    db.raw.prepare("INSERT INTO medals (account, kind, ref, amount, at) VALUES (1, 'win', 'x', 90, 0)").run();
    await anna('POST', '/api/account/tier', { tier: 'bronze' }); // looks at the games again
    seen = await nationsSeen(key);
    expect(seen[a].flag).toBeUndefined();
    expect(seen[a].color).not.toBe(COUNTRY_COLORS[2]);
  } finally {
    await server.close();
  }
});
