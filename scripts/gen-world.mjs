// Builds the world map of Frontlinje from world-atlas 2.0.2 (countries-110m, from jsdelivr):
// every country becomes a nation, its land is split into provinces, and provinces are linked by land borders
// and by sea crossings between landmasses. The result is plain data, the same in every game.
// Usage: node scripts/gen-world.mjs data/countries-110m.json src/world/worldData.json
// Then, in this order: name-provinces (places the capitals), thin-roads, add-rivers, add-tracks, add-sea-reach, name-provinces.
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoNaturalEarth1 } from 'd3-geo';
import { Delaunay } from 'd3-delaunay';
import pc from 'polygon-clipping';
import { ALPHA2, INVENTED, NO_ISO, englishNationName, provinceNames } from './world-names.mjs';

const [, , src, out] = process.argv;
const topo = JSON.parse(readFileSync(src, 'utf8'));
const countries = feature(topo, topo.objects.countries).features;

const EARTH_KM = 6371;
const en = new Intl.DisplayNames(['en'], { type: 'region' });
function nationName(c) {
  if (c.invented) return c.id;
  return englishNationName(NO_ISO[c.properties.name] ? c.properties.name : c.id ?? c.properties.name);
}
const SKIP = new Set(['010', '260']); // Antarctica, Fr. S. Antarctic Lands: nobody lives there
// how many provinces a country is split into, by the size of its land (km² on this map); the smallest are always led by the computer
const provincesFor = (name, km2) => (INVENTED.includes(name) ? 6 : km2 > 600e3 ? 12 : km2 > 300e3 ? 10 : km2 > 100e3 || LIFTED.has(name) ? 8 : 6);
/** small, but well known: large enough on the map to be played */
const LIFTED = new Set(['Denmark', 'Netherlands', 'Belgium', 'Switzerland', 'Austria', 'Portugal', 'Israel']);
const SPLIT_ATTEMPTS = 200;
const LLOYD_ROUNDS = 3;
const SEA_LINK_KM = 260; // coasts this close get a sea crossing
const RES = 4; // km: polygon coordinates are rounded to this grid
const MIN_CELL_KM2 = RES * RES * 4; // a cell smaller than this cannot be drawn

// projection in roughly km at the equator
const proj = geoNaturalEarth1().scale(EARTH_KM).translate([0, 0]);

// deterministic rng
let seed = 12345;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** project through d3's stream, which cuts shapes at the antimeridian; rings are then grouped into polygons */
function projectFeature(f) {
  const rings = [];
  let ring = null;
  const sink = {
    point(x, y) { ring.push([x, y]); },
    lineStart() { ring = []; },
    lineEnd() { if (ring.length > 2) { ring.push(ring[0]); rings.push(ring); } },
    polygonStart() {}, polygonEnd() {}, sphere() {},
  };
  const stream = proj.stream(sink);
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const p of polys) {
    stream.polygonStart();
    for (const r of p) { stream.lineStart(); for (const [lon, lat] of r.slice(0, -1)) stream.point(lon, lat); stream.lineEnd(); }
    stream.polygonEnd();
  }
  // outer rings hold the rings that lie inside them as holes
  const byArea = rings.map((r) => ({ r, a: Math.abs(ringArea(r)) })).sort((x, y) => y.a - x.a);
  const out = [];
  for (const { r } of byArea) {
    const host = out.find((p) => inRing(r[0], p[0]) && inRing(r[Math.floor(r.length / 2)], p[0]));
    if (host) host.push(r); else out.push([r]);
  }
  return out;
}
const ringArea = (r) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return a / 2;
};
const polyArea = (p) => Math.abs(ringArea(p[0])) - p.slice(1).reduce((s, h) => s + Math.abs(ringArea(h)), 0);
const multiArea = (m) => m.reduce((s, p) => s + polyArea(p), 0);
function inRing(pt, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPoly = (pt, p) => inRing(pt, p[0]) && !p.slice(1).some((h) => inRing(pt, h));
const inMulti = (pt, m) => m.some((p) => inPoly(pt, p));
function bbox(m) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of m) for (const [x, y] of p[0]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}
function centroidOf(m) {
  let a = 0, cx = 0, cy = 0;
  for (const p of m) {
    const r = p[0];
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
      a += f; cx += (r[j][0] + r[i][0]) * f; cy += (r[j][1] + r[i][1]) * f;
    }
  }
  return [cx / (3 * a), cy / (3 * a)];
}
function sampleInside(m, box) {
  for (let k = 0; k < 5000; k++) {
    const pt = [box[0] + rnd() * (box[2] - box[0]), box[1] + rnd() * (box[3] - box[1])];
    if (inMulti(pt, m)) return pt;
  }
  return centroidOf(m);
}
/** a point well inside the shape: the sample farthest from the edge */
function labelPoint(m) {
  const box = bbox(m);
  let best = centroidOf(m), bestD = inMulti(best, m) ? edgeDist(best, m) : -1;
  for (let k = 0; k < 300; k++) {
    const pt = sampleInside(m, box);
    const d = edgeDist(pt, m);
    if (d > bestD) { best = pt; bestD = d; }
  }
  return best;
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function edgeDist(pt, m) {
  let d = Infinity;
  for (const p of m) for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(pt, r[j], r[i]));
  return d;
}
const roundMulti = (m) =>
  m.map((p) => p.map((r) => {
    const o = [];
    for (const [x, y] of r) {
      const q = [Math.round(x / RES) * RES, Math.round(y / RES) * RES];
      const last = o[o.length - 1];
      if (!last || last[0] !== q[0] || last[1] !== q[1]) o.push(q);
    }
    return o;
  }).filter((r) => r.length >= 4)).filter((p) => p.length);

