import { openDb } from '../../server/db';
import { REPORTS_KEPT_MS } from '../../server/letters';
import { Talks } from '../../server/talks';
import { parseClientMessage } from '../../src/match/protocol';
import { circlesOf, signsNow, talkIn, type TalkLetter } from '../../src/match/talk';

const allies = (...pairs: string[]) => (a: number, b: number) => pairs.includes(`${a}${b}`) || pairs.includes(`${b}${a}`);

test('a circle is allies who are all each other\'s allies; two who are not are kept apart', () => {
  expect(circlesOf(0, [0, 1, 2, 3], allies('01', '02', '12'))).toEqual([[0, 1, 2]]);
  expect(circlesOf(0, [0, 1, 2], allies('01', '02'))).toEqual([[0, 1], [0, 2]]);
  expect(circlesOf(0, [0, 1, 2, 3], allies('01', '02', '12', '03', '13'))).toEqual([[0, 1, 2], [0, 1, 3]]);
  expect(circlesOf(0, [0, 1, 2], allies('12'))).toEqual([]);
  // many allies who are allied two and two in every way: never more than a handful
  expect(circlesOf(0, Array.from({ length: 41 }, (_, i) => i), (a, b) => a === 0 || b === 0 || (a - 1) >> 1 !== (b - 1) >> 1).length).toBeLessThanOrEqual(8);
});

test('a talk goes on when somebody joins or leaves, and other talks stay out of it', () => {
  const l = (id: number, from: number, to: number[], sign?: TalkLetter['sign']): TalkLetter => ({ id, from, to, text: '', at: 0, sign });
  const all = [l(1, 0, [1]), l(2, 1, [0, 2], { province: 5, kind: 'attack', until: 100 }), l(3, 0, [3], { province: 6, kind: 'defend', until: 100 })];
  expect(talkIn([0, 1, 2], all).map((x) => x.id)).toEqual([1, 2]);
  expect(talkIn([0, 1], all).map((x) => x.id)).toEqual([1, 2]);
  expect(signsNow([[0, 1]], all, 50).map((x) => x.id)).toEqual([2]);
  expect(signsNow([[0, 1]], all, 100)).toEqual([]);
  expect(signsNow([], all, 50)).toEqual([]);
});

test('messages are kept for those they were said to, and go with the game or the account', () => {
  const db = openDb(':memory:'), t = new Talks(db.raw);
  const a = t.add('AAAAAA', 1, [2, 3], [3], 'Go north', 1000, { province: 7, kind: 'attack', until: 50 });
  expect(t.of(1)).toEqual([{ talk: a, opened: null }]);
  expect(t.of(2)).toEqual([{ talk: a, opened: false }]);
  expect(t.of(3)).toEqual([]); // has blocked the writer
  t.open(2, [a.id]);
  expect(t.of(2)[0].opened).toBe(true);
  expect([t.report(1, a.id, 1), t.report(3, a.id, 1), t.report(2, a.id, 1), t.report(2, a.id, 1)]).toEqual([false, false, true, false]);
  expect(t.takeDown(2, { id: a.id })).toEqual([]); // not one's own
  expect(t.takeDown(1, { province: 7 })[0].sign!.until).toBe(0);
  expect(t.takeDown(1, { province: 7 })).toEqual([]);
  t.add('BBBBBB', 4, [5], [], 'Other', 1);
  t.dropGame('AAAAAA');
  expect([t.of(1), t.of(2), t.of(5).length]).toEqual([[], [], 1]);
  t.dropOldReports(2 + REPORTS_KEPT_MS);
  expect(db.raw.prepare('SELECT * FROM talk_reports').all()).toEqual([]);
  t.forget([4]);
  expect(t.of(5)).toEqual([]);
  expect(db.raw.prepare('SELECT * FROM talk_readers').all()).toEqual([]);
});

test('only a real message gets through', () => {
  const p = (o: object) => parseClientMessage(JSON.stringify({ t: 'talk', to: [1], text: 'Hi', ...o }));
  expect(p({})).toEqual({ t: 'talk', to: [1], text: 'Hi' });
  expect(p({ text: '', sign: { province: 3, kind: 'defend', more: 1 } })).toEqual({ t: 'talk', to: [1], text: '', sign: { province: 3, kind: 'defend' } });
  for (const bad of [{ text: '' }, { to: [] }, { to: ['1'] }, { sign: null }, { sign: { province: -1, kind: 'defend' } }, { sign: { province: 1, kind: 'dance' } }]) expect(p(bad)).toBeNull();
  expect(parseClientMessage(JSON.stringify({ t: 'talkOpened', ids: [1, 'x'] }))).toBeNull();
});
