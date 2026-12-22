// One-off, kept for the record: adds `sails` to the coastal provinces in src/world/worldData.json.
// sails = the other coastal provinces reachable by water within 2,000 km of sailing whose centres are within 1,500 km.
// Only `sails` is written (deleted first, so running it again gives the same file); geometry, names and ids stay.
// The water is a 10 km raster of the 1:110m land outline, so a strait narrower than that is closed and a sea the outline
// shuts off (the Black Sea, the Caspian) is its own sea.
// Usage: node scripts/add-sea-reach.mjs [src/world/worldData.json]
import { readFileSync, writeFileSync } from 'node:fs';

const worldFile = process.argv[2] ?? 'src/world/worldData.json';
const CELL = 10; // km
const MAX_SAIL_KM = 2000;
const SAIL_MAX_KM = 1500;
const world = JSON.parse(readFileSync(worldFile, 'utf8'));

const W = Math.ceil(world.width / CELL) + 2;
const H = Math.ceil(world.height / CELL) + 2;
const land = new Uint8Array(W * H);

// ---- rasterise the land by scanline at cell centres (even-odd over a polygon's outer ring and holes)
for (const poly of world.land) {
  let y0 = Infinity, y1 = -Infinity;
  for (const ring of poly) for (const [, y] of ring) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (let cy = Math.max(0, Math.floor(y0 / CELL)); cy <= Math.min(H - 1, Math.floor(y1 / CELL)); cy++) {
    const yc = (cy + 0.5) * CELL;
    const xs = [];
    for (const ring of poly) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const [ax, ay] = ring[i], [bx, by] = ring[i + 1];
        if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] / CELL - 0.5));
      const to = Math.min(W - 1, Math.floor(xs[k + 1] / CELL - 0.5));
      for (let cx = from; cx <= to; cx++) land[cy * W + cx] = 1;
    }
  }
}

// ---- coastal provinces, by the rule createWorldGame uses
const line = new Set();
for (const poly of world.land) for (const [x, y] of poly[0]) line.add(`${x},${y}`);
const coastal = [];
const coastVertices = new Map();
for (const p of world.provinces) {
  const verts = [];
  for (const poly of p.shape) for (const [x, y] of poly[0]) if (line.has(`${x},${y}`)) verts.push([x, y]);
  if (verts.length >= 2 || p.links.some((l) => l.sea)) {
    coastal.push(p.id);
    coastVertices.set(p.id, verts.length ? verts : p.shape.flatMap((poly) => poly[0]));
  }
}

// ---- seeds: water cells within 2 cells of a coastline vertex (widening if there are none)
function seedsOf(id) {
  for (const reach of [2, 4, 8]) {
    const out = new Set();
    for (const [x, y] of coastVertices.get(id)) {
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        if (!land[ny * W + nx]) out.add(ny * W + nx);
      }
    }
    if (out.size) return [...out];
  }
  return [];
}
const seeds = new Map();
const owners = new Map(); // cell -> coastal provinces seeded there
for (const id of coastal) {
  const s = seedsOf(id);
  seeds.set(id, s);
  for (const c of s) { if (!owners.has(c)) owners.set(c, []); owners.get(c).push(id); }
}

// ---- Dijkstra over water cells, 8-connected, 10 per straight step and 14 per diagonal, bucketed by cost
const dist = new Int32Array(W * H).fill(-1);
const STEPS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
const LIMIT = (MAX_SAIL_KM / CELL) * 10;
function reachFrom(id) {
  const touched = [];
  const buckets = Array.from({ length: LIMIT + 15 }, () => null);
  const push = (c, d) => { (buckets[d] ??= []).push(c); };
  for (const c of seeds.get(id)) { dist[c] = 0; touched.push(c); push(c, 0); }
  const found = new Set();
  for (let d = 0; d <= LIMIT; d++) {
    const b = buckets[d];
    if (!b) continue;
    for (let i = 0; i < b.length; i++) {
      const c = b[i];
      if (dist[c] !== d) continue;
      for (const q of owners.get(c) ?? []) if (q !== id) found.add(q);
      const cx = c % W, cy = (c - cx) / W;
      for (const [dx, dy, w] of STEPS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (land[n]) continue;
        const nd = d + w;
        if (nd > LIMIT) continue;
        if (dist[n] === -1) touched.push(n);
        if (dist[n] === -1 || nd < dist[n]) { dist[n] = nd; push(n, nd); }
      }
    }
    buckets[d] = null;
  }
  for (const c of touched) dist[c] = -1;
  return found;
}

const reach = new Map();
for (const id of coastal) reach.set(id, reachFrom(id));

for (const p of world.provinces) delete p.sails;
let total = 0, withList = 0;
for (const id of coastal) {
  const p = world.provinces[id];
  const list = [];
  for (const q of reach.get(id)) {
    if (!reach.get(q).has(id)) continue; // symmetric: found from both sides
    const c = world.provinces[q].center;
    if (Math.hypot(c[0] - p.center[0], c[1] - p.center[1]) > SAIL_MAX_KM) continue;
    list.push(q);
  }
  list.sort((a, b) => a - b);
  if (list.length) { p.sails = list; withList++; total += list.length; }
}
writeFileSync(worldFile, JSON.stringify(world));
console.log(`${coastal.length} coastal provinces, ${withList} with sails, mean list length ${(total / Math.max(1, withList)).toFixed(1)}`);
