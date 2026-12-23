import { extrasOf } from '../../src/game/extras';
import { provinceMarks } from '../../src/game/map/marks';
import { viewFor } from '../../src/sim';
import { tiny } from '../sim/helpers';

const NONE = { goods: 100, money: 100 };
test('a plain province gives nothing extra', () => expect(extrasOf({ buildings: ['barracks'], resource: 'food' }, 0, 0, NONE)).toEqual([]));
test('every cause is named with what it adds to', () => {
  const list = extrasOf({ buildings: ['works', 'factory', 'trade'], levels: { works: 2 }, resource: 'iron' }, 27, 4, { goods: 50, money: 50 });
  expect(list.map((x) => `${x.from} ${x.percent} ${x.of}`)).toEqual([
    'Iron mine 50 iron', 'Factory here 50 iron', 'All your factories 4 iron', 'Whole region 27 iron and money', 'Trading house 50 money', 'Today -50 iron and money',
  ]);
});
test('the map says what the player\'s own provinces give a day, and nothing of others', () => {
  const g = tiny(), v = viewFor(g, 0), marks = provinceMarks(v);
  expect(marks[0].perDay! + marks[1].perDay!).toBe(v.income.food);
  expect(marks[2].perDay).toBeUndefined();
});
