// The maps a game can be started on: the whole world, a part of it, or a part of it with the countries of another year.
// Those are laid out on the same provinces, so roads, names and drawings are shared: a map says which countries there
// are, what land each has at the start, and leaves the rest of the world out of the game. The states of the USA have a land of their own (`worldOf`).
import { REGION_OF_PROVINCE, REGION_OF_STATE_PROVINCE } from './regions';
import { isPlayable, PLAYABLE_FROM, STATES, WORLD, type World } from './world';

export type MapId = 'world' | 'asia' | 'america' | 'europe1914' | 'russia1918' | 'europe1939' | 'states';
/** the provinces a map lies on */
export const worldOf = (id: MapId | undefined): World => (id === 'states' ? STATES : WORLD);

/** a country on a map: known by a country of the world map, whose number it has */
interface Country {
  /** its name then, when it was another */
  name?: string;
  /** countries whose whole land it has, and single provinces; the later lines of a map take from the earlier. Left out: its own land today */
  land?: string[];
  /** single provinces that are not its own on this map */
  without?: string[];
  capital?: string;
  /** its flag then: a number on the flag sheet after the countries of the world (see scripts/make-flags.mjs; the states' come last, add-state-flags.mjs) */
  flag?: number;
}

/** what the land beyond a map is called, and its colour */
export const OUTSIDE = 'Not on this map';
export const OUTSIDE_COLOR = '#c9bfa8';

export interface MapInfo {
  id: MapId;
  name: string;
  /** a line about it, for the choice of map */
  about: string;
  /** the first day: year, month (1–12), day */
  start: [number, number, number];
  maxPlayers: number;
  /** the country shown first when somebody chooses the map */
  lead: string;
}

export const MAPS: readonly MapInfo[] = [
  { id: 'world', name: 'The World', about: 'Every country on earth.', start: [1910, 1, 1], maxPlayers: 60, lead: 'Sweden' },
  { id: 'asia', name: 'Asia', about: 'From the Bosporus to the Pacific.', start: [1910, 1, 1], maxPlayers: 20, lead: 'Japan' },
  { id: 'america', name: 'America', about: 'Both continents, north to south.', start: [1910, 1, 1], maxPlayers: 8, lead: 'USA' },
  { id: 'europe1914', name: 'The Great War', about: 'Europe and its empires.', start: [1914, 8, 1], maxPlayers: 10, lead: 'France' },
  { id: 'russia1918', name: 'Russian Civil War', about: 'Reds, Whites and new states.', start: [1918, 6, 1], maxPlayers: 6, lead: 'Russia' },
  { id: 'europe1939', name: 'World War II', about: 'Europe and the Mediterranean.', start: [1939, 9, 1], maxPlayers: 10, lead: 'United Kingdom' },
  { id: 'states', name: 'Divided States', about: '48 states, Mexico and Central America.', start: [1910, 1, 1], maxPlayers: 24, lead: 'Texas' },
];
export const isMapId = (v: unknown): v is MapId => MAPS.some((m) => m.id === v);
export const mapInfo = (id: MapId | undefined): MapInfo => MAPS.find((m) => m.id === id) ?? MAPS[0];

/** the flags of other times, numbered on after the world's: the order is the sheet's */
export const OLD_FLAGS = ['German Empire', 'Austria-Hungary', 'Ottoman Empire', 'Russian Empire', 'Kingdom of Italy', 'Kingdom of Serbia', 'Soviet Russia', 'Volunteer Army', 'Siberian Government', 'Far Eastern Host', 'Alash', 'Turkestan', 'Yugoslavia', 'Kingdom of Romania', 'Kingdom of Bulgaria', 'Kingdom of Greece', 'Kingdom of Egypt', 'Kingdom of Hungary'] as const;
const flag = (name: (typeof OLD_FLAGS)[number]): number => WORLD.nations.length + OLD_FLAGS.indexOf(name);

const same = (...names: string[]): Record<string, Country> => Object.fromEntries(names.map((n) => [n, {}]));
const OVERSEAS = ['Guiana', 'Inini', 'Kourou'];
const NORTH_FINLAND = ['Inari', 'Sodankyla', 'Rovaniemi'];
const NORTH_SWEDEN = ['Kiruna', 'Jokkmokk', 'Gallivare'];
const EUROPEAN_RUSSIA = ['Muscovy', 'Rostov', 'Samara', 'Urals', 'Perm'];

