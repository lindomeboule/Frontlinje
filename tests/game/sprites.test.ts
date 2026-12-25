import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildingSprite, goodsSprite, Sprite, SPRITE_NAMES, spriteUrl, unitSprite } from '../../src/game/art/sprites';
import { UNIT_TYPES } from '../../src/sim/types';
import type { Building, Resource } from '../../src/sim/types';

const ROOT = join(__dirname, '..', '..', 'public', 'art');
const names = new Set<string>(SPRITE_NAMES);

describe('sprites', () => {
  it('has 77 unique names', () => {
    expect(SPRITE_NAMES.length).toBe(77);
    expect(names.size).toBe(77);
  });

  it('sprite set 2 is listed', () => {
    for (const n of ['engineer', 'mountain', 'harbour', 'harbour_build', 'fieldworks', 'pontoon']) expect(names.has(n)).toBe(true);
  });

  it('every sprite exists at both sizes', () => {
    for (const n of SPRITE_NAMES) {
      expect(existsSync(join(ROOT, '128', `${n}.png`)), `128/${n}`).toBe(true);
      expect(existsSync(join(ROOT, '256', `${n}.png`)), `256/${n}`).toBe(true);
    }
  });

  it('unitSpriteCoversAllUnitTypes', () => {
    for (const t of [...UNIT_TYPES, 'unknown' as const]) expect(names.has(unitSprite(t))).toBe(true);
    expect(unitSprite('infantry')).toBe('soldier');
    expect(unitSprite('artillery')).toBe('cannon');
    expect(unitSprite('armored')).toBe('armored');
    expect(unitSprite('engineer')).toBe('engineer');
    expect(unitSprite('mountain')).toBe('mountain');
    expect(unitSprite('ship')).toBe('ship');
  });

  it('buildingSpriteCoversAll', () => {
    const all: Building[] = ['barracks', 'factory', 'fortress', 'railway', 'harbour'];
    for (const b of all) {
      expect(names.has(buildingSprite(b, false))).toBe(true);
      expect(names.has(buildingSprite(b, true))).toBe(true);
      expect(buildingSprite(b, true)).toBe(`${b}_build`);
    }
  });

  it('what works the land has the picture of the land it stands on', () => {
    const lands: Resource[] = ['food', 'wood', 'iron', 'coal', 'oil'];
    expect(lands.map((r) => buildingSprite('works', false, r))).toEqual(['farm', 'sawmill', 'mine', 'mine', 'oilwell']);
    expect(lands.map((r) => buildingSprite('works', true, r))).toEqual(['farm_build', 'sawmill_build', 'mine_build', 'mine_build', 'oilwell_build']);
    expect(buildingSprite('works', false)).toBe('works'); // where no land is named, as in the help
    expect(buildingSprite('barracks', false, 'oil')).toBe('barracks');
  });

  it('goodsSpriteCoversAll', () => {
    const all: (Resource | 'money')[] = ['food', 'wood', 'iron', 'coal', 'oil', 'money'];
    for (const g of all) expect(names.has(goodsSprite(g))).toBe(true);
  });

  it('spriteUrlPicksSize', () => {
    expect(spriteUrl('soldier', 32, 1)).toBe('/art/128/soldier.png');
    expect(spriteUrl('soldier', 100, 2)).toBe('/art/256/soldier.png');
  });

  it('Sprite renders an img with size', () => {
    const html = renderToStaticMarkup(h(Sprite, { name: 'town', size: 40 }));
    expect(html).toContain('width="40"');
    expect(html).toContain('height="40"');
    expect(html).toContain('draggable="false"');
    expect(html).toContain('alt=""');
  });
});
