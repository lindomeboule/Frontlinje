// Level of detail: what the map draws at a given zoom. `kmPerPx` is how many map km one screen pixel covers now.
// At 1280 px the whole world is about 26 km/px; a phone shows it at about 90. The closest zoom is about 1.5 km/px
// on a desktop and 5 km/px on a phone, so the closest levels sit between those.

export interface Lod {
  /** small towns with their names: only very close */
  towns: boolean;
  /** the capital symbol of every province: always */
  capitals: boolean;
  /** ink symbols for mountains and forest */
  symbols: boolean;
  /** goods icons by the capitals */
  goods: boolean;
  /** units per type under an army piece */
  split: boolean;
}

export function lodFor(kmPerPx: number): Lod {
  return {
    towns: kmPerPx <= 3.2,
    capitals: true,
    symbols: kmPerPx <= 12,
    goods: kmPerPx <= 12,
    split: kmPerPx <= 8,
  };
}

/** capital names show from here: middle zoom (a desktop view of a few countries; the whole world is about 26) */
export const NAMES_FROM_KM_PER_PX = 10;

export function capitalNamesShown(kmPerPx: number): boolean {
  return kmPerPx <= NAMES_FROM_KM_PER_PX;
}

/** size on screen of a capital symbol, in pixels: small with the world in view, clearer close up; a nation's capital is larger */
export function markPx(kmPerPx: number, nation: boolean): number {
  const base = kmPerPx >= 40 ? 3.5 : kmPerPx >= 20 ? 5 : kmPerPx >= 10 ? 7 : kmPerPx >= 4 ? 10 : 14;
  return nation ? Math.round(base * 1.8 * 10) / 10 : base;
}

/**
 * An ordinary province capital is a small dot until its province is this many px across on screen (a province is about 140 km,
 * so this is about 3.5 km/px, a close view): in between, a sprite per province would be a carpet. Nation capitals keep their sprite.
 */
export const CAPITAL_SPRITE_MIN_PROVINCE_PX = 40;

export function capitalAsDot(provincePx: number): boolean {
  return provincePx < CAPITAL_SPRITE_MIN_PROVINCE_PX;
}

/** the terrain decoration is thinned to about half from here out (middle zoom); closer in it is all there */
export const DECOR_THIN_ABOVE_KM_PER_PX = 4;

/** zoom steps for redrawing: a quarter of an octave, so symbols stay close to their screen size without a redraw every frame */
export function zoomBucket(kmPerPx: number): number {
  return Math.round(Math.log2(Math.max(0.05, kmPerPx)) * 4);
}

export function kmPerPxOfBucket(bucket: number): number {
  return Math.pow(2, bucket / 4);
}

/** a phone drawing the whole world: every capital, a nation's too, is a dot (about 175 sprites less to decode and paint each frame) */
export const TOUCH_DOTS_FROM_KM_PER_PX = 40;

export function capitalsAsDots(kmPerPx: number, touch: boolean): boolean {
  return touch && kmPerPx > TOUCH_DOTS_FROM_KM_PER_PX;
}
