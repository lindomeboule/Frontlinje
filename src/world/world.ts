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
}

export interface WorldNation {
  /** English country name */
  name: string;
  /** ISO 3166 numeric code from the source map, or the source name when the country has none */
  code: string;
  provinces: number[];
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
}

/** The fixed world map, built by scripts/gen-world.mjs from data/countries-110m.json. */
export const WORLD = data as World;
