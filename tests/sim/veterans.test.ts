import { deserialize, serialize } from '../../src/app/save';
import { applyOrder, rankOf, rankPercent, step, viewFor, winsToNext, XP_WIN, type GameState } from '../../src/sim';
import { ENTRENCH_STEPS, STEPS_PER_DAY } from '../../src/sim/balance';
import { armyStrength } from '../../src/sim/combat';
import { place, tiny } from './helpers';

const walk = (g: GameState, steps: number) => { for (let i = 0; i < steps; i++) step(g); };
const calm = () => { const g = tiny(); g.relations = ['alliance']; return g; };

test('stars come at two, five, ten and fifteen won battles', () => {
  expect([0, 199, 200, 499, 500, 1000, 1500, 2000].map(rankOf)).toEqual([0, 0, 1, 1, 2, 3, 4, 4]);
  expect([undefined, 200, 500, 1000, 1500].map(rankPercent)).toEqual([0, 5, 10, 15, 20]);
  expect([undefined, 150, 200, 1000, 1500].map(winsToNext)).toEqual([2, 1, 3, 5, null]);
});

test('a veteran army fights harder by its rank', () => {
  const g = tiny(), a = g.armies[0];
  a.hp.infantry = 1000;
  const battle = { province: 2, inProvince: true, armies: [a, g.armies[1]] };
  const plain = armyStrength(g, battle, a, false);
  a.xp = { infantry: 1000 };
  expect(armyStrength(g, battle, a, false)).toBe(Math.floor((plain * 115) / 100));
  a.xp = { cavalry: 1500 }; // of a kind that is not there
  expect(armyStrength(g, battle, a, false)).toBe(plain);
});

test('a battle won against a worthy enemy teaches, one against a handful does not', () => {
  for (const [enemy, xp] of [[100, XP_WIN], [10, undefined]] as const) {
    const g = tiny();
    g.armies[0].hp.infantry = 1000;
    g.armies[1].hp.infantry = enemy === 100 ? 300 : 10;
    place(g, 0, 3);
    walk(g, 200);
    expect(g.armies.map((a) => a.id)).toEqual([0]);
    expect(g.armies[0].xp?.infantry).toBe(xp);
    expect(g.armies[0].met).toBeUndefined();
  }
});

test('long service in the field leads to the first rank and no further; standing at home teaches nothing', () => {
  const g = calm();
  place(g, 0, 2); // on the ally's land
  walk(g, STEPS_PER_DAY * 25);
  expect(g.armies[0].xp).toEqual({ infantry: 200 });
  expect(g.armies[1].xp).toBeUndefined();
});

test('recruits and other armies thin the experience out, and a split keeps it', () => {
  const g = calm(), a = g.armies[0];
  a.xp = { infantry: 600 };
  g.provinces[0].buildings = ['barracks'];
  applyOrder(g, { type: 'recruit', nation: 0, province: 0, unit: 'infantry' });
  walk(g, 144);
  expect(a.xp).toEqual({ infantry: 500 }); // five units with 600, one with none
  applyOrder(g, { type: 'split', nation: 0, army: 0, units: { infantry: 3 } });
  const b = g.armies.at(-1)!;
  expect([a.xp, b.xp]).toEqual([{ infantry: 500 }, { infantry: 500 }]);
  b.xp = { infantry: 100 };
  applyOrder(g, { type: 'merge', nation: 0, army: b.id, into: 0 });
  expect(a.xp).toEqual({ infantry: 300 });
});

test('each kind of unit has its own experience: others that join do not thin it out', () => {
  const g = calm(), a = g.armies[0];
  a.xp = { infantry: 600 };
  g.armies.push({ id: 9, owner: 0, hp: { ...a.hp, infantry: 0, cavalry: 60 }, at: 0, path: [], progressM: 0, inBattle: false, xp: { cavalry: 1500 } });
  g.nextArmyId = 10;
  expect(applyOrder(g, { type: 'merge', nation: 0, army: 9, into: 0 })).toEqual({ ok: true });
  expect(a.xp).toEqual({ infantry: 600, cavalry: 1500 });
  expect(viewFor(g, 0).armies.find((x) => x.id === 0)!.xp).toEqual({ infantry: 600, cavalry: 1500 });
});

test('a save where the army had one experience for all gives it to each kind it has', () => {
  const g = tiny(), old = JSON.parse(serialize(g));
  old.armies[0].xp = 1000;
  expect(deserialize(JSON.stringify(old)).armies[0].xp).toEqual({ infantry: 1000 });
});

test('any army digs in after half a day, takes less damage, and loses its cover when it moves', () => {
  const loss = (dug: boolean) => {
    const g = tiny();
    for (const a of g.armies) a.hp.infantry = 2000;
    place(g, 0, 3);
    if (dug) g.armies[0].dugIn = true;
    step(g);
    return 2000 - g.armies[0].hp.infantry;
  };
  expect(loss(true)).toBe(Math.floor(loss(false) * 0.85));
  const g = calm(), a = g.armies[0];
  expect(applyOrder(g, { type: 'entrench', nation: 0, army: 0 })).toEqual({ ok: true });
  walk(g, ENTRENCH_STEPS - 1);
  expect(a.dugIn).toBeUndefined();
  walk(g, 1);
  expect(a.dugIn).toBe(true);
  expect(applyOrder(g, { type: 'entrench', nation: 0, army: 0 }).ok).toBe(false);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  walk(g, 1);
  expect(a.dugIn).toBeUndefined();
});

test('a forced march is half as fast again and costs five percent for a full day of it', () => {
  const steps = (forced: boolean) => {
    const g = calm(), a = g.armies[0];
    if (forced) applyOrder(g, { type: 'pace', nation: 0, army: 0, forced: true });
    applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 });
    let n = 0;
    while (a.path.length) { step(g); n++; }
    return { n, hp: a.hp.infantry };
  };
  const usual = steps(false), forced = steps(true);
  expect(forced.n / usual.n).toBeCloseTo(2 / 3, 1);
  expect(usual.hp).toBe(50);
  const g = calm(), a = g.armies[0];
  Object.assign(a, { forced: true, forcedSteps: STEPS_PER_DAY / 4 - 1, path: [1] });
  a.hp.tank = 1;
  step(g);
  expect(a.hp).toMatchObject({ infantry: 47, tank: 1 });
  expect(a.forcedSteps).toBeUndefined();
  applyOrder(g, { type: 'pace', nation: 0, army: 0, forced: false });
  expect(a.forced).toBeUndefined();
});

test('it is all saved; an enemy near sees rank and cover but not the pace', () => {
  const g = tiny();
  Object.assign(g.armies[0], { xp: { infantry: 500 }, dugIn: true, forced: true, forcedSteps: 3 });
  expect(deserialize(serialize(g))).toEqual(g);
  place(g, 0, 2);
  const seen = viewFor(g, 1).armies.find((a) => a.id === 0)!;
  expect(seen).toMatchObject({ xp: { infantry: 500 }, dugIn: true });
  expect(seen.forced).toBeUndefined();
});
