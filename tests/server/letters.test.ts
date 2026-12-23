import { openDb } from '../../server/db';
import { Letters, REPORTS_KEPT_MS } from '../../server/letters';
import { cleanLetter, LETTER_MAX, unreadFrom } from '../../src/match/letters';
import { parseClientMessage } from '../../src/match/protocol';

test('letters and blocks go with the game, a reported letter is kept for a while', () => {
  const db = openDb(':memory:'), l = new Letters(db.raw);
  const { letter } = l.add('AAAAAA', 1, 2, 'Hello', 1000);
  l.add('BBBBBB', 3, 4, 'Other game', 1000);
  l.block('AAAAAA', 2, 1, true);
  expect(l.report(1, letter.id, 1000)).toBe(false); // the writer cannot
  expect(l.report(2, letter.id, 1000)).toBe(true);
  expect(l.report(2, letter.id, 1000)).toBe(false);
  l.dropGame('AAAAAA');
  expect([l.of(1), l.blocked(2), l.of(3).length]).toEqual([[], [], 1]);
  const reports = () => db.raw.prepare('SELECT * FROM letter_reports').all().length;
  l.dropOldReports(1000 + REPORTS_KEPT_MS);
  expect(reports()).toBe(1);
  l.dropOldReports(1001 + REPORTS_KEPT_MS);
  expect(reports()).toBe(0);
});

test('a removed account takes its letters with it', () => {
  const l = new Letters(openDb(':memory:').raw);
  l.add('AAAAAA', 1, 2, 'Hello', 1000);
  l.add('AAAAAA', 2, 3, 'Hi', 1000);
  l.forget([1]);
  expect(l.of(2).map((x) => x.text)).toEqual(['Hi']);
});

test('only a real letter gets through', () => {
  expect(cleanLetter(' a\u0000\n\n\n\nb ')).toBe('a\n\nb');
  expect(cleanLetter('   ')).toBeNull();
  expect(cleanLetter('x'.repeat(LETTER_MAX + 1))).toBeNull();
  expect(parseClientMessage(JSON.stringify({ t: 'letter', to: [1, 1], text: 'Hi' }))).toEqual({ t: 'letter', to: [1], text: 'Hi' });
  for (const bad of [{ to: [], text: 'Hi' }, { to: [-1], text: 'Hi' }, { to: 1, text: 'Hi' }, { to: [1], text: 5 }]) expect(parseClientMessage(JSON.stringify({ t: 'letter', ...bad }))).toBeNull();
});

test('unread letters are counted by who wrote them', () => {
  const l = (id: number, from: number, to: number, read?: boolean) => ({ id, from, to, text: '', at: 0, ...(read === undefined ? {} : { read }) });
  expect([...unreadFrom([l(1, 5, 0, false), l(2, 5, 0, false), l(3, 6, 0, true), l(4, 0, 5)], 0)]).toEqual([[5, 2]]);
});
