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
  expect(value('A game day')).toBe('4 h');
  expect(value('The whole game')).toBe('At most about 13 days');
  expect(value('To win')).toBe('650 points, or 1250 with your allies');
  expect(value('Who can join')).toBe('Anyone, until day 20');
  expect(value('Who can join', { open: false })).toContain('the link');
  expect(value('Peace at the start')).toContain('None');
  expect(value('Peace at the start', { peace: 2 })).toContain('Until day 3 ');
  expect(value('Memberships', { fair: true })).toContain('the same for everyone');
});

test('the time one may be away follows the speed, and is never more than a day and a night', () => {
  expect(value('If you are away', { dayMs: PACES['8x'] })).toContain('After 12 h ');
  expect(value('If you are away', { dayMs: PACES['1x'] })).toContain('After 24 h ');
  expect(value('If you are away', { dayMs: 16 * 3600 * 1000 })).toContain('After 24 h ');
  expect(value('Speed', { dayMs: 3600 * 1000 })).toBe('Never changes');
});

test('every term has its own line', () => {
  const html = renderToStaticMarkup(h(GameTerms, { game: game() }));
  expect(html.match(/<dt/g)).toHaveLength(gameTerms(game()).length);
});

test('secret missions and the event of the day are named only in games that have them', () => {
  expect(gameTerms(game()).some((t) => t.name === 'Secret missions')).toBe(false);
  expect(value('Secret missions', { cards: true })).toBe('One each, worth 75 points');
});

test('a game between teams tells how many, and what they need together', () => {
  expect(value('Teams', { teams: 2 })).toBe('2 against 2, and no other alliances');
  expect(value('To win', { teams: 3 })).toBe('1875 points together in the team');
  expect(gameTerms(game({ teams: 2 })).some((t) => t.name === 'Allies')).toBe(false);
  expect(value("The leader's land", { bounty: true })).toBe('From day 10: 5 points a province, at most 75');
});
