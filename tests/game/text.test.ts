import { applyOrder, STEPS_PER_DAY, viewFor } from '../../src/sim';
import { armyPoint, calendarDate, costText, describeEvent, hoursLeft, shortDate, stateContext, TERRAIN_NAME } from '../../src/game/text';
import { place, tiny } from '../sim/helpers';
import { unitNamed } from '../../src/game/words';

test('the calendar starts on 1 January 1910 and counts real months', () => {
  expect(calendarDate(0)).toBe('1 January 1910');
  expect(calendarDate(STEPS_PER_DAY - 1)).toBe('1 January 1910');
  expect(calendarDate(STEPS_PER_DAY * 31)).toBe('1 February 1910');
  expect(calendarDate(STEPS_PER_DAY * 365)).toBe('1 January 1911');
});

test('a cost is written out in words', () => {
  expect(costText({ wood: 40, money: 60 })).toBe('40 timber, 60 money');
  expect(costText({ iron: 30, oil: 30, money: 90 })).toBe('30 iron, 30 oil, 90 money');
});

test('an army standing still is drawn on its province; a marching one part of the way along the road', () => {
  const g = tiny();
  place(g, 0, 0);
  expect(armyPoint(viewFor(g, 0), viewFor(g, 0).armies[0])).toEqual([0, 0]);
  g.armies[0].path = [1];
  g.armies[0].progressM = 15000; // half of the 30 km road
  const v = viewFor(g, 0);
  expect(armyPoint(v, v.armies.find((a) => a.id === 0)!)).toEqual([15, 0]);
});

test('what the treasury is fed by: the provinces money before tax, and the wars being fought', () => {
  const g = tiny(); // two provinces at morale 80, at war with nation 1
  expect(stateContext(viewFor(g, 0))).toEqual({ baseMoney: 16, wars: 1, starving: false });
  g.relations = ['peace'];
  expect(stateContext(viewFor(g, 0)).wars).toBe(0);
});

test('hours of marching left and events in words still work', () => {
  const g = tiny();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  const v = viewFor(g, 0);
  expect(hoursLeft(v, v.armies.find((a) => a.id === 0)!)).toBe(8);
  expect(describeEvent(v, { tick: 0, type: 'warDeclared', nation: 1, target: 0 })).toBe('Ett declared war on you.');
});

test('the chronicle keeps news about the player and its neighbours, and leaves out far-away quarrels', async () => {
  const { concernsMe, nearbyNations } = await import('../../src/game/text');
  const g = tiny();
  g.nations.push({ ...g.nations[1], id: 2, name: 'Two', capital: 3, stock: { ...g.nations[1].stock }, statecraft: { ...g.nations[1].statecraft } });
  g.nations.push({ ...g.nations[1], id: 3, name: 'Three', capital: 3, stock: { ...g.nations[1].stock }, statecraft: { ...g.nations[1].statecraft } });
  const v = viewFor(g, 0);
  const near = nearbyNations(v); // nation 1 owns province 2, next to the player's province 1
  expect([...near]).toEqual([1]);
  expect(concernsMe(v, { tick: 0, type: 'warDeclared', nation: 2, target: 0 }, near)).toBe(true);
  expect(concernsMe(v, { tick: 0, type: 'warDeclared', nation: 1, target: 3 }, near)).toBe(true);
  expect(concernsMe(v, { tick: 0, type: 'warDeclared', nation: 2, target: 3 }, near)).toBe(false);
  expect(concernsMe(v, { tick: 0, type: 'eliminated', nation: 3 }, near)).toBe(false);
  expect(concernsMe(v, { tick: 0, type: 'victory', nation: 3, allies: [] }, near)).toBe(true);
});

test('the short date for the phone top bar cuts the month to three letters', () => {
  expect(shortDate(calendarDate(0))).toBe('1 Jan 1910');
  expect(shortDate(calendarDate(STEPS_PER_DAY * 31 * 4))).toBe('5 May 1910');
  expect(shortDate('12 September 1910')).toBe('12 Sep 1910');
});

test('terrain names are English', () => {
  expect(TERRAIN_NAME).toEqual({ plain: 'Plain', forest: 'Forest', mountain: 'Mountain', coast: 'Coast' });
});

test('news reads right for "you", titled nations, plurals and the starving army', () => {
  const g = tiny();
  g.nations[1].name = 'Kingdom of Westwick';
  g.nations[1].capital = 3;
  const v = viewFor(g, 0);
  const e = (x: object) => describeEvent(v, { tick: 0, ...x } as never);
  expect(e({ type: 'warDeclared', nation: 1, target: 0 })).toBe('The Kingdom of Westwick declared war on you.');
  expect(e({ type: 'warDeclared', nation: 0, target: 1 })).toBe('You declared war on the Kingdom of Westwick.');
  expect(e({ type: 'starving', nation: 0, deserted: 1 })).toBe('Food has run out! 1 unit deserted, and morale is falling across the country.');
  expect(e({ type: 'starving', nation: 0, deserted: 3 })).toBe('Food has run out! 3 units deserted, and morale is falling across the country.');
  expect(e({ type: 'starving', nation: 1, deserted: 3 })).toBeNull();
  expect(e({ type: 'victory', nation: 0, allies: [1] })).toBe('You have won together with the Kingdom of Westwick!');
  expect(e({ type: 'victory', nation: 1, allies: [0] })).toBe('You have won together with the Kingdom of Westwick!');
  expect(e({ type: 'victory', nation: 1, allies: [] })).toBe('The Kingdom of Westwick has won.');
  expect(e({ type: 'eliminated', nation: 0 })).toBe('You have been eliminated.');
  expect(e({ type: 'eliminated', nation: 1 })).toBe('The Kingdom of Westwick has been eliminated.');
  expect(e({ type: 'treatyBroken', nation: 1, target: 0, kind: 'alliance' })).toBe('The Kingdom of Westwick broke off an alliance with you.');
  expect(e({ type: 'proposed', nation: 1, target: 0, kind: 'passage' })).toBe('The Kingdom of Westwick proposes right of passage.');
  expect(e({ type: 'rejected', nation: 1, target: 0, kind: 'peace' })).toBe('The Kingdom of Westwick turned down your proposal of peace.');
  expect(e({ type: 'treaty', nation: 1, target: 0, kind: 'trade' })).toBe('The Kingdom of Westwick accepted your trade.');
  expect(e({ type: 'battle', province: 0, nations: [0, 1] })).toMatch(/^Battle in .+ between you and the Kingdom of Westwick\.$/);
  expect(e({ type: 'built', province: 0, building: 'barracks' })).toMatch(/^Barracks finished in /);
});

test('a list of three nations reads "A, B and C"', () => {
  const g = tiny();
  g.nations[1].name = 'Kingdom of Westwick';
  g.nations[1].capital = 3;
  const v = viewFor(g, 0);
  const text = describeEvent(v, { tick: 0, type: 'battle', province: 0, nations: [0, 1, 0] } as never);
  expect(text).toMatch(/between you, the Kingdom of Westwick and you\.$/);
});

test('unit names take their plural', () => {
  expect(unitNamed('armored', 1)).toBe('1 armoured car');
  expect(unitNamed('armored', 3)).toBe('3 armoured cars');
  expect(unitNamed('infantry', 40)).toBe('40 infantry');
});