const LAYOUT: Record<Exclude<MapId, 'world' | 'states'>, Record<string, Country>> = {
  asia: same(
    'Turkey', 'Israel', 'Lebanon', 'Palestine', 'Jordan', 'Kuwait', 'Iraq', 'Iran', 'Syria', 'Armenia', 'Azerbaijan', 'Georgia', 'Yemen', 'Saudi Arabia', 'Oman', 'United Arab Emirates', 'Qatar',
    'Russia', 'Sibiria', 'Amuria', 'Kazakhstan', 'Uzbekistan', 'Turkmenistan', 'Tajikistan', 'Kyrgyzstan', 'Turania', 'Afghanistan', 'Pakistan', 'India', 'Deccania', 'Nepal', 'Bhutan', 'Bangladesh', 'Sri Lanka',
    'China', 'Mongolia', 'Taiwan', 'North Korea', 'South Korea', 'Japan', 'Myanmar', 'Thailand', 'Laos', 'Cambodia', 'Vietnam', 'Malaysia', 'Brunei', 'Indonesia', 'Timor-Leste', 'Philippines', 'Papua New Guinea',
  ),
  america: same(
    'Canada', 'USA', 'Greenland', 'Mexico', 'Rupertia', 'Cascadia', 'Guatemala', 'Belize', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama', 'Cuba', 'Jamaica', 'Haiti', 'Dominican Republic', 'Puerto Rico', 'Bahamas', 'Trinidad and Tobago',
    'Colombia', 'Venezuela', 'Guyana', 'Suriname', 'Ecuador', 'Peru', 'Bolivia', 'Brazil', 'Amazonia', 'Paraguay', 'Uruguay', 'Argentina', 'Chile', 'Patagonia', 'Falkland Islands',
  ),
  europe1914: {
    ...same('Norway', 'Switzerland', 'Belgium', 'Luxembourg', 'Netherlands', 'Montenegro', 'Albania', 'Morocco'),
    France: { land: ['France', 'Algeria', 'Tunisia'], without: OVERSEAS },
    Austria: { name: 'Austria-Hungary', land: ['Austria', 'Hungary', 'Czechia', 'Slovakia', 'Slovenia', 'Croatia', 'Bosnia and Herzegovina', 'Lesser Poland', 'Galicia', 'Transylvania', 'Crisana', 'Banat', 'Maramures', 'Subotica', 'Zrenjanin'], flag: flag('Austria-Hungary') },
    Germany: { name: 'German Empire', land: ['Germany', 'Greater Poland', 'Silesia', 'Danzig', 'West Pomerania', 'Masuria', 'Lorraine', 'Klaipeda', 'Schleswig'], flag: flag('German Empire') },
    Russia: { name: 'Russian Empire', land: [...EUROPEAN_RUSSIA, 'Finland', ...NORTH_FINLAND, 'Estonia', 'Latvia', 'Lithuania', 'Belarus', 'Ukraine', 'Masovia', 'Lublin', 'Podlachia', 'Kuyavia', 'Moldova', 'Georgia', 'Armenia', 'Azerbaijan'], without: ['Galicia', 'Klaipeda'], flag: flag('Russian Empire') },
    Turkey: { name: 'Ottoman Empire', land: ['Turkey', 'Syria', 'Lebanon', 'Israel', 'Palestine'], flag: flag('Ottoman Empire') },
    'United Kingdom': { land: ['United Kingdom', 'Ireland'] },
    Italy: { land: ['Italy', 'Libya'], flag: flag('Kingdom of Italy') },
    Spain: {},
    Portugal: {},
    Sweden: { land: ['Sweden', ...NORTH_SWEDEN] },
    Denmark: { land: ['Denmark', 'Iceland'], without: ['Schleswig'] },
    Serbia: { land: ['Serbia', 'Kosovo', 'North Macedonia'], without: ['Subotica', 'Zrenjanin'], flag: flag('Kingdom of Serbia') },
    Romania: { without: ['Transylvania', 'Crisana', 'Banat', 'Maramures'], flag: flag('Kingdom of Romania') },
    Bulgaria: { flag: flag('Kingdom of Bulgaria') },
    Greece: { flag: flag('Kingdom of Greece') },
    Egypt: { flag: flag('Kingdom of Egypt') },
  },
  russia1918: {
    ...same('Estonia', 'Latvia', 'Lithuania', 'Georgia', 'Armenia', 'Azerbaijan', 'Turania', 'Mongolia', 'Moldova'),
    Turkmenistan: { land: ['Turkmenistan', 'Mangystau'] },
    Russia: { name: 'Soviet Russia', land: ['Muscovy', 'Perm', 'Samara', 'Vitebsk', 'Mogilev', 'Gomel', 'Bobruisk', 'Minsk'], capital: 'Muscovy', flag: flag('Soviet Russia') },
    // the Whites of the south go under the number of a country that is not on this map
    Cyprus: { name: 'Volunteer Army', land: ['Rostov', 'Donbas', 'Zaporozhye', 'Crimea', 'Kherson', 'Uralsk', 'Atyrau', 'Aktobe'], capital: 'Rostov', flag: flag('Volunteer Army') },
    Sibiria: { name: 'Siberian Government', land: ['Sibiria', 'Urals', 'Yamal', 'Ob', 'Yenisei', 'Evenkia'], flag: flag('Siberian Government') },
    Amuria: { name: 'Far Eastern Host', land: ['Amuria', 'Okhotsk', 'Vilyuy', 'Yakutia'], flag: flag('Far Eastern Host') },
    Ukraine: { without: ['Donbas', 'Zaporozhye', 'Crimea', 'Kherson'] },
    Poland: { land: ['Poland', 'Grodno', 'Lida', 'Pinsk'] },
    Finland: { land: ['Finland', ...NORTH_FINLAND] },
    Romania: { flag: flag('Kingdom of Romania') },
    Kazakhstan: { name: 'Alash', without: ['Uralsk', 'Atyrau', 'Aktobe', 'Mangystau'], flag: flag('Alash') },
    Uzbekistan: { name: 'Turkestan', land: ['Uzbekistan', 'Kyrgyzstan', 'Tajikistan'], flag: flag('Turkestan') },
  },
  europe1939: {
    ...same('Norway', 'Switzerland', 'Belgium', 'Luxembourg', 'Netherlands', 'Denmark', 'Iceland', 'Ireland', 'Estonia', 'Latvia', 'Morocco', 'Turkey', 'Portugal', 'United Kingdom', 'Slovakia', 'Bulgaria'),
    France: { land: ['France', 'Algeria', 'Tunisia', 'Syria', 'Lebanon'], without: OVERSEAS },
    Germany: { land: ['Germany', 'Austria', 'Czechia', 'Silesia', 'West Pomerania', 'Masuria', 'Klaipeda'], flag: flag('German Empire') },
    Poland: { land: ['Poland', 'Grodno', 'Lida', 'Pinsk', 'Volhynia', 'Galicia', 'Vilnius'], without: ['Silesia', 'West Pomerania', 'Masuria'] },
    Russia: { name: 'Soviet Union', land: [...EUROPEAN_RUSSIA, 'Belarus', 'Ukraine', 'Georgia', 'Armenia', 'Azerbaijan'], without: ['Grodno', 'Lida', 'Pinsk', 'Volhynia', 'Galicia'], flag: flag('Soviet Russia') },
    Lithuania: { without: ['Vilnius', 'Klaipeda'], capital: 'Kaunas' },
    Finland: { land: ['Finland', ...NORTH_FINLAND] },
    Sweden: { land: ['Sweden', ...NORTH_SWEDEN] },
    Hungary: { flag: flag('Kingdom of Hungary') },
    Romania: { land: ['Romania', 'Moldova'], flag: flag('Kingdom of Romania') },
    Serbia: { name: 'Yugoslavia', land: ['Serbia', 'Croatia', 'Slovenia', 'Bosnia and Herzegovina', 'Montenegro', 'North Macedonia', 'Kosovo'], flag: flag('Yugoslavia') },
    Italy: { land: ['Italy', 'Albania', 'Libya'], flag: flag('Kingdom of Italy') },
    Greece: { flag: flag('Kingdom of Greece') },
    Spain: {},
    Egypt: { flag: flag('Kingdom of Egypt') },
  },
};

