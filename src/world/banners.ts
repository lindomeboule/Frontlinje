// Banners for the countries of the Viking age, who had no flags as we know them: simple ones of our own, put together from the
// patterns, colours and signs that players' flags are made of. In the order of their numbers in scenarios.ts.
import { FLAG_COLOR_NAMES, type FlagDesign, type FlagPattern, type FlagSign } from '../sim/looks';
import { BANNER_FROM } from './scenarios';

type Color = (typeof FLAG_COLOR_NAMES)[number];
const at = (c: Color): number => FLAG_COLOR_NAMES.indexOf(c);
const b = (pattern: FlagPattern, field: Color, second: Color, third: Color, sign: FlagSign = 'none', signColor: Color = 'White'): FlagDesign => ({ pattern, colors: [at(field), at(second), at(third)], sign, signColor: at(signColor) });

export const BANNERS: readonly FlagDesign[] = [
  b('quarters', 'Red', 'White', 'White'), // Denmark: the painted shield
  b('triangle', 'Red', 'Navy', 'Yellow'), // Norway
  b('plain', 'Navy', 'Navy', 'Navy', 'crown', 'Yellow'), // Svitjod
  b('two', 'Sky blue', 'White', 'White', 'mountain', 'Navy'), // Iceland
  b('columns', 'Blue', 'Yellow', 'Blue'), // West Francia
  b('three', 'Yellow', 'Red', 'Yellow', 'crown', 'White'), // East Francia
  b('diagonal', 'Red', 'Navy', 'Yellow'), // Kievan Rus
  b('quarters', 'Violet', 'Yellow', 'Yellow', 'crown', 'Yellow'), // Byzantium
  b('three', 'White', 'Pine', 'Red', 'horseshoe', 'Yellow'), // Bulgaria
  b('plain', 'Yellow', 'Yellow', 'Yellow', 'shield', 'Red'), // Wessex
  b('saltire', 'Red', 'Yellow', 'Yellow', 'shield', 'Navy'), // Danelaw
  b('saltire', 'Blue', 'White', 'White'), // Alba
  b('plain', 'Pine', 'Pine', 'Pine', 'tree', 'Yellow'), // Ireland
  b('three', 'White', 'Sky blue', 'White', 'anchor', 'Red'), // Frisia
  b('two', 'Yellow', 'Navy', 'Navy', 'tower', 'Red'), // Lotharingia
  b('diagonal', 'White', 'Red', 'Yellow'), // Burgundy
  b('three', 'Blue', 'Red', 'Green', 'star', 'Yellow'), // Sapmi
  b('two', 'White', 'Blue', 'Blue', 'tree', 'Pine'), // Tavastland
  b('two', 'Grey', 'White', 'White', 'anchor', 'Navy'), // Kvenland
  b('three', 'Navy', 'Grey', 'White', 'star', 'Yellow'), // Estonia
  b('columns', 'Red', 'White', 'Red', 'anchor', 'Red'), // Kurland
  b('three', 'Yellow', 'Green', 'Red', 'horseshoe', 'White'), // Lithuania
  b('two', 'White', 'Red', 'Red', 'crown', 'Yellow'), // Polania
  b('quarters', 'Pine', 'Orange', 'Orange'), // Wendland
  b('triangle', 'Sky blue', 'Orange', 'White', 'star', 'Navy'), // Khazaria
  b('quarters', 'White', 'Red', 'Red', 'shield', 'Red'), // Great Moravia
  b('plain', 'Blue', 'Blue', 'Blue', 'mountain', 'White'), // Nitra
  b('columns', 'Navy', 'White', 'Red', 'shield', 'Navy'), // Moselgau
  b('two', 'Red', 'White', 'White', 'mountain', 'Pine'), // Carantania
  b('diagonal', 'Yellow', 'Navy', 'White'), // Alemannia
  b('plain', 'Orange', 'Orange', 'Orange', 'star', 'Red'), // Berzitia
  b('three', 'Red', 'Blue', 'White', 'tower', 'Yellow'), // Serbia
  b('plain', 'Green', 'Green', 'Green', 'tree', 'White'), // Derevia
  b('two', 'Navy', 'Grey', 'Grey', 'star', 'White'), // Abbasid Caliphate
  b('canton', 'White', 'Sky blue', 'Pine'), // Sclavinia
  b('plain', 'Red', 'Red', 'Red', 'mountain', 'Navy'), // Arbanon
  b('columns', 'Brown', 'Yellow', 'Brown', 'tree', 'Pine'), // Vlachia
  b('three', 'Red', 'White', 'Green', 'horseshoe', 'Brown'), // Levedia
  b('columns', 'Pine', 'White', 'Red', 'crown', 'Yellow'), // Italy
  b('quarters', 'Yellow', 'Red', 'Red', 'tower', 'Red'), // Benevento
  b('triangle', 'White', 'Green', 'Pine', 'star', 'White'), // Aghlabid Emirate
  b('two', 'Brown', 'Yellow', 'Yellow', 'horseshoe', 'White'), // Avaria
  b('quarters', 'Red', 'White', 'White', 'star', 'Yellow'), // Croatia
  b('three', 'White', 'Blue', 'Red', 'mountain', 'White'), // Carniola
  b('diagonal', 'Blue', 'Yellow', 'White'), // Bosna
  b('plain', 'Violet', 'Violet', 'Violet', 'mountain', 'White'), // Duklja
  b('two', 'Violet', 'White', 'White', 'tower', 'Navy'), // Rascia
  b('two', 'Yellow', 'Blue', 'Blue', 'shield', 'White'), // Gautland
  b('plain', 'Sky blue', 'Sky blue', 'Sky blue', 'tree', 'White'), // Jamtaland
];
/** the banner behind a flag number, for those that are not on the flag sheet */
export const bannerOf = (flag: number): FlagDesign | undefined => (flag >= BANNER_FROM ? BANNERS[flag - BANNER_FROM] : undefined);
