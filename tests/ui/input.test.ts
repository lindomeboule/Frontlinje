import { viewFor } from '../../src/sim';
import { armyClicked } from '../../src/ui/input';
import { sidePanelKey } from '../../src/ui/panels';
import { place, tiny } from '../sim/helpers';

const none = { army: null, province: null };

test('clicking your own army selects it', () => {
  const v = viewFor(tiny(), 0);
  expect(armyClicked(v, none, 0, true)).toEqual({ selection: { army: 0, province: null } });
});

test('clicking an enemy army with your own army selected orders a march to it', () => {
  const g = tiny();
  place(g, 1, 2);
  const v = viewFor(g, 0);
  const sel = { army: 0, province: null };
  expect(armyClicked(v, sel, 1, true)).toEqual({ selection: sel, order: { type: 'move', nation: 0, army: 0, to: 2 } });
});

test('an enemy army on the march is intercepted where it is heading', () => {
  const g = tiny();
  place(g, 1, 2);
  g.armies[1].path = [1];
  const v = viewFor(g, 0);
  expect(armyClicked(v, { army: 0, province: null }, 1, true).order).toEqual({ type: 'move', nation: 0, army: 0, to: 1 });
});

test('clicking an enemy army with nothing selected, or when orders are not allowed, just selects it', () => {
  const g = tiny();
  place(g, 1, 2);
  const v = viewFor(g, 0);
  expect(armyClicked(v, none, 1, true)).toEqual({ selection: { army: 1, province: null } });
  expect(armyClicked(v, { army: 0, province: null }, 1, false)).toEqual({ selection: { army: 1, province: null } });
});

test('clicking an enemy army in the province your army already stands in selects it', () => {
  const g = tiny();
  place(g, 1, 0);
  const v = viewFor(g, 0);
  expect(armyClicked(v, { army: 0, province: null }, 1, true)).toEqual({ selection: { army: 1, province: null } });
});

test('side panel is not rebuilt just because the selected army moved a bit further', () => {
  const g = tiny();
  g.armies[0].path = [1];
  g.armies[0].progressM = 667;
  const sel = { army: 0, province: null };
  const before = sidePanelKey(viewFor(g, 0), sel);
  g.armies[0].progressM = 1334;
  g.tick += 1;
  expect(sidePanelKey(viewFor(g, 0), sel)).toBe(before);
});

test('side panel is rebuilt when the army arrives, shrinks or enters battle', () => {
  const g = tiny();
  g.armies[0].path = [1];
  const sel = { army: 0, province: null };
  const key = () => sidePanelKey(viewFor(g, 0), sel);
  const marching = key();
  place(g, 0, 1);
  const arrived = key();
  expect(arrived).not.toBe(marching);
  g.armies[0].hp.infantry = 20;
  const smaller = key();
  expect(smaller).not.toBe(arrived);
  g.armies[0].inBattle = true;
  expect(key()).not.toBe(smaller);
});

test('side panel is rebuilt when the march shrinks to its last leg (the stop button goes away)', () => {
  const g = tiny();
  g.armies[0].path = [1, 2];
  const sel = { army: 0, province: null };
  const twoLegs = sidePanelKey(viewFor(g, 0), sel);
  g.armies[0].path = [1];
  expect(sidePanelKey(viewFor(g, 0), sel)).not.toBe(twoLegs);
});

// ---- stage 2 ----
import { costText } from '../../src/ui/panels';

test('side panel is rebuilt when a selected province gets a building, starts work, or the stock changes', () => {
  const g = tiny();
  const sel = { army: null, province: 1 };
  const key = () => sidePanelKey(viewFor(g, 0), sel);
  let last = key();
  const changed = () => {
    const now = key();
    const yes = now !== last;
    last = now;
    return yes;
  };
  g.provinces[1].buildings = ['barracks'];
  expect(changed()).toBe(true);
  g.provinces[1].recruiting = { unit: 'infantry', done: 300 };
  expect(changed()).toBe(true);
  g.provinces[1].construction = { building: 'factory', done: 300 };
  expect(changed()).toBe(true);
  g.nations[0].stock.money = 3;
  expect(changed()).toBe(true);
  g.tick += 5;
  expect(changed()).toBe(false);
});

test('a cost is written out in words', () => {
  expect(costText({ wood: 40, money: 60 })).toBe('40 virke, 60 pengar');
  expect(costText({ iron: 30, oil: 30, money: 90 })).toBe('30 järn, 30 olja, 90 pengar');
});
