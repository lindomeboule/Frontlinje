import { readFileSync } from 'node:fs';
import {
  armyTitle, pillLabel, sizesText, playAs, endBody, endTitle, matchOverText, provinceHint, provincesToChoose, relationText, savedGameText, CLICK_TO_MARCH,
} from '../../src/game/screenText';
import { CLOSED_TEXT, CREATE, JOIN, NEED_TWO, playPath, takenText } from '../../src/game/lobby/text';
import { parseRoute } from '../../src/net/routes';
import { SHEET, TAB_LABEL, postBadgeLabel, speedLabel } from '../../src/game/mobile/text';

test('an army marker says whose army it is and how many units', () => {
  expect(armyTitle(true, 'Sweden', 1)).toBe('Your army: 1 unit');
  expect(armyTitle(false, 'France', 12)).toBe('France: 12 units');
  expect(armyTitle(false, undefined, 2)).toBe('Unknown country: 2 units');
});

test('a distant army is described by its size band, never by a number', () => {
  expect(armyTitle(false, 'France', undefined, 'small')).toBe('France: a small army');
  expect(armyTitle(false, 'France', undefined, 'large')).toBe('France: a large army');
  expect(pillLabel(undefined, 'small')).toBe('S');
  expect(pillLabel(undefined, 'medium')).toBe('M');
  expect(pillLabel(undefined, 'large')).toBe('L');
  expect(pillLabel(7)).toBe('7');
  expect(sizesText([undefined, undefined, 20], ['small', 'large', undefined])).toBe('1 small, 2 large');
});

test('a province hover line puts the relation first, then terrain and resource', () => {
  expect(relationText(true, undefined)).toBe('Your country');
  expect(relationText(false, 'war')).toBe('At war with you');
  expect(relationText(false, 'alliance')).toBe('Allied');
  expect(relationText(false, 'peace')).toBeNull();
  expect(provinceHint(null, 'Plain', 'food')).toBe('Plain · food');
  expect(provinceHint('Allied', 'Forest', 'timber')).toBe('Allied · Forest · timber');
  expect(CLICK_TO_MARCH).toBe('Click to march here.');
});

test('province counts agree in number', () => {
  expect(provincesToChoose(1)).toBe('1 province · click to choose');
  expect(provincesToChoose(5)).toBe('5 provinces · click to choose');
});

test('the end dialog names a titled nation with "the"', () => {
  expect(endTitle('out')).toBe('You are out of the game');
  expect(endTitle('won')).toBe('Victory!');
  expect(endTitle('lost', 'France')).toBe('France has won');
  expect(endTitle('lost', 'Kingdom of Westwick')).toBe('The Kingdom of Westwick has won');
  expect(endBody(null, [], 0)).toBe('Your country is no more.');
  expect(endBody({ name: 'Poland' }, [], 812)).toBe('Poland has reached 812 points.');
  expect(endBody({ name: 'United Kingdom' }, [], 800)).toBe('The United Kingdom has reached 800 points.');
  expect(endBody({ name: 'Tanzania' }, ['Kenya', 'Uganda'], 1530)).toBe('Tanzania and its allies Kenya and Uganda have reached 1530 points together.');
  expect(endBody({ name: 'Tanzania' }, ['Kenya'], 1500)).toBe('Tanzania and its ally Kenya have reached 1500 points together.');
});

test('the match-over ribbon has one winner, several, or none', () => {
  expect(matchOverText([])).toBe('The match is over – nobody wins');
  expect(matchOverText(['France'])).toBe('The match is over – France wins');
  expect(matchOverText(['France', 'Italy'])).toBe('The match is over – France and Italy win');
  expect(matchOverText(['France', 'Italy', 'Spain'])).toBe('The match is over – France, Italy and Spain win');
  expect(matchOverText(['Kingdom of Westwick'])).toBe('The match is over – the Kingdom of Westwick wins');
});

test('the start screen offers to continue a saved game', () => {
  expect(savedGameText('Sweden', '12 September 1910')).toBe('Continue as Sweden (12 September 1910)');
});

test('the lobby tells a closed match as the server does', () => {
  const server = readFileSync('server/match.ts', 'utf8');
  expect(server).toContain(`'${CLOSED_TEXT}'`);
  expect(CLOSED_TEXT).toBe('The match is not taking more players.');
});

test('the link to a match already joined is the English play path, which the router knows', () => {
  expect(playPath('AB12')).toBe('/m/AB12/play');
  expect(parseRoute(playPath('AB12'), '')).toEqual({ kind: 'play', code: 'AB12', key: null });
});

test('the waiting room lists taken countries and counts players', () => {
  expect(takenText([])).toBe('Countries taken: none. The computer leads the rest.');
  expect(takenText(['Sweden', 'Norway'])).toBe('Countries taken: Sweden and Norway. The computer leads the rest.');
  expect(takenText(['Sweden', 'United Kingdom', 'USA'])).toBe('Countries taken: Sweden, the United Kingdom and the USA. The computer leads the rest.');
  expect(NEED_TWO).toBe('At least two players are needed. Send the invitation link to a friend.');
});

test('the phone shell copy is exactly the agreed words', () => {
  expect(TAB_LABEL).toEqual({ map: 'Map', armies: 'Armies', realm: 'Realm', paper: 'Paper', post: 'Post' });
  expect(SHEET.chooseTarget).toBe('Choose target');
  expect(SHEET.march).toBe('March');
  expect(SHEET.cancel).toBe('Cancel');
  expect(SHEET.close).toBe('Close');
  expect(SHEET.myCountry).toBe('My country');
  expect(SHEET.army).toBe('Army');
  expect(postBadgeLabel(3)).toBe('3 waiting');
  expect(speedLabel(2)).toBe('Speed 2×, tap to change');
});

test('the top bar names its values like the desktop bar', () => {
  expect(SHEET.money).toBe('Money');
  expect(SHEET.stability).toBe('Stability');
  expect(SHEET.influence).toBe('Influence');
});

test('buttons and lists give titled and "the" nations their article', () => {
  expect(playAs('Sweden')).toBe('Play as Sweden');
  expect(playAs('United Kingdom')).toBe('Play as the United Kingdom');
  expect(playAs('USA')).toBe('Play as the USA');
  expect(savedGameText('USA', '2 May 1910')).toBe('Continue as the USA (2 May 1910)');
  expect(savedGameText('Sweden', '2 May 1910')).toBe('Continue as Sweden (2 May 1910)');
  expect(CREATE.button('United Arab Emirates')).toBe('Create match as the United Arab Emirates');
  expect(CREATE.button('Sweden')).toBe('Create match as Sweden');
  expect(JOIN.button('United Kingdom')).toBe('Join as the United Kingdom');
  expect(JOIN.button('Sweden')).toBe('Join as Sweden');
  expect(JOIN.inMatch([{ name: 'Ann', nation: 'USA' }])).toBe('In the match: Ann (the USA)');
  expect(JOIN.inMatch([{ name: 'Ann', nation: 'USA' }, { name: 'Bo', nation: 'Sweden' }])).toBe('In the match: Ann (the USA) and Bo (Sweden)');
});
