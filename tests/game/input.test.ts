import { viewFor } from '../../src/sim';
import { armyClicked } from '../../src/game/input';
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
