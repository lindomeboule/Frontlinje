import { Delaunay } from 'd3-delaunay';
import { PROVINCE_SPACING_KM, RESOURCE_ODDS, SAIL_MAX_KM, START_MORALE } from './balance';
import { makeNames } from './names';
import { segmentsCross } from './rivers';
import { randInt, type RngState } from './rng';
import { RESOURCES, type Edge, type Province, type Resource, type Terrain } from './types';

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

/** Smooth pseudo-random value in 0..1 for a point; basic arithmetic only, so every engine agrees. */
function valueNoise(seed: number, x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const corner = (ix: number, iy: number) => {
    let h = (Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ seed) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = corner(x0, y0) + (corner(x0 + 1, y0) - corner(x0, y0)) * sx;
  const bottom = corner(x0, y0 + 1) + (corner(x0 + 1, y0 + 1) - corner(x0, y0 + 1)) * sx;
  return top + (bottom - top) * sy;
}

/**
 * Provinces as Voronoi cells of relaxed random points. More cells are made than needed; the land
 * is grown cell by cell from the most land-like one, so it is one connected continent with bays,
 * peninsulas and the odd lake, and everything else is sea.
 */
export function generateMap(s: RngState, provinceCount: number): GeneratedMap {
  const n = provinceCount;
  const cells = n * 2 + Math.ceil(4 * Math.sqrt(n * 2)) + 4;
  const fullW = Math.round(Math.sqrt(cells * 1.5)) * PROVINCE_SPACING_KM;
  const fullH = Math.max(1, Math.round(Math.sqrt(cells / 1.5))) * PROVINCE_SPACING_KM;

  let points: [number, number][] = [];
  const taken = new Set<number>();
  while (points.length < cells) {
    const x = randInt(s, 1, fullW - 1);
    const y = randInt(s, 1, fullH - 1);
    if (taken.has(x * 100000 + y)) continue;
    taken.add(x * 100000 + y);
    points.push([x, y]);
  }

  const bounds: [number, number, number, number] = [0, 0, fullW, fullH];
  let voronoi = Delaunay.from(points).voronoi(bounds);
  for (let round = 0; round < LLOYD_ROUNDS; round++) {
    points = points.map((p, i) => {
      const cell = voronoi.cellPolygon(i);
      return cell ? centroid(cell) : p;
    });
    voronoi = Delaunay.from(points).voronoi(bounds);
  }

  // how much each cell wants to be land: rolling noise, fading towards the rim
  const noiseSeed = randInt(s, 0, 0x7fffffff);
  const scale = Math.max(fullW, fullH) / 3.2;
  const rings: [number, number][][] = [];
  const score: number[] = [];
  for (let i = 0; i < cells; i++) {
    const ring = voronoi.cellPolygon(i).slice(0, -1).map(([x, y]) => [Math.round(x), Math.round(y)] as [number, number]);
    rings.push(ring);
    const [x, y] = points[i];
    const dx = (x - fullW / 2) / (fullW / 2), dy = (y - fullH / 2) / (fullH / 2);
    const onRim = ring.some(([px, py]) => px <= 0 || py <= 0 || px >= fullW || py >= fullH);
    score.push(
      valueNoise(noiseSeed, x / scale, y / scale) +
        0.5 * valueNoise(noiseSeed + 1, (x * 2.3) / scale, (y * 2.3) / scale) -
        0.9 * (dx * dx + dy * dy) -
        (onRim ? 1000 : 0),
    );
  }
  let first = 0;
  for (let i = 1; i < cells; i++) if (score[i] > score[first]) first = i;
  const isLand: boolean[] = new Array(cells).fill(false);
  const frontier = new Set<number>([first]);
  for (let count = 0; count < n; count++) {
    let best = -1;
    for (const c of frontier) if (best === -1 || score[c] > score[best] || (score[c] === score[best] && c < best)) best = c;
    frontier.delete(best);
    isLand[best] = true;
    for (const j of voronoi.neighbors(best)) if (!isLand[j]) frontier.add(j);
  }

  const cellOf: number[] = [];
  const idOf: number[] = new Array(cells).fill(-1);
  for (let i = 0; i < cells; i++)
    if (isLand[i]) {
      idOf[i] = cellOf.length;
      cellOf.push(i);
    }
  let minX = fullW, minY = fullH, maxX = 0, maxY = 0;
  for (const c of cellOf)
    for (const [x, y] of rings[c]) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }

  // a province is coast when one of its sides has no land on the other side
  const sideUses = new Map<string, number>();
  const sides = (ring: [number, number][]) =>
    ring
      .map((a, i) => [a, ring[(i + 1) % ring.length]] as const)
      .filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1])
      .map(([a, b]) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`));
  for (const c of cellOf) for (const k of sides(rings[c])) sideUses.set(k, (sideUses.get(k) ?? 0) + 1);

  const names = makeNames(s, n);
  const provinces: Province[] = [];
  for (let i = 0; i < n; i++) {
    const c = cellOf[i];
    const byTheSea = sides(rings[c]).some((k) => sideUses.get(k) === 1);
    let terrain: Terrain = 'coast';
    const roll = randInt(s, 1, 100);
    if (!byTheSea) terrain = roll <= 50 ? 'plain' : roll <= 80 ? 'forest' : 'mountain';
    let pick = randInt(s, 1, 100);
    let resource: Resource = 'food';
    for (const r of RESOURCES) {
      if (pick <= RESOURCE_ODDS[terrain][r]) {
        resource = r;
        break;
      }
      pick -= RESOURCE_ODDS[terrain][r];
    }
    const [cx, cy] = centroid(voronoi.cellPolygon(c));
    provinces.push({
      id: i,
      name: names[i],
      center: [Math.round(cx) - minX, Math.round(cy) - minY],
      polygon: rings[c].map(([x, y]) => [x - minX, y - minY] as [number, number]),
      neighbors: [],
      terrain,
      owner: -1,
      morale: START_MORALE,
      resource,
      buildings: [],
      construction: null,
      recruiting: null,
    });
  }

  const linked = new Set<number>();
  for (let i = 0; i < n; i++)
    for (const cj of voronoi.neighbors(cellOf[i])) {
      const j = idOf[cj];
      if (j === -1) continue;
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
  // about half of the links carry a track; drawn last so the maps keep their shape
  for (const p of provinces)
    for (const e of p.neighbors)
      if (p.id < e.to && randInt(s, 1, 100) <= 50) {
        e.track = true;
        provinces[e.to].neighbors.find((b) => b.to === p.id)!.track = true;
      }

  const width = maxX - minX, height = maxY - minY;

  // three rivers, straight across the map; drawn from a stream of their own, seeded from the current state
  // and leaving it where it is, so that the owners, terrain and resources of every seed stay as they were
  const river: RngState = { rng: s.rng };
  const rivers: [[number, number], [number, number]][] = [];
  for (let k = 0; k < 3; k++) {
    const a = randInt(river, 1, Math.max(1, (k % 2 === 0 ? width : height) - 1));
    const b = randInt(river, 1, Math.max(1, (k % 2 === 0 ? width : height) - 1));
    rivers.push(k % 2 === 0 ? [[a, 0], [b, height]] : [[0, a], [width, b]]);
  }
  for (const p of provinces)
    for (const e of p.neighbors) {
      if (p.id > e.to) continue;
      const q = provinces[e.to];
      if (!rivers.some(([c, d]) => segmentsCross(p.center, q.center, c, d))) continue;
      e.river = true;
      q.neighbors.find((b) => b.to === p.id)!.river = true;
    }

  // what a fleet can reach: the other coastal provinces within sailing distance, nearest first by id
  const coasts = provinces.filter((p) => p.terrain === 'coast');
  for (const p of coasts) {
    const reach = coasts
      .filter((o) => {
        const dx = o.center[0] - p.center[0], dy = o.center[1] - p.center[1];
        return o.id !== p.id && Math.sqrt(dx * dx + dy * dy) <= SAIL_MAX_KM;
      })
      .map((o) => o.id);
    if (reach.length) p.sails = reach;
  }

  return { width, height, provinces };
}