export interface MapLayout {
  info: MapInfo;
  /** the country each province belongs to at the start; -1: not on this map */
  owners: readonly number[];
  /** by country number; the world's own name where it has no other */
  names: readonly string[];
  /** by country number, its place on the flag sheet */
  flags: readonly number[];
  capitals: readonly (number | undefined)[];
  /** the countries of this map */
  nations: readonly number[];
  /** provinces each country starts with (0: not on this map) */
  sizes: readonly number[];
  /** the land of the map, in km */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** the number of a country that is not on this map: it stands as the owner of all land outside it (-1 on the world map) */
  nowhere: number;
  /** the region of each province, for those regions that lie whole on this map; -1: none */
  regions: readonly number[];
}

const provinceId = new Map(WORLD.provinces.map((p) => [p.name, p.id]));
const nationId = new Map(WORLD.nations.map((n, i) => [n.name, i]));
/** the provinces of a country, or the one province; a country goes before a province of its name */
function landOf(name: string): number[] {
  const n = nationId.get(name), p = provinceId.get(name);
  if (n !== undefined) return WORLD.nations[n].provinces;
  if (p !== undefined) return [p];
  throw new Error(`No land called ${name}`);
}

/** every state and country as it is, with the land outside for the last nation */
function layStates(): MapLayout {
  const nowhere = STATES.nations.length - 1, owners = STATES.provinces.map((p) => (p.nation === nowhere ? -1 : p.nation));
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of STATES.provinces) if (p.nation !== nowhere) for (const poly of p.shape) for (const [x, y] of poly[0]) (box.x0 = Math.min(box.x0, x)), (box.x1 = Math.max(box.x1, x)), (box.y0 = Math.min(box.y0, y)), (box.y1 = Math.max(box.y1, y));
  return {
    info: mapInfo('states'), owners, nowhere, box, regions: REGION_OF_STATE_PROVINCE,
    names: STATES.nations.map((n, i) => (i === nowhere ? OUTSIDE : n.name)), flags: STATES.nations.map((n, i) => nationId.get(n.name === 'Georgia' ? '' : n.name) ?? (i === nowhere ? 0 : WORLD.nations.length + OLD_FLAGS.length + i)),
    capitals: STATES.nations.map((n) => n.capital), nations: STATES.nations.map((_, i) => i).filter((i) => i !== nowhere), sizes: STATES.nations.map((n, i) => (i === nowhere ? 0 : n.provinces.length)),
  };
}

