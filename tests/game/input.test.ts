import { viewFor } from '../../src/sim';
import { setRelation } from '../../src/sim/relations';
import { marchToArmy } from '../../src/game/input';
import { newsLines } from '../../src/game/ui/Inbox';
import { wholeCountry } from '../../src/game/ui/WholeCountry';
import type { CountryInfo } from '../../src/game/ui/CountryPanel';
import { noUnits } from '../../src/sim/types';
import { place, tiny } from '../sim/helpers';

const none = { army: null, province: null }, mine = { army: 0, province: null };
const move = (to: number) => ({ type: 'move', nation: 0, army: 0, to });

test('an order aimed at an enemy army marches to where it is, or is heading', () => {
  const g = tiny();
  place(g, 1, 2);
  expect(marchToArmy(viewFor(g, 0), mine, 1, true)).toEqual(move(2));
  g.armies[1].path = [1];
  expect(marchToArmy(viewFor(g, 0), mine, 1, true)).toEqual(move(1));
});

test('aimed at an own army it joins it, and at one at peace it is the order that asks', () => {
  const g = tiny();
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 20 }, at: 1, path: [], progressM: 0, inBattle: false });
  expect(marchToArmy(viewFor(g, 0), mine, 2, true)).toEqual(move(1));
  setRelation(g, 0, 1, 'peace');
  place(g, 1, 2);
  expect(marchToArmy(viewFor(g, 0), mine, 1, true)).toEqual(move(2));
});

test('nobody is sent without an own free army chosen, without leave to order, or to the place it stands at', () => {
  const g = tiny();
  place(g, 1, 2);
  const v = viewFor(g, 0);
  expect(marchToArmy(v, none, 1, true)).toBeNull();
  expect(marchToArmy(v, mine, 0, true)).toBeNull();
  expect(marchToArmy(v, mine, 1, false)).toBeNull();
  place(g, 1, 0);
  expect(marchToArmy(viewFor(g, 0), mine, 1, true)).toBeNull();
});

test('the news has the latest first, and leaves out what is not known', () => {
  const g = tiny();
  g.events = [{ tick: 0, type: 'warDeclared', nation: 1, target: 0 }, { tick: 3, type: 'warDeclared', nation: 0, target: 1 }];
  const news = newsLines(viewFor(g, 0));
  expect(news.map((l) => l.text)).toEqual(['You declared war on Ett.', 'Ett declared war on you.']);
  g.events = [];
  expect(newsLines(viewFor(g, 0))).toEqual([]);
});

test('the whole country leaves out the place, and shows the way to the capital', () => {
  const w = wholeCountry({ name: 'Noll', place: 'P0', province: 'x', signs: 'y' } as unknown as CountryInfo, 'P0', () => {});
  expect(w).toMatchObject({ name: 'Noll', place: undefined, province: undefined, signs: undefined });
  expect(w.home).toBeTruthy();
});
