import type { Era } from '../../world/eras';
import { eraNow } from '../era';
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
  'farm', 'sawmill', 'mine', 'oilwell', 'farm_build', 'sawmill_build', 'mine_build', 'oilwell_build',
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

const WORKS_SPRITE: Record<Resource, SpriteName> = { food: 'farm', wood: 'sawmill', iron: 'mine', coal: 'mine', oil: 'oilwell' };

/** the picture of a building, or of one being built; `land` is what the province gives, and tells a farm from a mine */
export function buildingSprite(b: Building, building: boolean, land?: Resource): SpriteName {
  const own = b === 'works' && land ? WORKS_SPRITE[land] : b;
  return (building ? `${own}_build` : own) as SpriteName;
}

export function goodsSprite(g: Resource | 'money'): SpriteName {
  return g;
}

function baseUrl(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return base.endsWith('/') ? base : `${base}/`;
}

/** the pictures there are of the Viking age (public/art/…/v_*.png); what is being built has one picture for all */
const OF_VIKINGS: ReadonlySet<string> = new Set(['soldier', 'stormtrooper', 'destroyer', 'cavalry', 'mountain', 'machinegun', 'cannon', 'armored', 'tank', 'ship', 'battleship', 'spy', 'barracks', 'factory', 'fortress', 'railway', 'harbour', 'works', 'trade', 'hospital', 'capital', 'coal', 'oil', 'unknown']);
const WORKS_SPRITES: ReadonlySet<string> = new Set(Object.values(WORKS_SPRITE));
/** the file a picture is in, in the era that is played */
export function fileOf(name: SpriteName, era: Era = eraNow()): string {
  if (era !== 'viking') return name;
  if (name === 'town') return 'v_barracks';
  if (WORKS_SPRITES.has(name)) return 'v_works';
  return name.endsWith('_build') ? 'v_build' : OF_VIKINGS.has(name) ? `v_${name}` : name;
}

export function spriteUrl(name: SpriteName, cssPx: number, dpr: number): string {
  const size = cssPx * dpr <= 128 ? 128 : 256;
  return `${baseUrl()}art/${size}/${fileOf(name)}.png`;
}

const cache = new Map<string, Promise<ImageBitmap>>();

/** Browser only: fetches and decodes each sprite once. */
export async function loadSprites(
  names: readonly SpriteName[],
  size: 128 | 256,
  era: Era = eraNow(),
): Promise<Map<SpriteName, ImageBitmap>> {
  const out = new Map<SpriteName, ImageBitmap>();
  await Promise.all(
    names.map(async (n) => {
      const file = fileOf(n, era), key = `${size}/${file}`;
      let p = cache.get(key);
      if (!p) {
        p = fetch(`${baseUrl()}art/${size}/${file}.png`)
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
