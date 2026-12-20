import { applyOrder, STEPS_PER_DAY, viewFor } from '../../src/sim';
import { armyPoint, calendarDate, costText, describeEvent, hoursLeft, stateContext } from '../../src/game/text';
import { place, tiny } from '../sim/helpers';

test('the calendar starts on 1 January 1910 and counts real months', () => {
  expect(calendarDate(0)).toBe('1 januari 1910');
  expect(calendarDate(STEPS_PER_DAY - 1)).toBe('1 januari 1910');
  expect(calendarDate(STEPS_PER_DAY * 31)).toBe('1 februari 1910');
  expect(calendarDate(STEPS_PER_DAY * 365)).toBe('1 januari 1911');
});

test('a cost is written out in words', () => {
  expect(costText({ wood: 40, money: 60 })).toBe('40 virke, 60 pengar');
  expect(costText({ iron: 30, oil: 30, money: 90 })).toBe('30 järn, 30 olja, 90 pengar');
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
  expect(describeEvent(v, { tick: 0, type: 'warDeclared', nation: 1, target: 0 })).toBe('Ett förklarade krig mot dig.');
});

test('the chronicle keeps news about the player and its neighbours, and leaves out far-away quarrels', async () => {
  const { concernsMe, nearbyNations } = await import('../../src/game/text');
  const g = tiny();
  g.nations.push({ ...g.nations[1], id: 2, name: 'Två', capital: 3, stock: { ...g.nations[1].stock }, statecraft: { ...g.nations[1].statecraft } });
  g.nations.push({ ...g.nations[1], id: 3, name: 'Tre', capital: 3, stock: { ...g.nations[1].stock }, statecraft: { ...g.nations[1].statecraft } });
  const v = viewFor(g, 0);
  const near = nearbyNations(v); // nation 1 owns province 2, next to the player's province 1
  expect([...near]).toEqual([1]);
  expect(concernsMe(v, { tick: 0, type: 'warDeclared', nation: 2, target: 0 }, near)).toBe(true);
  expect(concernsMe(v, { tick: 0, type: 'warDeclared', nation: 1, target: 3 }, near)).toBe(true);
  expect(concernsMe(v, { tick: 0, type: 'warDeclared', nation: 2, target: 3 }, near)).toBe(false);
  expect(concernsMe(v, { tick: 0, type: 'eliminated', nation: 3 }, near)).toBe(false);
  expect(concernsMe(v, { tick: 0, type: 'victory', nation: 3, allies: [] }, near)).toBe(true);
});
