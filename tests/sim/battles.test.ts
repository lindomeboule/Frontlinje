import { deserialize, serialize } from '../../src/app/save';
import { applyOrder, step, viewFor, type GameEvent, type GameState } from '../../src/sim';
import { MATCH_RULES, SOLO_RULES, STEPS_PER_DAY } from '../../src/sim/balance';
import { levyStep } from '../../src/sim/levy';
import { dailyNeeds, dailyPay } from '../../src/sim/upkeep';
import { place, tiny } from './helpers';

const walk = (g: GameState, steps: number) => { for (let i = 0; i < steps; i++) step(g); };
const reports = (g: GameState) => g.events.filter((e): e is Extract<GameEvent, { type: 'report' }> => e.type === 'report');
/** nation 0 attacks province 2 with `mine` infantry against `theirs` */
const attack = (mine: number, theirs: number) => {
  const g = tiny();
  g.rules = { ...g.rules, retreat: true };
  g.armies[0].hp.infantry = mine * 10;
  g.armies[1].hp.infantry = theirs * 10;
  place(g, 0, 2);
  place(g, 1, 2);
  return g;
};

test('a battle that is over is told with what each side brought and lost, who won and why', () => {
  const g = attack(40, 5);
  g.provinces[2].buildings = ['fortress'];
  g.armies[0].xp = { infantry: 600 };
  walk(g, 80);
  const [r, ...more] = reports(g);
  expect(more).toEqual([]);
  expect(r).toMatchObject({ province: 2, place: 'province', won: [0] });
  const side = (n: number) => r.sides.find((s) => s.nation === n)!;
  expect(side(0).brought).toEqual({ infantry: 40 });
  expect(side(1)).toMatchObject({ brought: { infantry: 5 }, lost: { infantry: 5 } });
  expect(side(0).lost.infantry ?? 0).toBe(40 - Math.ceil(g.armies[0].hp.infantry / 10));
  expect(r.causes).toContainEqual({ what: 'fortress', nation: 1, value: 40 });
  expect(r.causes).toContainEqual({ what: 'stars', nation: 0, value: 10 });
  expect(g.battles).toBeUndefined();
});

test('only those who fought it are told, and it is saved with the game', () => {
  const g = attack(40, 30);
  walk(g, 7);
  expect(g.battles).toHaveLength(1);
  expect(deserialize(serialize(g))).toEqual(g);
  walk(g, 300);
  expect(reports(g).length).toBeGreaterThan(0);
  expect(deserialize(serialize(g))).toEqual(g);
  expect(viewFor(g, 0).events.some((e) => e.type === 'report')).toBe(true);
});

test('an army retreats to its own land, loses a tenth, and takes no orders until it is there', () => {
  const g = attack(40, 40);
  expect(applyOrder(g, { type: 'retreat', nation: 0, army: 0 }).ok).toBe(false); // no battle yet
  walk(g, 1);
  expect(viewFor(g, 0).armies.find((a) => a.id === 0)!.retreat).toBe(1);
  const before = g.armies[0].hp.infantry;
  expect(applyOrder(g, { type: 'retreat', nation: 0, army: 0 })).toEqual({ ok: true });
  expect(g.armies[0].hp.infantry).toBe(before - Math.ceil(before / 10));
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 }).ok).toBe(false);
  walk(g, 1);
  const [r] = reports(g);
  expect(r.won).toEqual([1]);
  expect(r.sides.find((s) => s.nation === 0)!.away).toBeGreaterThan(20);
  walk(g, 60);
  expect(g.armies.find((a) => a.id === 0)).toMatchObject({ at: 1, path: [], inBattle: false });
  expect(g.armies.find((a) => a.id === 0)!.retreating).toBeUndefined();
});

test('without friendly land beside it there is no way out, and older games have no retreat', () => {
  const g = attack(40, 40);
  for (const p of g.provinces) if (p.id !== 0) p.owner = 1;
  walk(g, 1);
  expect(applyOrder(g, { type: 'retreat', nation: 0, army: 0 }).ok).toBe(false);
  const old = attack(40, 40);
  delete old.rules.retreat;
  walk(old, 1);
  expect(viewFor(old, 0).armies.find((a) => a.id === 0)!.retreat).toBeUndefined();
  expect(applyOrder(old, { type: 'retreat', nation: 0, army: 0 }).ok).toBe(false);
});

test('new troops march to where they gather and join the army there', () => {
  const g = tiny();
  g.relations = ['peace'];
  g.provinces[0].buildings = ['barracks'];
  place(g, 0, 1);
  const units = g.armies[0].hp.infantry;
  expect(applyOrder(g, { type: 'rally', nation: 0, province: 0, to: 2 }).ok).toBe(false); // not its land
  expect(applyOrder(g, { type: 'rally', nation: 0, province: 0, to: 1 })).toEqual({ ok: true });
  applyOrder(g, { type: 'recruit', nation: 0, province: 0, unit: 'infantry' });
  walk(g, 146);
  expect(g.armies.find((a) => a.rallying)).toMatchObject({ at: 0, path: [1] });
  walk(g, 60);
  expect(g.armies.filter((a) => a.owner === 0)).toHaveLength(1);
  expect(g.armies[0].hp.infantry).toBe(units + 10);
  expect(viewFor(g, 1).provinces[0].rally).toBeUndefined();
  expect(applyOrder(g, { type: 'rally', nation: 0, province: 0, to: null })).toEqual({ ok: true });
  expect(g.provinces[0].rally).toBeUndefined();
});

test('with a levy every province raises one infantry a day, not all at once, and infantry costs nothing', () => {
  const g = tiny();
  g.relations = ['peace'];
  g.rules = { ...g.rules, levy: true };
  const before = g.armies.reduce((n, a) => n + a.hp.infantry, 0);
  walk(g, STEPS_PER_DAY);
  expect(g.armies.reduce((n, a) => n + a.hp.infantry, 0)).toBe(before + 40);
  expect(dailyPay(g)[0]).toBe(0);
  expect(dailyNeeds(g)[0].food).toBe(0);
  const times = Array.from({ length: 300 }, (_, p) => levyStep(7, p, 3));
  expect(new Set(times).size).toBeGreaterThan(100);
  expect(levyStep(7, 5, 3)).not.toBe(levyStep(7, 5, 4));
});

test('new games have a retreat and a levy', () => {
  for (const r of [MATCH_RULES, SOLO_RULES]) expect(r).toMatchObject({ retreat: true, levy: true });
});
