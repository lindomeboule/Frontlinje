import { applyOrder } from '../../src/sim/orders';
import { findPath } from '../../src/sim/path';
import { unitCount } from '../../src/sim/types';
import { tiny } from './helpers';

test('findPath returns provinces after start', () => {
  expect(findPath(tiny().provinces, 0, 3)).toEqual([1, 2, 3]);
  expect(findPath(tiny().provinces, 2, 2)).toEqual([]);
});

test('findPath prefers the shorter route in km and returns null when unreachable', () => {
  const p = tiny().provinces;
  p[0].neighbors.push({ to: 3, km: 100 });
  p[3].neighbors.push({ to: 0, km: 100 });
  expect(findPath(p, 0, 3)).toEqual([1, 2, 3]);
  p[0].neighbors[1].km = p[3].neighbors[1].km = 50;
  expect(findPath(p, 0, 3)).toEqual([3]);
  const q = tiny().provinces;
  q[2].neighbors = q[2].neighbors.filter((e) => e.to !== 3);
  q[3].neighbors = [];
  expect(findPath(q, 0, 3)).toBeNull();
});

test('move sets path', () => {
  const g = tiny();
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 })).toEqual({ ok: true });
  expect(g.armies[0].path).toEqual([1, 2]);
});

test('split then merge restores the army', () => {
  const g = tiny();
  expect(applyOrder(g, { type: 'split', nation: 0, army: 0, units: 2 }).ok).toBe(true);
  expect(g.armies.filter((a) => a.owner === 0).map(unitCount).sort()).toEqual([2, 3]);
  const fresh = g.armies.find((a) => a.owner === 0 && a.id !== 0)!;
  expect(fresh.id).toBe(2);
  expect(g.nextArmyId).toBe(3);
  expect(applyOrder(g, { type: 'merge', nation: 0, army: fresh.id, into: 0 }).ok).toBe(true);
  expect(unitCount(g.armies.find((a) => a.id === 0)!)).toBe(5);
  expect(g.armies.length).toBe(2);
});

test.each<[string, any]>([
  ['unknown army', { type: 'move', nation: 0, army: 99, to: 1 }],
  ["someone else's army", { type: 'move', nation: 0, army: 1, to: 1 }],
  ['unknown nation', { type: 'move', nation: 7, army: 0, to: 1 }],
  ['unknown target', { type: 'move', nation: 0, army: 0, to: 99 }],
  ['target is current province', { type: 'move', nation: 0, army: 0, to: 0 }],
  ['NaN target', { type: 'move', nation: 0, army: 0, to: NaN }],
  ['string target', { type: 'move', nation: 0, army: 0, to: '1' }],
  ['split zero', { type: 'split', nation: 0, army: 0, units: 0 }],
  ['split all', { type: 'split', nation: 0, army: 0, units: 5 }],
  ['split every unit by kind', { type: 'split', nation: 0, army: 0, units: { infantry: 5 } }],
  ['split none by kind', { type: 'split', nation: 0, army: 0, units: { infantry: 0 } }],
  ['split more than there are', { type: 'split', nation: 0, army: 0, units: { infantry: 1, cavalry: 1 } }],
  ['split half a unit', { type: 'split', nation: 0, army: 0, units: { infantry: 1.5 } }],
  ['split an unknown kind', { type: 'split', nation: 0, army: 0, units: { infantry: 1, wizard: 1 } as never }],
  ['split nothing at all', { type: 'split', nation: 0, army: 0, units: null as never }],
  ['split fraction', { type: 'split', nation: 0, army: 0, units: 1.5 }],
  ['split negative', { type: 'split', nation: 0, army: 0, units: -1 }],
  ['merge into self', { type: 'merge', nation: 0, army: 0, into: 0 }],
  ['merge into enemy army', { type: 'merge', nation: 0, army: 0, into: 1 }],
  ['unknown order type', { type: 'nuke', nation: 0 }],
  ['null order', null],
])('rejects %s and leaves state untouched', (_n, order) => {
  const g = tiny();
  const before = JSON.stringify(g);
  const r = applyOrder(g, order);
  expect(r.ok).toBe(false);
  expect(JSON.stringify(g)).toBe(before);
});

test('rejects orders for an army in battle, for a dead nation and after victory', () => {
  const g = tiny();
  g.armies[0].inBattle = true;
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 }).ok).toBe(false);
  const h = tiny();
  h.winner = 1;
  expect(applyOrder(h, { type: 'move', nation: 0, army: 0, to: 1 }).ok).toBe(false);
  const d = tiny();
  d.nations[0].alive = false;
  expect(applyOrder(d, { type: 'move', nation: 0, army: 0, to: 1 }).ok).toBe(false);
});

test('split and merge are refused on the march', () => {
  const g = tiny();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  expect(applyOrder(g, { type: 'split', nation: 0, army: 0, units: 1 }).ok).toBe(false);
});

test('halt on a standing army is accepted and changes nothing', () => {
  const g = tiny();
  const before = JSON.stringify(g);
  expect(applyOrder(g, { type: 'halt', nation: 0, army: 0 })).toEqual({ ok: true });
  expect(JSON.stringify(g)).toBe(before);
});

test('an army is split by kind: the chosen units leave, and the count is right with wounded ones too', () => {
  const g = tiny();
  Object.assign(g.armies[0].hp, { infantry: 25, cavalry: 20, tank: 10 });
  expect(applyOrder(g, { type: 'split', nation: 0, army: 0, units: { infantry: 2, tank: 1 } })).toEqual({ ok: true });
  expect(g.armies[0].hp).toMatchObject({ infantry: 5, cavalry: 20, tank: 0 });
  expect(g.armies.at(-1)).toMatchObject({ owner: 0, at: 0, hp: { infantry: 20, cavalry: 0, tank: 10 } });
});
