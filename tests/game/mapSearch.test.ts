import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { findOnMap, MOST_FOUND, plain } from '../../src/game/mapSearch';
import { MapSearch } from '../../src/game/ui/MapSearch';
import { createWorldGame, viewFor } from '../../src/sim';
import { layoutOf } from '../../src/world/scenarios';
import { WORLD } from '../../src/world/world';

const sweden = WORLD.nations.findIndex((n) => n.name === 'Sweden');
const game = createWorldGame(WORLD, { seed: 1, human: sweden });
const view = viewFor(game, sweden);
const names = (q: string, v = view) => findOnMap(v, q).map((f) => f.name);

test('a country comes first and leads to its capital', () => {
  const [first] = findOnMap(view, 'swe');
  expect(first).toEqual({ kind: 'country', name: 'Sweden', nation: sweden, province: view.nations[sweden].capital });
});

test('every country and every town on the map is found by its own name', () => {
  for (const n of view.nations) if (n.alive) expect(findOnMap(view, n.name).some((f) => f.kind === 'country' && f.nation === n.id), n.name).toBe(true);
  for (const p of view.provinces) if (view.nations[p.owner]?.alive) expect(findOnMap(view, p.name)[0]?.name && names(p.name).includes(p.name), p.name).toBe(true);
}, 20_000);

test('accents and capitals do not matter, and an empty or unknown search finds nothing', () => {
  expect(plain('  São-Tomé ')).toBe('sao tome');
  expect(names('SWEDEN')[0]).toBe('Sweden');
  for (const q of ['', '   ', '...', 'qqqqq']) expect(findOnMap(view, q), q).toEqual([]);
  expect(findOnMap(view, 'a')).toHaveLength(MOST_FOUND);
});

test('a capital is found by the city the map shows, and by its province', () => {
  const capital = view.nations[sweden].capital;
  expect(findOnMap(view, 'stockh')).toEqual([{ kind: 'town', name: 'Stockholm', nation: sweden, province: capital }]);
  expect(findOnMap(view, view.provinces[capital].name).some((f) => f.province === capital && f.name === view.provinces[capital].name)).toBe(true);
});

test('a country that has lost its capital is shown where it still is, and one that is gone is not found', () => {
  const v = structuredClone(view), capital = v.nations[sweden].capital, other = v.nations.find((n) => n.alive && n.id !== sweden)!;
  v.provinces[capital].owner = other.id;
  const [f] = findOnMap(v, 'Sweden');
  expect(f.province).not.toBe(capital);
  expect(v.provinces[f.province].owner).toBe(sweden);
  v.nations[sweden].alive = false;
  expect(findOnMap(v, 'Sweden').some((x) => x.kind === 'country')).toBe(false);
});

test('on a smaller map, land outside it is not found', () => {
  const lay = layoutOf('europe1914'), human = lay.sizes.findIndex((s) => s >= 8);
  const v = viewFor(createWorldGame(WORLD, { seed: 1, human, map: 'europe1914' }), human);
  const outside = v.provinces.find((p) => p.owner === lay.nowhere || !v.nations[p.owner]?.alive);
  expect(outside).toBeDefined();
  expect(findOnMap(v, outside!.name).some((f) => f.province === outside!.id)).toBe(false);
});

test('the list says what each place is, and says so when there is none', () => {
  const html = (start: string) => renderToStaticMarkup(h(MapSearch, { view, start, onFind: () => undefined, onClose: () => undefined }));
  expect(html('swed')).toMatch(/Sweden[\s\S]*Country/);
  expect(html('qqqq')).toContain('No country or town');
  expect(html('')).not.toContain('No country or town');
});
