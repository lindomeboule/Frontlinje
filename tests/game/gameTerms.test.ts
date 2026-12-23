import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameTerms, gameTerms, type Terms } from '../../src/game/lobby/GameTerms';
import { PACES } from '../../src/match/settings';

const game = (over: Partial<Terms> = {}): Terms => ({ status: 'running', day: 2, dayMs: PACES['4x'], players: [{ name: 'Ann', nation: 1 }], maxPlayers: 60, open: true, ...over });
const value = (name: string, over: Partial<Terms> = {}) => gameTerms(game(over)).find((t) => t.name === name)!.value.replace(/\u00a0/g, ' ');

test('the terms are those the game follows', () => {
  expect(value('Day')).toBe('3 of 80');
  expect(value('Day', { status: 'waiting', day: 0 })).toBe('Has not started yet');
  expect(value('Players')).toBe('1 of 60');
  expect(value('Speed')).toBe('4×, never changes');
  expect(value('A game day')).toBe('3 h');
  expect(value('The whole game')).toBe('At most about 10 days');
  expect(value('To win')).toBe('650 points, or 1250 with your allies');
  expect(value('Who can join')).toBe('Anyone, until day 20');
  expect(value('Who can join', { open: false })).toContain('the link');
  expect(value('Memberships', { fair: true })).toContain('the same for everyone');
});

test('the time one may be away follows the speed, and is never more than a day and a night', () => {
  expect(value('If you are away', { dayMs: PACES['8x'] })).toContain('After 9 h ');
  expect(value('If you are away', { dayMs: PACES['1x'] })).toContain('After 24 h ');
  expect(value('If you are away', { dayMs: 8 * 3600 * 1000 })).toContain('After 24 h ');
  expect(value('Speed', { dayMs: 8 * 3600 * 1000 })).toBe('Never changes');
});

test('every term has its own line', () => {
  const html = renderToStaticMarkup(h(GameTerms, { game: game() }));
  expect(html.match(/<dt/g)).toHaveLength(gameTerms(game()).length);
});
