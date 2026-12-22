import { gameMapProps } from '../../src/game/map/mapProps';
import { viewFor } from '../../src/sim/view';
import { tiny } from '../sim/helpers';

const parts = (view: ReturnType<typeof viewFor>) => ({
  world: {} as never,
  owners: view.provinces.map((p) => p.owner),
  colors: view.nations.map((n) => n.color),
  sides: undefined,
  marks: [],
  terrain: view.provinces.map((p) => p.terrain),
  fogged: new Set<number>(),
  selection: { army: null, province: null },
  focus: 0,
  markers: [],
  onSelect: () => {},
  onArmyClick: () => {},
  onArmyDrop: () => undefined, preferTracks: false, onTrackClick: () => {},
});

test('the map of a game gets the terrain of the land (both apps build it here)', () => {
  const view = viewFor(tiny(), 0);
  const p = gameMapProps(view, parts(view));
  expect(p.terrain).toEqual(['plain', 'plain', 'plain', 'plain']);
  expect(p.player).toBe(0);
  expect(p.nationNames).toEqual(['Noll', 'Ett']);
  expect(p.nationCapitals).toEqual([0, 3]);
});

test('before there is a view, only what the land itself gives', () => {
  const p = gameMapProps(null, { ...parts(viewFor(tiny(), 0)), terrain: undefined });
  expect(p.player).toBeNull();
  expect(p.nationNames).toBeUndefined();
  expect(p.terrain).toBeUndefined();
});

test('a selected province selects its nation', () => {
  const view = viewFor(tiny(), 0);
  const p = gameMapProps(view, { ...parts(view), selection: { army: null, province: 2 } });
  expect(p.selectedProvince).toBe(2);
  expect(p.selectedNation).toBe(1);
});
