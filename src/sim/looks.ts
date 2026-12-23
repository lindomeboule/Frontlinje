// How a member's country looks: a colour from a fixed list, and a flag put together from fixed patterns, colours and signs. Nothing can
// be written or uploaded, so nothing unfit can be shown. There is no black, and no disc in the middle of a field, on purpose.

/** colours for a country on the map: all light enough for its name in dark ink */
export const COUNTRY_COLORS = ['#c0564b', '#d98b3a', '#d8b640', '#7fa650', '#3f8a6d', '#4aa3b5', '#5686c4', '#6d6db8', '#935fae', '#c46a9b', '#92765c', '#7d8794'] as const;
export const COUNTRY_COLOR_NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Pine', 'Turquoise', 'Blue', 'Indigo', 'Violet', 'Pink', 'Brown', 'Grey'] as const;
export const FLAG_COLORS = ['#b02a30', '#e07b28', '#f2c230', '#2f7d46', '#1f5f54', '#4aa0d8', '#1f4e9c', '#1d2a4d', '#6c3f8f', '#f4efe2', '#9aa3ad', '#6b4a2f'] as const;
export const FLAG_COLOR_NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Pine', 'Sky blue', 'Blue', 'Navy', 'Violet', 'White', 'Grey', 'Brown'] as const;
export const FLAG_PATTERNS = ['plain', 'two', 'three', 'columns', 'nordic', 'saltire', 'diagonal', 'quarters', 'canton', 'triangle'] as const;
export type FlagPattern = (typeof FLAG_PATTERNS)[number];
export const FLAG_SIGNS = ['none', 'star', 'crown', 'anchor', 'tower', 'tree', 'mountain', 'heart', 'shield', 'horseshoe'] as const;
export type FlagSign = (typeof FLAG_SIGNS)[number];

export interface FlagDesign {
  pattern: FlagPattern;
  /** three places in FLAG_COLORS: the field, and the two others of the pattern */
  colors: [number, number, number];
  sign: FlagSign;
  signColor: number;
}
export interface Look {
  /** a place in COUNTRY_COLORS */
  color?: number;
  flag?: FlagDesign;
}
/** what a country carries in a game */
export interface NationLook {
  color?: string;
  flag?: FlagDesign;
}

const isPlace = (v: unknown, list: readonly unknown[]): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < list.length;
export function readFlag(v: unknown): FlagDesign | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Record<string, unknown>, c = f.colors;
  if (!FLAG_PATTERNS.includes(f.pattern as FlagPattern) || !FLAG_SIGNS.includes(f.sign as FlagSign) || !isPlace(f.signColor, FLAG_COLORS)) return null;
  if (!Array.isArray(c) || c.length !== 3 || !c.every((x) => isPlace(x, FLAG_COLORS))) return null;
  return { pattern: f.pattern as FlagPattern, colors: [c[0], c[1], c[2]], sign: f.sign as FlagSign, signColor: f.signColor };
}
/** a look in a request, or null when something is wrong with it; what is left out is as the country has it */
export function readLook(v: unknown): Look | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const { color, flag } = v as Record<string, unknown>, out: Look = {};
  if (color !== undefined) {
    if (!isPlace(color, COUNTRY_COLORS)) return null;
    out.color = color;
  }
  if (flag !== undefined) {
    const f = readFlag(flag);
    if (!f) return null;
    out.flag = f;
  }
  return out;
}

export const ARMY_NAME_MAX = 20;
/** an army's name as it is kept, '' to take it away, or null when it cannot be used */
export function cleanArmyName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const n = v.normalize('NFKC').trim().replace(/\s+/g, ' ');
  return n === '' || (n.length <= ARMY_NAME_MAX && /^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(n)) ? n : null;
}

// ---- drawing ----

