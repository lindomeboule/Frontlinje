import { createElement } from 'react';
import type { Building, HeroId, Recruit, Resource } from '../../sim/types';

export const SPRITE_NAMES = [
  'soldier', 'cavalry', 'cannon', 'armored', 'unknown',
  'barracks', 'factory', 'fortress', 'railway',
  'barracks_build', 'factory_build', 'fortress_build', 'railway_build',
  'capital', 'town', 'quay',
  'food', 'wood', 'iron', 'coal', 'oil', 'money',
  'forest', 'mountains', 'hills', 'battle', 'ship',
  'engineer', 'mountain', 'harbour', 'harbour_build', 'fieldworks', 'pontoon',
  'works', 'trade', 'hospital', 'works_build', 'trade_build', 'hospital_build',
  'machinegun', 'tank', 'stormtrooper', 'train', 'drone', 'airdefence', 'airdefence_build',
  'destroyer', 'submarine', 'battleship',
  'scout', 'fighter', 'bomber', 'airfield', 'airfield_build',
  'spy', 'hero_falk', 'hero_orlov', 'hero_brandt', 'hero_moreau', 'hero_lindqvist', 'hero_hale', 'hero_stahl', 'hero_clara', 'hero_shadow', 'hero_varga', 'hero_finch', 'hero_okoye', 'hero_ruiz', 'hero_vega',
] as const;

export type SpriteName = (typeof SPRITE_NAMES)[number];

const UNIT_SPRITE: Record<Recruit | 'unknown', SpriteName> = {
  machinegun: 'machinegun',
  tank: 'tank',
  storm: 'stormtrooper',
  train: 'train',
  drone: 'drone',
  infantry: 'soldier',
  cavalry: 'cavalry',
  artillery: 'cannon',
  armored: 'armored',
  engineer: 'engineer',
  mountain: 'mountain',
  ship: 'ship',
  destroyer: 'destroyer',
  submarine: 'submarine',
  battleship: 'battleship',
  scout: 'scout',
  fighter: 'fighter',
  bomber: 'bomber',
  // on its own it is drawn as the hero it is (see heroSprite); this stands in where the name is not known
  hero: 'hero_moreau',
  unknown: 'unknown',
};

export function unitSprite(t: Recruit | 'unknown'): SpriteName {
  return UNIT_SPRITE[t];
}

export const heroSprite = (h: HeroId): SpriteName => `hero_${h}`;

export function buildingSprite(b: Building, building: boolean): SpriteName {
  return (building ? `${b}_build` : b) as SpriteName;
}

export function goodsSprite(g: Resource | 'money'): SpriteName {
  return g;
}

function baseUrl(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export function spriteUrl(name: SpriteName, cssPx: number, dpr: number): string {
  const size = cssPx * dpr <= 128 ? 128 : 256;
  return `${baseUrl()}art/${size}/${name}.png`;
}

const cache = new Map<string, Promise<ImageBitmap>>();

/** Browser only: fetches and decodes each sprite once. */
export async function loadSprites(
  names: readonly SpriteName[],
  size: 128 | 256,
): Promise<Map<SpriteName, ImageBitmap>> {
  const out = new Map<SpriteName, ImageBitmap>();
  await Promise.all(
    names.map(async (n) => {
      const key = `${size}/${n}`;
      let p = cache.get(key);
      if (!p) {
        p = fetch(`${baseUrl()}art/${size}/${n}.png`)
          .then((r) => r.blob())
          .then((b) => createImageBitmap(b));
        cache.set(key, p);
        p.catch(() => cache.delete(key));
      }
      out.set(n, await p);
    }),
  );
  return out;
}

export function Sprite(props: { name: SpriteName; size: number }) {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  return createElement('img', {
    src: spriteUrl(props.name, props.size, dpr),
    width: props.size,
    height: props.size,
    draggable: false,
    alt: '',
  });
}
