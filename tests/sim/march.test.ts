import { deserialize, serialize } from '../../src/app/save';
import { applyOrder, isHolding, step, viewFor, type GameState } from '../../src/sim';
import { place, tiny } from './helpers';

const move = (g: GameState, army: number, to: number, stop?: { towards: number; percent: number }) => applyOrder(g, { type: 'move', nation: g.armies[army].owner, army, to, ...(stop ? { stop } : {}) });
const walk = (g: GameState, steps = 400) => { for (let i = 0; i < steps; i++) step(g); };
const calm = () => { const g = tiny(); g.relations = ['alliance']; return g; };

test('an army told to stop part of the way stands there and holds the road until it gets a new order', () => {
  const g = calm(), a = g.armies[0];
  expect(move(g, 0, 0, { towards: 1, percent: 40 })).toEqual({ ok: true });
  walk(g);
  expect(a).toMatchObject({ at: 0, path: [1], progressM: 12000, stopM: 12000 });
  expect(isHolding(a)).toBe(true);
  move(g, 0, 1);
  walk(g);
  expect(a).toMatchObject({ at: 1, path: [], progressM: 0 });
  expect(a.stopM).toBeUndefined();
});

test('a stop beyond towns is reached through them; from the far side it stops before the town', () => {
  const g = calm(), a = g.armies[0];
  move(g, 0, 2, { towards: 3, percent: 50 });
  walk(g);
  expect(a).toMatchObject({ at: 2, path: [3], progressM: 15000 });
  const h = calm(), b = h.armies[0];
  move(h, 0, 2, { towards: 1, percent: 30 });
  walk(h);
  expect(b).toMatchObject({ at: 1, path: [2], progressM: 21000 });
});

test('called to a place behind it, or back to its town, it turns round where it is', () => {
  const g = calm(), a = g.armies[0];
  move(g, 0, 0, { towards: 1, percent: 60 });
  walk(g);
  move(g, 0, 0, { towards: 1, percent: 20 });
  expect(a).toMatchObject({ at: 1, path: [0], progressM: 12000, stopM: 24000, returning: true });
  walk(g);
  expect(a).toMatchObject({ at: 1, path: [0], progressM: 24000 });
  move(g, 0, 0);
  walk(g);
  expect(a).toMatchObject({ at: 0, path: [] });
});

test('it goes on or turns round, whichever way is shorter', () => {
  const g = calm(), a = g.armies[0];
  // a ring 0-1-2-3-0
  g.provinces[0].neighbors.push({ to: 3, km: 30 });
  g.provinces[3].neighbors.push({ to: 0, km: 30 });
  move(g, 0, 1);
  a.progressM = 6000;
  move(g, 0, 3);
  expect(a).toMatchObject({ at: 1, path: [0, 3], progressM: 24000 });
  move(g, 0, 2);
  expect(a).toMatchObject({ at: 0, path: [1, 2], progressM: 6000 });
});

test('an army on the road neither takes the land nor merges, and a malformed stop is refused', () => {
  const g = tiny();
  g.armies.pop();
  move(g, 0, 1, { towards: 2, percent: 90 });
  walk(g);
  expect(g.provinces[2].owner).toBe(1);
  for (const stop of [{ towards: 1, percent: 0 }, { towards: 1, percent: 100 }, { towards: 1, percent: 5.5 }, { towards: 9, percent: 5 }, { towards: 3, percent: 5 }, null])
    expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 0, stop: stop as never }).ok).toBe(false);
});

test('an enemy that comes along the road fights the army holding it, from either side', () => {
  for (const from of [0, 1]) {
    const g = tiny();
    move(g, 0, 0, { towards: 1, percent: 50 });
    for (const p of g.provinces.slice(0, 3)) p.owner = 0;
    g.armies[1].hp.infantry = 1;
    place(g, 1, 3);
    walk(g, 100);
    expect(isHolding(g.armies[0])).toBe(true);
    place(g, 1, from);
    move(g, 1, 1 - from);
    walk(g, 200);
    expect(g.armies.map((a) => a.id)).toEqual([0]);
  }
});

test('peace that closes the land ahead sends it back to its side; halt and turning back forget the stop', () => {
  const g = tiny(), a = g.armies[0];
  g.armies.pop();
  move(g, 0, 1, { towards: 2, percent: 50 });
  walk(g);
  g.relations = ['peace'];
  walk(g, 2);
  expect(a).toMatchObject({ at: 1, path: [], progressM: 0 });
  expect(a.stopM).toBeUndefined();
  const h = calm(), b = h.armies[0];
  move(h, 0, 1, { towards: 2, percent: 50 });
  walk(h, 5);
  applyOrder(h, { type: 'halt', nation: 0, army: 0 });
  walk(h);
  expect(b).toMatchObject({ at: 1, path: [] });
});

test('the stop is saved, shown to its owner and hidden from an enemy', () => {
  const g = tiny();
  move(g, 0, 1, { towards: 2, percent: 50 });
  walk(g, 3);
  expect(deserialize(serialize(g)).armies[0].stopM).toBe(15000);
  expect(viewFor(g, 0).armies.find((a) => a.id === 0)!.stopM).toBe(15000);
  g.armies[0].at = 1;
  g.armies[0].path = [2];
  g.armies[0].routes = ['road'];
  expect(viewFor(g, 1).armies.find((a) => a.id === 0)!.stopM).toBeUndefined();
});
