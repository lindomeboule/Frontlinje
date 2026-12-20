import { viewFor } from '../../src/sim';
import { place, tiny } from './helpers';

test('sees own and adjacent provinces, not distant ones', () => {
  const v = viewFor(tiny(), 0);
  expect(v.provinces.map((p) => p.visible)).toEqual([true, true, true, false]);
  expect(v.provinces[3].morale).toBeNull();
  expect(v.provinces[2].morale).toBe(80);
  expect(v.provinces[3].owner).toBe(1);
  expect(v.me).toBe(0);
});

test('hides enemy armies outside visible provinces and shows them inside', () => {
  const g = tiny();
  expect(viewFor(g, 0).armies.map((a) => a.id)).toEqual([0]);
  place(g, 1, 2);
  expect(viewFor(g, 0).armies.map((a) => a.id)).toEqual([0, 1]);
  expect(viewFor(g, 0).armies[1]).toMatchObject({ owner: 1, units: 5, at: 2 });
});

test('an own army far from home reveals the province it stands in', () => {
  const g = tiny();
  g.provinces.push({ ...g.provinces[3], id: 4, name: 'P4', center: [120, 0], neighbors: [{ to: 3, km: 30 }] });
  g.provinces[3].neighbors.push({ to: 4, km: 30 });
  expect(viewFor(g, 0).provinces[4].visible).toBe(false);
  place(g, 0, 4);
  expect(viewFor(g, 0).provinces[4].visible).toBe(true);
});

test('enemy path is cut to the next province, own path is whole', () => {
  const g = tiny();
  place(g, 1, 2);
  g.armies[1].path = [1, 0];
  g.armies[0].path = [1, 2, 3];
  const v = viewFor(g, 0);
  expect(v.armies.find((a) => a.id === 1)!.path).toEqual([1]);
  expect(v.armies.find((a) => a.id === 0)!.path).toEqual([1, 2, 3]);
});

test('events: own and visible ones are included, distant ones are not', () => {
  const g = tiny();
  g.events.push(
    { tick: 1, type: 'arrived', nation: 1, army: 1, province: 3 },
    { tick: 2, type: 'arrived', nation: 0, army: 0, province: 1 },
    { tick: 3, type: 'battle', nations: [0, 1], province: 3 },
    { tick: 4, type: 'eliminated', nation: 1 },
  );
  expect(viewFor(g, 0).events.map((e) => e.tick)).toEqual([2, 3, 4]);
});

test('nation summaries count provinces', () => {
  expect(viewFor(tiny(), 0).nations.map((n) => n.provinces)).toEqual([2, 2]);
});

test('view is a copy', () => {
  const g = tiny();
  const v = viewFor(g, 0);
  v.provinces[0].owner = 1;
  v.provinces[0].neighbors.pop();
  v.armies[0].units = 99;
  v.armies[0].path.push(3);
  expect(g.provinces[0].owner).toBe(0);
  expect(g.provinces[0].neighbors.length).toBe(1);
  expect(g.armies[0].path).toEqual([]);
});

test('eliminated or unknown nation still gets a view', () => {
  const g = tiny();
  g.nations[1].alive = false;
  g.provinces[2].owner = 0;
  g.provinces[3].owner = 0;
  g.armies.pop();
  expect(viewFor(g, 1).armies).toEqual([]);
  expect(viewFor(g, 1).provinces.every((p) => !p.visible)).toBe(true);
  expect(() => viewFor(g, 99)).not.toThrow();
});