// ---- split every country ----------------------------------------------------------------
/** Voronoi cells around n random seeds inside the shape, relaxed by Lloyd rounds; only the drawable cells are returned */
function splitInto(shape, box, n) {
  let seeds = Array.from({ length: n }, () => sampleInside(shape, box));
  const pad = 10;
  const clipBox = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
  let cells = [];
  for (let round = 0; round <= LLOYD_ROUNDS; round++) {
    const vor = Delaunay.from(seeds).voronoi(clipBox);
    cells = seeds.map((_, i) => {
      const poly = vor.cellPolygon(i);
      if (!poly) return [];
      try { return pc.intersection(shape, [poly]); } catch { return []; }
    });
    if (round < LLOYD_ROUNDS) seeds = cells.map((cell, i) => (cell.length && multiArea(cell) > 0 ? labelPoint(cell) : seeds[i]));
  }
  return cells.map(roundMulti).filter((m) => m.length && multiArea(m) >= MIN_CELL_KM2);
}
/** countries made up for the game: what lies within these bounds [west, south, east, north] of the countries named is cut out of them */
const CUT = {
  Sibiria: [['Russia'], [84, 48, 108, 62]], Amuria: [['Russia'], [108, 41, 143, 56]], Rupertia: [['Canada'], [-102, 47, -79, 58]], Cascadia: [['USA'], [-126, 42, -110, 49.6]],
  Amazonia: [['Brazil'], [-75, -8, -57, 6]], Turania: [['Kazakhstan'], [59, 40, 82, 46.5]], Deccania: [['India'], [72, 6, 85, 18.5]], Westralia: [['Australia'], [112, -37, 129, -12]],
  Patagonia: [['Argentina'], [-75, -56, -61, -39.5]], Saharia: [['Algeria'], [-9, 18, 13, 27.5]], Kasavia: [['DR Congo'], [15.5, -14, 32, -5.5]], Lapponia: [['Sweden', 'Finland'], [13, 65.4, 32, 71]],
};
/** the bounds on the map, with points enough along the sides to follow the projection's curves */
const frame = ([w, s, e, n]) => {
  const ring = [], N = 24;
  for (let i = 0; i < N; i++) ring.push([w + ((e - w) * i) / N, n]);
  for (let i = 0; i < N; i++) ring.push([e, n + ((s - n) * i) / N]);
  for (let i = 0; i < N; i++) ring.push([e + ((w - e) * i) / N, s]);
  for (let i = 0; i < N; i++) ring.push([w, s + ((n - s) * i) / N]);
  const r = ring.map((p) => proj(p));
  return [[...r, r[0]]];
};
/** a country's provinces: a split where a cell comes out empty or too small to draw is thrown away and tried again with new seeds */
function splitCountry(name, shape) {
  const box = bbox(shape), wanted = provincesFor(name, multiArea(shape));
  let cells = null, best = null;
  for (let attempt = 0; attempt < SPLIT_ATTEMPTS && !cells; attempt++) {
    const tried = splitInto(shape, box, wanted);
    if (tried.length === wanted) cells = tried;
    else if (!best || tried.length > best.length) best = tried;
  }
  return (cells ?? best).map((m) => ({ m, center: labelPoint(m).map(Math.round) }));
}
const cutShape = new Map(INVENTED.map((name) => [name, []]));
const provinces = [];
const short = [];
const nations = [];
for (const c of [...countries, ...INVENTED.map((name) => ({ id: name, properties: { name }, invented: true }))]) {
  const code = c.id ?? c.properties.name;
  if (SKIP.has(c.id)) continue;
  let shape = c.invented ? pc.union(...cutShape.get(c.id).map((p) => [p])) : projectFeature(c);
  // a sliver cut off by the antimeridian (Russia east of 180°) is dropped; a country split evenly keeps its larger side
  { const total = multiArea(shape); const box0 = bbox(shape); if (box0[2] - box0[0] > 20000) { const mid = (box0[0] + box0[2]) / 2; const left = shape.filter((p) => bbox([p])[0] < mid), right = shape.filter((p) => bbox([p])[0] >= mid); shape = multiArea(left) >= multiArea(right) ? left : right; } }
  const whole = shape;
  if (!c.invented)
    for (const [name, [from, bounds]] of Object.entries(CUT))
      if (from.includes(nationName(c))) {
        const part = pc.intersection(shape, frame(bounds)).filter((p) => polyArea(p) > 4000);
        cutShape.get(name).push(...part);
        shape = pc.difference(shape, part);
      }
  const nation = { code, name: nationName(c), atlasName: c.properties.name, provinces: [] };
  nations.push(nation);
  // a country that has lost a part is first split as it was, so that the numbers drawn for every other country stay the same
  let split = splitCountry(nation.name, whole);
  if (whole !== shape) {
    const kept = seed;
    split = splitCountry(nation.name, shape);
    seed = kept;
  }
  if (split.length < provincesFor(nation.name, multiArea(shape))) short.push(`${nation.name}: ${split.length}`);
  for (const { m, center } of split) {
    const id = provinces.length;
    provinces.push({ id, nation: nations.length - 1, shape: m, center, areaKm2: Math.round(multiArea(m)), links: [] });
    nation.provinces.push(id);
  }
}
if (short.length) console.log('nations with fewer drawable provinces than wanted:', short.join('; '));

