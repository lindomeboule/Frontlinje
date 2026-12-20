import { Delaunay } from 'd3-delaunay';
import { PROVINCE_SPACING_KM, START_MORALE } from './balance';
import { makeNames } from './names';
import { randInt, type RngState } from './rng';
import type { Edge, Province, Terrain } from './types';

export interface GeneratedMap {
  width: number;
  height: number;
  provinces: Province[];
}

const LLOYD_ROUNDS = 2;

function centroid(poly: ArrayLike<[number, number] | number[]>): [number, number] {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[i + 1];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  return [cx / (3 * a), cy / (3 * a)];
}

/** Provinces as Voronoi cells of relaxed random points on a rectangular landmass. */
export function generateMap(s: RngState, provinceCount: number): GeneratedMap {
  const n = provinceCount;
  const width = Math.round(Math.sqrt(n * 1.5)) * PROVINCE_SPACING_KM;
  const height = Math.max(1, Math.round(Math.sqrt(n / 1.5))) * PROVINCE_SPACING_KM;

  let points: [number, number][] = [];
  const taken = new Set<number>();
  while (points.length < n) {
    const x = randInt(s, 1, width - 1);
    const y = randInt(s, 1, height - 1);
    if (taken.has(x * 100000 + y)) continue;
    taken.add(x * 100000 + y);
    points.push([x, y]);
  }

  const bounds: [number, number, number, number] = [0, 0, width, height];
  let voronoi = Delaunay.from(points).voronoi(bounds);
  for (let round = 0; round < LLOYD_ROUNDS; round++) {
    points = points.map((p, i) => {
      const cell = voronoi.cellPolygon(i);
      return cell ? centroid(cell) : p;
    });
    voronoi = Delaunay.from(points).voronoi(bounds);
  }

  const names = makeNames(s, n);
  const provinces: Province[] = [];
  for (let i = 0; i < n; i++) {
    const cell = voronoi.cellPolygon(i);
    const ring = cell.slice(0, -1);
    const onEdge = ring.some(([x, y]) => x <= 0.5 || y <= 0.5 || x >= width - 0.5 || y >= height - 0.5);
    let terrain: Terrain = 'coast';
    const roll = randInt(s, 1, 100);
    if (!onEdge) terrain = roll <= 50 ? 'plain' : roll <= 80 ? 'forest' : 'mountain';
    const [cx, cy] = centroid(cell);
    provinces.push({
      id: i,
      name: names[i],
      center: [Math.round(cx), Math.round(cy)],
      polygon: ring.map(([x, y]) => [Math.round(x), Math.round(y)] as [number, number]),
      neighbors: [],
      terrain,
      owner: -1,
      morale: START_MORALE,
    });
  }

  const linked = new Set<number>();
  for (let i = 0; i < n; i++)
    for (const j of voronoi.neighbors(i)) {
      const a = Math.min(i, j), b = Math.max(i, j);
      if (a === b || linked.has(a * n + b)) continue;
      linked.add(a * n + b);
      const pa = provinces[a].center, pb = provinces[b].center;
      const km = Math.max(1, Math.round(Math.sqrt((pa[0] - pb[0]) ** 2 + (pa[1] - pb[1]) ** 2)));
      provinces[a].neighbors.push({ to: b, km });
      provinces[b].neighbors.push({ to: a, km });
    }
  const byId = (x: Edge, y: Edge) => x.to - y.to;
  for (const p of provinces) p.neighbors.sort(byId);

  return { width, height, provinces };
}
