// Builds the world map of Frontlinje from world-atlas 2.0.2 (countries-110m, from jsdelivr):
// every country becomes a nation, its land is split into provinces, and provinces are linked by land borders
// and by sea crossings between landmasses. The result is plain data, the same in every game.
// Usage: node scripts/gen-world.mjs data/countries-110m.json src/world/worldData.json
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoNaturalEarth1 } from 'd3-geo';
import { Delaunay } from 'd3-delaunay';
import pc from 'polygon-clipping';

const [, , src, out] = process.argv;
const topo = JSON.parse(readFileSync(src, 'utf8'));
const countries = feature(topo, topo.objects.countries).features;

const EARTH_KM = 6371;
// ISO 3166 numeric -> alpha-2, for Swedish country names from Intl
const ALPHA2 = Object.fromEntries('242FJ 834TZ 732EH 124CA 840US 398KZ 860UZ 598PG 360ID 032AR 152CL 180CD 706SO 404KE 729SD 148TD 332HT 214DO 643RU 044BS 238FK 578NO 304GL 626TL 710ZA 426LS 484MX 858UY 076BR 068BO 604PE 170CO 591PA 188CR 558NI 340HN 222SV 320GT 084BZ 862VE 328GY 740SR 250FR 218EC 630PR 388JM 192CU 716ZW 072BW 516NA 686SN 466ML 478MR 204BJ 562NE 566NG 120CM 768TG 288GH 384CI 324GN 624GW 430LR 694SL 854BF 140CF 178CG 266GA 226GQ 894ZM 454MW 508MZ 748SZ 024AO 108BI 376IL 422LB 450MG 275PS 270GM 788TN 012DZ 400JO 784AE 634QA 414KW 368IQ 512OM 548VU 116KH 764TH 418LA 104MM 704VN 408KP 410KR 496MN 356IN 050BD 064BT 524NP 586PK 004AF 762TJ 417KG 795TM 364IR 760SY 051AM 752SE 112BY 804UA 616PL 040AT 348HU 498MD 642RO 440LT 428LV 233EE 276DE 100BG 300GR 792TR 008AL 191HR 756CH 442LU 056BE 528NL 620PT 724ES 372IE 540NC 090SB 554NZ 036AU 144LK 156CN 158TW 380IT 208DK 826GB 352IS 031AZ 268GE 608PH 458MY 096BN 705SI 246FI 703SK 203CZ 232ER 392JP 600PY 887YE 682SA 196CY 504MA 818EG 434LY 231ET 262DJ 800UG 646RW 070BA 807MK 688RS 499ME 780TT 728SS'.split(' ').map((t) => [t.slice(0, 3), t.slice(3)]));
const NO_ISO = { Kosovo: 'Kosovo', 'N. Cyprus': 'Nordcypern', Somaliland: 'Somaliland', Palestine: 'Palestina', Myanmar: 'Myanmar' };
const sv = new Intl.DisplayNames(['sv'], { type: 'region' });
const en = new Intl.DisplayNames(['en'], { type: 'region' });
function swedishName(c) {
  if (NO_ISO[c.properties.name]) return NO_ISO[c.properties.name];
  const a2 = ALPHA2[c.id];
  if (!a2) throw new Error('no ISO code for ' + c.id + ' ' + c.properties.name);
  return sv.of(a2);
}
const SKIP = new Set(['010', '260']); // Antarctica, Fr. S. Antarctic Lands: nobody lives there
const PROVINCES_PER_NATION = 5;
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
const provinces = [];
const short = [];
const nations = [];
for (const c of countries) {
  const code = c.id ?? c.properties.name;
  if (SKIP.has(c.id)) continue;
  let shape = projectFeature(c);
  // a sliver cut off by the antimeridian (Russia east of 180°) is dropped; a country split evenly keeps its larger side
  { const total = multiArea(shape); const box0 = bbox(shape); if (box0[2] - box0[0] > 20000) { const mid = (box0[0] + box0[2]) / 2; const left = shape.filter((p) => bbox([p])[0] < mid), right = shape.filter((p) => bbox([p])[0] >= mid); shape = multiArea(left) >= multiArea(right) ? left : right; } }
  const box = bbox(shape);
  const nation = { code, name: swedishName(c), atlasName: c.properties.name, provinces: [] };
  nations.push(nation);

  // every nation gets the same number of provinces; a split where a cell comes out empty or too small
  // to draw is thrown away and tried again with new seeds (the rng is fixed, so this stays the same every run)
  let cells = null, best = null;
  for (let attempt = 0; attempt < SPLIT_ATTEMPTS && !cells; attempt++) {
    const tried = splitInto(shape, box, PROVINCES_PER_NATION);
    if (tried.length === PROVINCES_PER_NATION) cells = tried;
    else if (!best || tried.length > best.length) best = tried;
  }
  if (!cells) {
    short.push(`${nation.name} (${c.properties.name}): ${best.length}`);
    cells = best;
  }
  for (const m of cells) {
    const id = provinces.length;
    provinces.push({ id, nation: nations.length - 1, shape: m, center: labelPoint(m).map(Math.round), areaKm2: Math.round(multiArea(m)), links: [] });
    nation.provinces.push(id);
  }
}
if (short.length) console.log('nations with fewer than ' + PROVINCES_PER_NATION + ' drawable provinces:', short.join('; '));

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

// ---- province names: the country's name, with a compass direction when it has several -----------
// counter-clockwise from east, as atan2(-dy, dx) runs on a map whose y grows downward
const DIRS = ['Östra', 'Nordöstra', 'Norra', 'Nordvästra', 'Västra', 'Sydvästra', 'Södra', 'Sydöstra'];
const ROMAN = ['', ' I', ' II', ' III', ' IV', ' V'];
for (const n of nations) {
  const own = n.provinces.map((id) => provinces[id]);
  if (own.length === 1) { own[0].name = n.name; continue; }
  const total = own.reduce((s, p) => s + p.areaKm2, 0);
  const cx = own.reduce((s, p) => s + p.center[0] * p.areaKm2, 0) / total;
  const cy = own.reduce((s, p) => s + p.center[1] * p.areaKm2, 0) / total;
  const radius = Math.sqrt(total / Math.PI);
  const groups = new Map();
  for (const p of own) {
    const dx = p.center[0] - cx, dy = p.center[1] - cy;
    const dist = Math.hypot(dx, dy);
    const dir = dist < radius * 0.3 ? 'Centrala' : DIRS[(Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) + 8) % 8];
    if (!groups.has(dir)) groups.set(dir, []);
    groups.get(dir).push({ p, dist });
  }
  for (const [dir, list] of groups) {
    list.sort((a, b) => a.dist - b.dist || a.p.id - b.p.id);
    list.forEach(({ p }, i) => (p.name = dir + ' ' + n.name + (list.length > 1 ? (ROMAN[i + 1] ?? ' ' + (i + 1)) : '')));
  }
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
