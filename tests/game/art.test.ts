import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BuildingDrawing, ART_BUILDING_PATHS } from '../../src/game/art/buildings';
import { GoodsIcon } from '../../src/game/art/goods';
import { INK, PAPER, PENCIL } from '../../src/game/art/palette';
import { PaperEngraving, TabVignette, TerrainScene } from '../../src/game/art/scenes';
import { ART_UNIT_PATHS, UnitFigure } from '../../src/game/art/units';
import { BUILDINGS } from '../../src/sim/types';
import type { Resource, Terrain, UnitType } from '../../src/sim/types';

const UNITS: UnitType[] = ['infantry', 'cavalry', 'artillery', 'armored'];
const GOODS: (Resource | 'money')[] = ['food', 'wood', 'iron', 'coal', 'oil', 'money'];
const TERRAINS: Terrain[] = ['plain', 'forest', 'mountain', 'coast'];
const TABS = ['overview', 'economy', 'politics', 'diplomacy'] as const;
const KINDS = ['battle', 'treaty', 'conquest', 'war'] as const;
const TINT = '#4a7fb5';

function clean(markup: string) {
  expect(markup).toContain('viewBox');
  expect(markup).not.toContain('<image');
  expect(markup).not.toContain('href="http');
  expect(markup).not.toContain('<filter');
}

test('palette has three distinct colours', () => {
  expect(new Set([INK, PAPER, PENCIL]).size).toBe(3);
});

test('every unit type, and the unknown figure, renders clean', () => {
  for (const type of [...UNITS, 'unknown' as const]) clean(renderToStaticMarkup(h(UnitFigure, { type, tint: TINT, size: 40 })));
});

test('every building renders clean, finished, in pencil and part built', () => {
  for (const building of BUILDINGS) {
    clean(renderToStaticMarkup(h(BuildingDrawing, { building, tint: TINT, size: 40 })));
    clean(renderToStaticMarkup(h(BuildingDrawing, { building, tint: TINT, size: 40, stage: 'pencil' })));
    clean(renderToStaticMarkup(h(BuildingDrawing, { building, tint: TINT, size: 40, stage: 0.5 })));
  }
});

test('every good renders clean', () => {
  for (const good of GOODS) clean(renderToStaticMarkup(h(GoodsIcon, { good, size: 24 })));
});

test('scenes render clean for every terrain, tab and kind', () => {
  for (const terrain of TERRAINS) {
    clean(renderToStaticMarkup(h(TerrainScene, { terrain, good: 'iron', buildings: [...BUILDINGS], tint: TINT, width: 240, height: 90 })));
    clean(renderToStaticMarkup(h(TerrainScene, { terrain, good: 'food', buildings: [], tint: TINT, width: 240, height: 90 })));
  }
  for (const tab of TABS) clean(renderToStaticMarkup(h(TabVignette, { tab, tint: TINT, width: 240, height: 70 })));
  for (const kind of KINDS) clean(renderToStaticMarkup(h(PaperEngraving, { kind, width: 160 })));
});

test('muted figures are greyed without an svg filter; normal ones are not marked', () => {
  const plain = renderToStaticMarkup(h(UnitFigure, { type: 'infantry', tint: TINT, size: 40 }));
  const muted = renderToStaticMarkup(h(UnitFigure, { type: 'infantry', tint: TINT, size: 40, muted: true }));
  expect(muted).toContain('data-muted="true"');
  expect(plain).not.toContain('data-muted');
  expect(muted).not.toBe(plain);
});

test('pencil stage draws dashed strokes; a finished building does not', () => {
  const pencil = renderToStaticMarkup(h(BuildingDrawing, { building: 'barracks', tint: TINT, size: 40, stage: 'pencil' }));
  const done = renderToStaticMarkup(h(BuildingDrawing, { building: 'barracks', tint: TINT, size: 40 }));
  expect(pencil).toContain('stroke-dasharray');
  expect(done).not.toContain('stroke-dasharray');
});

test('each drawing stays under 40 path elements', () => {
  for (const type of Object.keys(ART_UNIT_PATHS)) expect(ART_UNIT_PATHS[type as keyof typeof ART_UNIT_PATHS].length).toBeLessThan(40);
  for (const b of BUILDINGS) expect(ART_BUILDING_PATHS[b].length).toBeLessThan(40);
});

test('output depends only on its input (same markup twice)', () => {
  const a = renderToStaticMarkup(h(TerrainScene, { terrain: 'coast', good: 'oil', buildings: ['factory'], tint: TINT, width: 200, height: 80 }));
  const b = renderToStaticMarkup(h(TerrainScene, { terrain: 'coast', good: 'oil', buildings: ['factory'], tint: TINT, width: 200, height: 80 }));
  expect(a).toBe(b);
});
