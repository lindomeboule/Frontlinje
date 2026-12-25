import { runningOut } from '../../src/game/goods';
import { guideFor } from '../../src/game/guide';
import { lowText } from '../../src/game/ui/LowStores';
import { viewFor } from '../../src/sim';
import { noUnits } from '../../src/sim/types';
import { tiny } from '../sim/helpers';

const none = { army: null, province: null }, view = (f: (g: ReturnType<typeof tiny>) => void = () => {}) => { const g = tiny(); f(g); return viewFor(g, 0); };

test('building and recruiting begin at the capital on the map, and go on in its file', () => {
  const v = view();
  for (const [step, first] of [['build', 'Build'], ['recruit', 'Recruit']] as const) {
    expect(guideFor(step, v, none, false).map).toEqual({ province: 0, land: true, text: 'Click your capital' });
    expect(guideFor(step, v, none, true).map?.text).toBe('Tap your capital');
    expect(guideFor(step, v, { army: null, province: 2 }, false).map).toBeDefined(); // another's land is not the place
    expect(guideFor(step, v, { army: null, province: 1 }, false)).toMatchObject({ ring: { targets: expect.arrayContaining([`[aria-label^="${first}: "]`]) } });
  }
  // a capital that is lost is not pointed at
  expect(guideFor('build', view((g) => (g.provinces[0].owner = 1)), none, false)).toEqual({});
});

test('a march is shown from the army to the land beside it, in the words of the machine', () => {
  const v = view(), chosen = { army: 0, province: null };
  expect(guideFor('march', v, none, false)).toEqual({ map: { army: 0, text: 'Click your army' } });
  expect(guideFor('march', v, chosen, false)).toEqual({ map: { province: 1, text: 'Right-click here' } });
  expect(guideFor('march', v, chosen, true)).toEqual({ ring: { targets: ['[data-guide=move]'], text: 'Press Move' }, map: { province: 1, text: 'Then tap here' } });
  expect(guideFor('march', view((g) => (g.armies = g.armies.filter((a) => a.owner === 1))), none, false)).toEqual({});
  expect(guideFor(null, v, none, false)).toEqual({});
});

test('what runs out within three days is warned of, the first to go first', () => {
  const need = (stock: { food: number; money: number }, more: object = {}) => {
    const v = view((g) => {
      g.armies[0].hp = { ...noUnits(), infantry: 2000 };
      for (const p of g.provinces) p.resource = 'coal';
      Object.assign(g.nations[0].stock, stock);
    });
    return runningOut({ ...v, ...more });
  };
  const v = view((g) => (g.armies[0].hp = { ...noUnits(), infantry: 2000 })), a = v.needs.food, loss = -need({ food: 0, money: 0 }, { income: { ...v.income, money: -100 } }).length;
  expect(a).toBeGreaterThan(0);
  expect(loss).toBeLessThan(0);
  expect(need({ food: a * 2, money: 50000 })).toEqual([{ good: 'food', days: 2, hours: 48 }]);
  expect(need({ food: a * 4, money: 50000 })).toEqual([]);
  expect(need({ food: a * 2, money: 0 }, { income: { food: 0, wood: 0, iron: 0, coal: 0, oil: 0, money: -100 } })[0]).toMatchObject({ good: 'money', days: 0 });
  // food that is bought by itself needs no warning while there is money for it
  expect(need({ food: 0, money: 50000 }, { autoFood: true })).toEqual([]);
  // told in real time, a day being four hours
  expect([lowText({ good: 'food', days: 2, hours: 48 }), lowText({ good: 'money', days: 0, hours: 12 }), lowText({ good: 'food', days: 0, hours: 0 })]).toEqual(['Food runs out in 8 h', 'Money runs out in 2 h', 'Food has run out']);
});
