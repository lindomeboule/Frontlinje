// One-off, kept for the record: adds `sails` to the coastal provinces in src/world/worldData.json.
// sails = the other coastal provinces reachable by water within 2,000 km of sailing whose centres are within 1,500 km.
// Only `sails` is written (deleted first, so running it again gives the same file); geometry, names and ids stay.
// The water is a 10 km raster of the 1:110m land outline, so a strait narrower than that is closed and a sea the outline
// shuts off is its own sea. (The Black Sea stays open to the Aegean through the Bosphorus gap, as in life.)
// A province has ONE sea: the water cluster holding its seed cell nearest the province centre (ties: the largest cluster),
// so a province touching two seas (Panama, Suez, Kra) does not join them.
// Usage: node scripts/add-sea-reach.mjs [src/world/worldData.json]
import { readFileSync, writeFileSync } from 'node:fs';

const worldFile = process.argv[2] ?? 'src/world/worldData.json';
const CELL = 10; // km
const MAX_SAIL_KM = 2000;
const SAIL_MAX_KM = 1500;
const LOCAL_SEA_KM = 400; // seeds of one province farther than this by water from its main seed are another sea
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

// ---- water clusters (8-connected, as the sailing is)
const cluster = new Int32Array(W * H).fill(-1);
const clusterSize = [];
for (let start = 0; start < W * H; start++) {
  if (land[start] || cluster[start] !== -1) continue;
  const id = clusterSize.length;
  const stack = [start];
  cluster[start] = id;
  let n = 0;
  while (stack.length) {
    const c = stack.pop();
    n++;
    const cx = c % W, cy = (c - cx) / W;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const m = ny * W + nx;
      if (!land[m] && cluster[m] === -1) { cluster[m] = id; stack.push(m); }
    }
  }
  clusterSize.push(n);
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
/** Dijkstra from the start cells over water, up to `limit` (in tenths of a cell... cost units); calls visit(cell, cost) once per settled cell */
function flood(starts, limit, visit) {
  const touched = [];
  const buckets = Array.from({ length: limit + 15 }, () => null);
  const push = (c, d) => { (buckets[d] ??= []).push(c); };
  for (const c of starts) { dist[c] = 0; touched.push(c); push(c, 0); }
  for (let d = 0; d <= limit; d++) {
    const b = buckets[d];
    if (!b) continue;
    for (let i = 0; i < b.length; i++) {
      const c = b[i];
      if (dist[c] !== d) continue;
      visit(c, d);
      const cx = c % W, cy = (c - cx) / W;
      for (const [dx, dy, w] of STEPS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (land[n]) continue;
        const nd = d + w;
        if (nd > limit) continue;
        if (dist[n] === -1) touched.push(n);
        if (dist[n] === -1 || nd < dist[n]) { dist[n] = nd; push(n, nd); }
      }
    }
    buckets[d] = null;
  }
  for (const c of touched) dist[c] = -1;
}
const LIMIT = (MAX_SAIL_KM / CELL) * 10;
const LOCAL = (LOCAL_SEA_KM / CELL) * 10;
function reachFrom(id) {
  const found = new Set();
  flood(seeds.get(id), LIMIT, (c) => { for (const q of owners.get(c) ?? []) if (q !== id) found.add(q); });
  return found;
}

function oneSea(id, cells) {
  const [px, py] = world.provinces[id].center;
  let best = -1, bestD = Infinity;
  for (const c of cells) {
    const cx = c % W, cy = (c - cx) / W;
    const d = Math.hypot((cx + 0.5) * CELL - px, (cy + 0.5) * CELL - py);
    if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && clusterSize[cluster[c]] > clusterSize[best])) { bestD = d; best = cluster[c]; }
  }
  const inCluster = cells.filter((c) => cluster[c] === best);
  // the world ocean is one cluster, so also keep only the seeds within a short sail of the anchor: a province on an isthmus
  // (Panama, Suez, Kra) has coasts on two seas that are joined only by thousands of km of water
  let anchor = -1;
  bestD = Infinity;
  for (const c of inCluster) {
    const cx = c % W, cy = (c - cx) / W;
    const d = Math.hypot((cx + 0.5) * CELL - px, (cy + 0.5) * CELL - py);
    if (d < bestD) { bestD = d; anchor = c; }
  }
  const near = new Set(inCluster);
  const keep = new Set();
  flood([anchor], LOCAL, (c) => { if (near.has(c)) keep.add(c); });
  return inCluster.filter((c) => keep.has(c));
}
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
    if (out.size) return oneSea(id, [...out]);
  }
  return [];
}
// ---- Dijkstra over water cells, 8-connected, 10 per straight step and 14 per diagonal, bucketed by cost
const dist = new Int32Array(W * H).fill(-1);
const STEPS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
const seeds = new Map();
const owners = new Map(); // cell -> coastal provinces seeded there
for (const id of coastal) {
  const s = seedsOf(id);
  seeds.set(id, s);
  for (const c of s) { if (!owners.has(c)) owners.set(c, []); owners.get(c).push(id); }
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
