import states from './statesData.json';
import data from './worldData.json';

/** A point on the world map, in km (Natural Earth projection, roughly true at the equator). */
export type Point = [number, number];
/** Outer ring first, then holes. Rings are closed (last point equals the first). */
export type Polygon = Point[][];

export interface WorldLink {
  to: number;
  /** centre-to-centre distance */
  km: number;
  /** a sea crossing between landmasses */
  sea?: true;
  /** a track runs beside the main road (land links only, set on both sides) */
  track?: true;
  /** the line between the two centres crosses a major river (land links only, set on both sides) */
  river?: true;
}

export interface WorldProvince {
  id: number;
  /** English, unique: "North Sweden", or the country's name when it is a single province */
  name: string;
  nation: number;
  center: Point;
  areaKm2: number;
  links: WorldLink[];
  /** one or more polygons: the main land and any small islands that belong to it */
  shape: Polygon[];
  /**
   * Coastal provinces only: the other coastal provinces this one's ships can sail to (by water within 2,000 km of sailing,
   * centres within 1,500 km), ascending, symmetric. Absent on inland provinces and where nothing can be reached.
   */
  sails?: number[];
}

export interface WorldNation {
  /** English country name */
  name: string;
  /** ISO 3166 numeric code from the source map, or the source name when the country has none */
  code: string;
  provinces: number[];
  /** the province its capital lies in, and that city's name */
  capital?: number;
  city?: string;
  /** the country as it is at the start: the union of its provinces */
  outline: Polygon[];
}

export interface World {
  source: string;
  width: number;
  height: number;
  nations: WorldNation[];
  provinces: WorldProvince[];
  /** the coastline of all land */
  land: Polygon[];
  /** major rivers, simplified, for drawing (projected km, integers, same frame as province centres) */
  rivers?: Point[][];
}

/** The fixed world map, built by scripts/gen-world.mjs from data/countries-110m.json. */
export const WORLD = data as World;
/** The 48 states that lie together, each a nation, then the countries from Mexico to Panama, and last the land round them that nobody has: built by scripts/gen-states.mjs. */
export const STATES = states as unknown as World;

/** 3: six to twelve provinces a nation, by its size (2 had eight each, 1 five). Saves and stored matches made on another map are closed. */
export const WORLD_MAP_VERSION = 3;

/** a nation with fewer provinces than this is always led by the computer */
export const PLAYABLE_FROM = 8;
export const isPlayable = (nation: number, world: World = WORLD): boolean => (world.nations[nation]?.provinces.length ?? 0) >= PLAYABLE_FROM;

/** what a person is told about a game that was played on an older map */
export const OLD_MAP_TEXT = 'This game was played on an older map.';
