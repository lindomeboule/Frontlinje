import { compactView, expandView } from '../../src/match/compact';
import { parseClientMessage } from '../../src/match/protocol';
import { viewFor } from '../../src/sim/view';
import { createWorldGame } from '../../src/sim/worldSetup';
import { WORLD } from '../../src/world/world';

const game = (seed: number) => createWorldGame(WORLD, { seed, human: null });
const base = game(0).provinces;

describe('compact views', () => {
  it('expand(compact(v)) equals v', () => {
    const g = game(3);
    for (const me of [0, 1, 4]) {
      const v = viewFor(g, me);
      expect(expandView(compactView(v), base)).toEqual(v);
    }
  });

  it('compact view is well under half of the JSON size (about 0.35 measured)', () => {
    const v = viewFor(game(0), 0);
    expect(JSON.stringify(compactView(v)).length).toBeLessThan(JSON.stringify(v).length * 0.4);
  });

  it('compact view does not alias the source view', () => {
    const v = viewFor(game(0), 0);
    const c = compactView(v);
    expect(c.provinces).not.toBe(v.provinces);
    expect(c.provinces[0]).not.toHaveProperty('polygon');
  });

  it('province geometry and neighbors are the same for every seed', () => {
    for (const seed of [0, 1, 7]) {
      const ps = game(seed).provinces;
      expect(ps.map((p) => [p.name, p.center, p.polygon, p.neighbors])).toEqual(base.map((p) => [p.name, p.center, p.polygon, p.neighbors]));
    }
  });
});

describe('parseClientMessage', () => {
  const order = { type: 'halt', nation: 0, army: 1 };
  it('accepts well-formed messages', () => {
    expect(parseClientMessage('{"t":"hello","key":"abc"}')).toEqual({ t: 'hello', key: 'abc' });
    expect(parseClientMessage(JSON.stringify({ t: 'order', id: 3, order }))).toEqual({ t: 'order', id: 3, order });
    expect(parseClientMessage('{"t":"paper","day":0}')).toEqual({ t: 'paper', day: 0 });
    expect(parseClientMessage('{"t":"ping"}')).toEqual({ t: 'ping' });
  });
  it('rejects junk', () => {
    const bad = [
      'nope', '', '[]', '5', 'null', '"hello"', '{}', '{"t":"zzz"}', '{"t":"hello"}', '{"t":"hello","key":5}',
      `{"t":"hello","key":"${'a'.repeat(65)}"}`,
      '{"t":"order","id":1}', '{"t":"order","id":1.5,"order":{"type":"halt"}}', '{"t":"order","id":"1","order":{"type":"halt"}}',
      '{"t":"order","id":1,"order":{}}', '{"t":"order","id":1,"order":{"type":5}}', '{"t":"order","id":1,"order":[]}', '{"t":"order","id":1,"order":null}',
      '{"t":"paper"}', '{"t":"paper","day":-1}', '{"t":"paper","day":1.5}', '{"t":"paper","day":"2"}',
    ];
    for (const text of bad) expect(parseClientMessage(text), text).toBeNull();
  });
  it('rejects text over 16 KB', () => {
    const big = JSON.stringify({ t: 'order', id: 1, order: { type: 'halt', pad: 'x'.repeat(16 * 1024) } });
    expect(parseClientMessage(big)).toBeNull();
    expect(parseClientMessage('{"t":"ping"}' + ' '.repeat(16 * 1024))).toBeNull();
  });
});

describe('parseClientMessage hostile input', () => {
  it('rejects non-string input and bad keys', () => {
    for (const x of [5, null, undefined, {}, []]) expect(parseClientMessage(x as unknown as string)).toBeNull();
    for (const key of ['', 'a/b', 'a b', 'a.b', 'a+b', 'a\u00e4']) expect(parseClientMessage(JSON.stringify({ t: 'hello', key })), key).toBeNull();
    // base64url-shaped names are only strings that get hashed; they must come back as plain data
    for (const key of ['__proto__', 'constructor']) expect(parseClientMessage(JSON.stringify({ t: 'hello', key }))).toEqual({ t: 'hello', key });
    expect(parseClientMessage('{"t":"hello","key":"Ab_-09"}')).toEqual({ t: 'hello', key: 'Ab_-09' });
  });
  it('rejects unsafe integers', () => {
    expect(parseClientMessage('{"t":"order","id":1e308,"order":{"type":"halt"}}')).toBeNull();
    expect(parseClientMessage('{"t":"order","id":9007199254740993,"order":{"type":"halt"}}')).toBeNull();
    expect(parseClientMessage(`{"t":"paper","day":${2 ** 60}}`)).toBeNull();
  });
  it('survives deeply nested payloads', () => {
    const deep = '['.repeat(8000) + ']'.repeat(8000);
    expect(() => parseClientMessage(deep)).not.toThrow();
    const inOrder = `{"t":"order","id":1,"order":{"type":"halt","x":${deep}}}`;
    expect(() => parseClientMessage(inOrder)).not.toThrow();
    expect(deep.length).toBeLessThan(16 * 1024);
  });
});