// ---- land borders: provinces whose outlines come within 2 grid steps ---------------------
const boxes = provinces.map((p) => bbox(p.shape));
const near = (a, b, d) => !(boxes[a][2] + d < boxes[b][0] || boxes[b][2] + d < boxes[a][0] || boxes[a][3] + d < boxes[b][1] || boxes[b][3] + d < boxes[a][1]);
function minDist(a, b, stop) {
  let d = Infinity;
  for (const p of provinces[a].shape) for (const r of p) for (const v of r) {
    d = Math.min(d, edgeDist(v, provinces[b].shape));
    if (d <= stop) return d;
  }
  return d;
}
const link = (a, b, sea) => {
  if (provinces[a].links.some((l) => l.to === b)) return;
  const [ax, ay] = provinces[a].center, [bx, by] = provinces[b].center;
  const km = Math.max(1, Math.round(Math.hypot(ax - bx, ay - by)));
  provinces[a].links.push({ to: b, km, ...(sea ? { sea: true } : {}) });
  provinces[b].links.push({ to: a, km, ...(sea ? { sea: true } : {}) });
};
const TOUCH = RES * 2.5;
for (let a = 0; a < provinces.length; a++)
  for (let b = a + 1; b < provinces.length; b++)
    if (near(a, b, TOUCH) && minDist(a, b, TOUCH) <= TOUCH) link(a, b, false);

