// One-off, kept for the record: adds the major rivers to src/world/worldData.json.
// Only `rivers` (world.rivers, projected km) and `river: true` (on both directions of a land link whose centre-to-centre
// line crosses a river) are added; geometry, names and ids stay as they were, and running it again gives the same file.
// Usage: node scripts/add-rivers.mjs [data/rivers-50m.json] [src/world/worldData.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoNaturalEarth1 } from 'd3-geo';

const riversFile = process.argv[2] ?? 'data/rivers-50m.json';
const worldFile = process.argv[3] ?? 'src/world/worldData.json';
const COUNTRIES = 'data/countries-110m.json';

const RES = 4; // km, as in gen-world.mjs
const SIMPLIFY_KM = 6;
const CELL_KM = 200;
const EARTH_KM = 6371;

const world = JSON.parse(readFileSync(worldFile, 'utf8'));
const src = JSON.parse(readFileSync(riversFile, 'utf8'));
const proj = geoNaturalEarth1().scale(EARTH_KM).translate([0, 0]);

// ---- the world's offset: gen-world shifts everything so the top-left of all land is (0, 0), and does not store it
const topo = JSON.parse(readFileSync(COUNTRIES, 'utf8'));
const countries = feature(topo, topo.objects.countries).features;
function offsetFor(code) {
  const f = countries.find((c) => String(c.id) === code);
  const n = world.nations.find((m) => m.code === code);
  if (!f || !n) throw new Error(`no country ${code}`);
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  let sx = Infinity, sy = Infinity;
  for (const p of polys) for (const ring of p) for (const pt of ring) { const q = proj(pt); sx = Math.min(sx, q[0]); sy = Math.min(sy, q[1]); }
  let wx = Infinity, wy = Infinity;
  for (const poly of n.outline) for (const [x, y] of poly[0]) { wx = Math.min(wx, x); wy = Math.min(wy, y); }
  return [sx - wx, sy - wy];
}
// two countries that nothing has been cut out of
const o1 = offsetFor('616'), o2 = offsetFor('404');
if (Math.abs(o1[0] - o2[0]) > RES * 2 || Math.abs(o1[1] - o2[1]) > RES * 2) {
  throw new Error(`offsets disagree: Poland ${o1}, Kenya ${o2}`);
}
const offset = [Math.round((o1[0] + o2[0]) / 2), Math.round((o1[1] + o2[1]) / 2)];
console.log(`offset ${offset} (Poland ${o1.map((v) => v.toFixed(1))}, Kenya ${o2.map((v) => v.toFixed(1))})`);

// ---- project the rivers
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let far = -1, farD = tol;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const d = len === 0 ? Math.hypot(px - ax, py - ay) : Math.abs(dy * (px - ax) - dx * (py - ay)) / len;
      if (d > farD) { farD = d; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const lines = [];
for (const river of src.rivers) {
  for (const line of river.lines) {
    // split where the line jumps across the antimeridian, and where a point falls outside the world
    const runs = [];
    let run = [];
    let prevLon = null;
    for (const [lon, lat] of line) {
      const [px, py] = proj([lon, lat]);
      const p = [px - offset[0], py - offset[1]];
      const outside = p[0] < 0 || p[0] > world.width || p[1] < 0 || p[1] > world.height;
      const jump = prevLon !== null && Math.abs(lon - prevLon) > 180;
      prevLon = lon;
      if (outside || jump) { if (run.length) runs.push(run); run = []; }
      if (!outside) run.push(p);
    }
    if (run.length) runs.push(run);
    for (const r of runs) {
      const pts = simplify(r, SIMPLIFY_KM).map(([x, y]) => [Math.round(x), Math.round(y)]);
      const clean = pts.filter((p, k) => k === 0 || p[0] !== pts[k - 1][0] || p[1] !== pts[k - 1][1]);
      if (clean.length >= 2) lines.push(clean);
    }
  }
}
world.rivers = lines;
const pointCount = lines.reduce((s, l) => s + l.length, 0);

// ---- links that cross a river
const orient = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
/** proper crossing: the segments cross at one point inside both; touching end points do not count */
function segmentsCross(a, b, c, d) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}
const grid = new Map();
const cellKey = (cx, cy) => cx * 100003 + cy;
const segs = [];
for (const line of lines) {
  for (let i = 0; i + 1 < line.length; i++) {
    const s = [line[i], line[i + 1]];
    const id = segs.push(s) - 1;
    const x0 = Math.floor(Math.min(s[0][0], s[1][0]) / CELL_KM), x1 = Math.floor(Math.max(s[0][0], s[1][0]) / CELL_KM);
    const y0 = Math.floor(Math.min(s[0][1], s[1][1]) / CELL_KM), y1 = Math.floor(Math.max(s[0][1], s[1][1]) / CELL_KM);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const k = cellKey(cx, cy);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(id);
    }
  }
}
function crossesAny(a, b) {
  const x0 = Math.floor(Math.min(a[0], b[0]) / CELL_KM), x1 = Math.floor(Math.max(a[0], b[0]) / CELL_KM);
  const y0 = Math.floor(Math.min(a[1], b[1]) / CELL_KM), y1 = Math.floor(Math.max(a[1], b[1]) / CELL_KM);
  const seen = new Set();
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    for (const id of grid.get(cellKey(cx, cy)) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      if (segmentsCross(a, b, segs[id][0], segs[id][1])) return true;
    }
  }
  return false;
}

for (const p of world.provinces) for (const l of p.links) delete l.river;
let landLinks = 0, riverLinks = 0;
for (const p of world.provinces) {
  for (const l of p.links) {
    if (l.sea || p.id > l.to) continue;
    landLinks++;
    const q = world.provinces[l.to];
    if (!crossesAny(p.center, q.center)) continue;
    riverLinks++;
    l.river = true;
    q.links.find((m) => m.to === p.id).river = true;
  }
}
writeFileSync(worldFile, JSON.stringify(world));
console.log(`${lines.length} river lines, ${pointCount} points, ${riverLinks} of ${landLinks} land links cross a river (${((100 * riverLinks) / landLinks).toFixed(1)} %)`);