/** a flag is drawn on a field of this size */
export const FLAG_FIELD: [number, number] = [120, 80];
const rect = (x: number, y: number, w: number, h: number): string => `M${x} ${y}h${w}v${h}h${-w}Z`;
/** the parts of a pattern over the field, each with its place among the three colours */
const PATTERN: Record<FlagPattern, [string, 1 | 2][]> = {
  plain: [],
  two: [[rect(0, 40, 120, 40), 1]],
  three: [[rect(0, 27, 120, 26), 1], [rect(0, 53, 120, 27), 2]],
  columns: [[rect(40, 0, 40, 80), 1], [rect(80, 0, 40, 80), 2]],
  nordic: [[rect(32, 0, 20, 80), 1], [rect(0, 30, 120, 20), 1], [rect(37, 0, 10, 80), 2], [rect(0, 35, 120, 10), 2]],
  saltire: [['M0 0H18L120 66V80H102L0 14Z', 1], ['M120 0H102L0 66V80H18L120 14Z', 1]],
  diagonal: [['M120 0V80H0Z', 1], ['M0 80V66L102 0H120V14L18 80Z', 2]],
  quarters: [[rect(60, 0, 60, 40), 1], [rect(0, 40, 60, 40), 1]],
  canton: [[rect(0, 20, 120, 20), 1], [rect(0, 60, 120, 20), 1], [rect(0, 0, 54, 40), 2]],
  triangle: [[rect(0, 40, 120, 40), 1], ['M0 0L52 40L0 80Z', 2]],
};
/** where a sign stands best on each pattern, and how large */
const PLACE: Partial<Record<FlagPattern, [number, number, number]>> = { nordic: [42, 40, 0.62], canton: [27, 20, 0.72], triangle: [18, 40, 0.62], quarters: [30, 20, 0.72] };
/** signs in a box of 48 round the origin */
const SIGN: Record<Exclude<FlagSign, 'none'>, string> = {
  star: 'M0 -22L5.200 -7.100L20.900 -6.800L8.400 2.700L12.900 17.800L0 8.900L-12.900 17.800L-8.400 2.700L-20.900 -6.800L-5.200 -7.100Z',
  crown: 'M-20 14V-10L-10 0L0 -16L10 0L20 -10V14ZM-20 17H20V21H-20Z',
  anchor: 'M-3 -12H-10V-17H-4A5 5 0 1 1 4 -17H10V-12H3V13C10 12 14 8 15 3L10 5L17 -5L22 5L19 4C18 14 10 20 0 21C-10 20 -18 14 -19 4L-22 5L-17 -5L-10 5L-15 3C-14 8 -10 12 -3 13Z',
  tower: 'M-15 -20H-9V-14H-3V-20H3V-14H9V-20H15V-7H11V13H16V20H5V9A5 5 0 0 0 -5 9V20H-16V13H-11V-7H-15Z',
  tree: 'M0 -22L12 -7H6L16 6H8L19 17H4V22H-4V17H-19L-8 6H-16L-6 -7H-12Z',
  mountain: 'M-22 18L-6 -14L2 0L8 -8L22 18Z',
  heart: 'M0 20C-26 0 -20 -18 -10 -18C-5 -18 -1 -15 0 -10C1 -15 5 -18 10 -18C20 -18 26 0 0 20Z',
  shield: 'M-16 -18H16V2C16 12 8 18 0 22C-8 18 -16 12 -16 2Z',
  horseshoe: 'M-12 20H-20C-24 -4 -16 -20 0 -20S24 -4 20 20H12C15 0 11 -11 0 -11S-15 0 -12 20Z',
};
export interface FlagShape {
  d: string;
  fill: string;
  /** moved to and scaled by */
  at?: [number, number, number];
}
export function flagShapes(f: FlagDesign): FlagShape[] {
  const color = (i: number): string => FLAG_COLORS[f.colors[i]];
  const out: FlagShape[] = [{ d: rect(0, 0, ...FLAG_FIELD), fill: color(0) }, ...PATTERN[f.pattern].map(([d, i]) => ({ d, fill: color(i) }))];
  if (f.sign !== 'none') out.push({ d: SIGN[f.sign], fill: FLAG_COLORS[f.signColor], at: PLACE[f.pattern] ?? [60, 40, 1.15] });
  return out;
}