// ---- sea crossings: between landmasses only — the nearest coasts of each pair of landmasses that lie close,
// then whatever still joins the remaining groups
function components() {
  const comp = new Array(provinces.length).fill(-1);
  let k = 0;
  for (let s = 0; s < provinces.length; s++) {
    if (comp[s] !== -1) continue;
    const q = [s]; comp[s] = k;
    while (q.length) for (const l of provinces[q.pop()].links) if (comp[l.to] === -1) { comp[l.to] = k; q.push(l.to); }
    k++;
  }
  return { comp, k };
}
{
  const { comp } = components();
  const bestPair = new Map(); // 'ca|cb' -> list of {a,b,d}
  for (let a = 0; a < provinces.length; a++)
    for (let b = a + 1; b < provinces.length; b++) {
      if (comp[a] === comp[b] || !near(a, b, SEA_LINK_KM)) continue;
      const d = Math.min(minDist(a, b, 0), minDist(b, a, 0));
      if (d > SEA_LINK_KM) continue;
      const key = Math.min(comp[a], comp[b]) + '|' + Math.max(comp[a], comp[b]);
      if (!bestPair.has(key)) bestPair.set(key, []);
      bestPair.get(key).push({ a, b, d });
    }
  // per pair of landmasses: the shortest crossing, plus any other within 1.5x of it and 120 km
  for (const list of bestPair.values()) {
    list.sort((x, y) => x.d - y.d);
    for (const c of list) if (c === list[0] || (c.d <= Math.max(120, list[0].d * 1.5) && list.indexOf(c) < 3)) link(c.a, c.b, true);
  }
}
for (let guard = 0; guard < 300; guard++) {
  const { comp, k } = components();
  if (k === 1) break;
  let best = null;
  for (let a = 0; a < provinces.length; a++) {
    if (comp[a] !== comp[0]) continue;
    for (let b = 0; b < provinces.length; b++) {
      if (comp[b] === comp[0] || !near(a, b, (best?.d ?? 1e9))) continue;
      const d = Math.min(minDist(a, b, 0), minDist(b, a, 0));
      if (!best || d < best.d) best = { a, b, d };
    }
  }
  link(best.a, best.b, true);
}

// ---- province names: where the province lies in its nation (see provinceNames in world-names.mjs) ----------
for (const n of nations) {
  const own = n.provinces.map((id) => provinces[id]);
  provinceNames(n.name, own.map((p) => p.center)).forEach((name, i) => (own[i].name = name));
}

// ---- move everything to start at 0,0 and write ---------------------------------------------------
const all = provinces.flatMap((p) => p.shape.flat(2));
const xs = all.map((v) => v[0]), ys = all.map((v) => v[1]);
const x0 = Math.min(...xs), y0 = Math.min(...ys);
for (const p of provinces) {
  p.shape = p.shape.map((poly) => poly.map((r) => r.map(([x, y]) => [x - x0, y - y0])));
  p.center = [p.center[0] - x0, p.center[1] - y0];
}
const width = Math.max(...xs) - x0, height = Math.max(...ys) - y0;
// outlines for drawing: each nation's border and the coastline of all land
const unite = (shapes) => roundMulti(shapes.reduce((acc, sh) => pc.union(acc, sh)));
const outlines = nations.map((n) => unite(n.provinces.map((id) => provinces[id].shape)));
const land = unite(outlines);
const world = {
  source: 'world-atlas 2.0.2 countries-110m (Natural Earth), https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json',
  width, height,
  nations: nations.map((n, i) => ({ name: n.name, code: n.code, provinces: n.provinces, outline: outlines[i] })),
  land,
  provinces: provinces.map((p) => ({ id: p.id, name: p.name, nation: p.nation, center: p.center, areaKm2: p.areaKm2, links: p.links, shape: p.shape })),
};
writeFileSync(out, JSON.stringify(world));
const sea = provinces.reduce((s, p) => s + p.links.filter((l) => l.sea).length, 0) / 2;
console.log(`${nations.length} nations, ${provinces.length} provinces, ${sea} sea crossings, ${width}x${height} km, ${JSON.stringify(world).length} bytes`);
// names for a person to check: Intl's English name next to the atlas name where they differ
const odd = nations.filter((n) => ALPHA2[n.code] && en.of(ALPHA2[n.code]).toLowerCase() !== n.atlasName.toLowerCase());
console.log('check:', odd.map((n) => n.atlasName + ' = ' + en.of(ALPHA2[n.code]) + ' / ' + n.name).join('; '));