function lay(id: MapId): MapLayout {
  if (id === 'states') return layStates();
  const names = WORLD.nations.map((n) => n.name), flags = names.map((_, i) => i), capitals = WORLD.nations.map((n) => n.capital);
  let owners = WORLD.provinces.map((p) => p.nation);
  if (id !== 'world') {
    const layout = Object.entries(LAYOUT[id]);
    owners = owners.map(() => -1);
    const give = (land: string[], n: number) => { for (const l of land) for (const p of landOf(l)) owners[p] = n; };
    // whole countries first, single provinces after, so that the order of the list does not matter
    for (const [key, c] of layout) give((c.land ?? [key]).filter((l) => nationId.has(l)), nationId.get(key)!);
    for (const [key, c] of layout) for (const w of c.without ?? []) for (const p of landOf(w)) if (owners[p] === nationId.get(key)) owners[p] = -1;
    for (const [key, c] of layout) give((c.land ?? []).filter((l) => !nationId.has(l)), nationId.get(key)!);
    for (const [key, c] of layout) {
      const n = nationId.get(key)!;
      if (c.name) names[n] = c.name;
      if (c.flag !== undefined) flags[n] = c.flag;
      if (c.capital) capitals[n] = provinceId.get(c.capital);
    }
  }
  const sizes = names.map(() => 0);
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  owners.forEach((o, p) => {
    if (o < 0) return;
    sizes[o]++;
    for (const poly of WORLD.provinces[p].shape) for (const [x, y] of poly[0]) (box.x0 = Math.min(box.x0, x)), (box.x1 = Math.max(box.x1, x)), (box.y0 = Math.min(box.y0, y)), (box.y1 = Math.max(box.y1, y));
  });
  // a region counts when it lies whole on the map and nobody holds all of it from the start
  const half = new Set(owners.flatMap((o, p) => (o < 0 ? [REGION_OF_PROVINCE[p]] : [])));
  if (id !== 'world') for (const r of new Set(REGION_OF_PROVINCE)) if (new Set(owners.filter((_, p) => REGION_OF_PROVINCE[p] === r)).size === 1) half.add(r);
  const nowhere = id === 'world' ? -1 : sizes.indexOf(0);
  if (nowhere >= 0) names[nowhere] = OUTSIDE;
  return { nowhere, regions: REGION_OF_PROVINCE.map((r) => (half.has(r) ? -1 : r)), info: mapInfo(id), owners, names, flags, capitals, nations: sizes.flatMap((n, i) => (n ? [i] : [])), sizes, box };
}

const made = new Map<MapId, MapLayout>();
export function layoutOf(id: MapId = 'world'): MapLayout {
  let l = made.get(id);
  if (!l) made.set(id, (l = lay(id)));
  return l;
}

/** who holds each province at the start, the land outside included */
export const startOwners = (id: MapId = 'world'): number[] => {
  const l = layoutOf(id);
  return l.owners.map((o) => (o < 0 ? l.nowhere : o));
};

/** the number of the country a map opens on */
export const leadOf = (id: MapId = 'world'): number => worldOf(id).nations.findIndex((n) => n.name === mapInfo(id).lead);

/** a country with too little land on a map is always led by the computer there */
export const playableOn = (nation: number, id: MapId = 'world'): boolean => (id === 'world' ? isPlayable(nation) : (layoutOf(id).sizes[nation] ?? 0) >= PLAYABLE_FROM);
