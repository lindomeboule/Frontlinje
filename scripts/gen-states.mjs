// Builds the map of the states and Central America, src/world/statesData.json: each of the 48 states that lie together is a nation with its real
// border (us-atlas 3.0.1, from the US Census Bureau), and so is every country from Mexico to Panama (world-atlas 2.0.2, as on the world map).
// Their land is divided among their towns (data/us-cities.txt). It is a map for war on land: without add-sea-reach.mjs no coast has anywhere
// to sail, so there are neither harbours nor ships. The land round them belongs to nobody. Steps, in this order:
//   node scripts/gen-states.mjs land; node scripts/thin-roads.mjs F; node scripts/gen-states.mjs rivers;
//   node scripts/add-tracks.mjs F; node scripts/gen-states.mjs outside     (F = src/world/statesData.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoConicEqualArea } from 'd3-geo';
import { Delaunay } from 'd3-delaunay';
import pc from 'polygon-clipping';

const FILE = 'src/world/statesData.json', EARTH_KM = 6371, RES = 4;
const main = geoConicEqualArea().rotate([96, 0]).center([0, 32]).parallels([16, 44]).scale(EARTH_KM).translate([0, 0]);
/** sea round the outermost land */
const MARGIN = 350;
/** islands smaller than this are left out */
const ISLAND_KM2 = 90;
const step = process.argv[2];
const RIO_GRANDE = [[[-117.05, 32.6], [-114.7, 32.8], [-111, 31.5], [-108.2, 31.6], [-106.5, 31.85], [-104.6, 29.8], [-103.1, 29.2], [-102.3, 30], [-101, 29.8], [-99.6, 27.6], [-99, 26.6], [-97.3, 26], [-97.3, 25.4], [-99.6, 26], [-100.6, 28], [-102.5, 29], [-104.4, 29], [-106.4, 31], [-108.4, 31], [-111, 31], [-114.9, 32.2], [-116.95, 32.35]]];

const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return a / 2; };
const polyArea = (p) => Math.abs(ringArea(p[0])) - p.slice(1).reduce((s, h) => s + Math.abs(ringArea(h)), 0);
const multiArea = (m) => m.reduce((s, p) => s + polyArea(p), 0);
const inRing = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const inPoly = (pt, p) => inRing(pt, p[0]) && !p.slice(1).some((h) => inRing(pt, h));
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const edgeDist = (pt, m) => { let d = Infinity; for (const p of m) for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(pt, r[j], r[i])); return d; };
const bbox = (m) => { let b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of m) for (const [x, y] of p[0]) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; return b; };
const round = (m) => m.map((p) => p.map((r) => {
  const o = [];
  for (const [x, y] of r) { const q = [Math.round(x / RES) * RES, Math.round(y / RES) * RES], l = o.at(-1); if (!l || l[0] !== q[0] || l[1] !== q[1]) o.push(q); }
  return o;
}).filter((r) => r.length >= 4 && Math.abs(ringArea(r)) > 0)).filter((p) => p.length);
const unite = (list) => round(list.length ? pc.union(list[0], ...list.slice(1)) : []);
const polys = (f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
const project = (m, proj) => m.map((p) => p.map((r) => r.map((pt) => proj(pt))));
const save = (w) => writeFileSync(FILE, JSON.stringify(w));

if (step === 'land') {
  const topo = JSON.parse(readFileSync('data/us-states-10m.json', 'utf8')), states = feature(topo, topo.objects.states).features;
  const cities = readFileSync('data/us-cities.txt', 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => {
    const [, state, rest] = /^([^:]+): (.*)$/.exec(l);
    return { state, towns: rest.split('; ').map((t) => { const [, name, lat, lon] = /^(.+) (-?[\d.]+) (-?[\d.]+)$/.exec(t); return { name, at: [Number(lon), Number(lat)] }; }) };
  });
  if (cities.length !== 56) throw new Error(`${cities.length} states and countries`);
  const world = JSON.parse(readFileSync('data/countries-110m.json', 'utf8')), countries = feature(world, world.objects.countries).features;
  const country = (id) => project(polys(countries.find((c) => String(c.id) === id)), main), SOUTH = { Mexico: '484', Guatemala: '320', Belize: '084', Honduras: '340', 'El Salvador': '222', Nicaragua: '558', 'Costa Rica': '188', Panama: '591' };
  const area = (...pts) => [[...pts, pts[0]].map((p) => main(p))];
  const all = cities.flatMap((c) => c.towns.map((t) => t.name)), twice = all.filter((n, i) => all.indexOf(n) !== i);
  if (twice.length) throw new Error(`the same name twice: ${twice}`);
  const nations = [], provinces = [];
  for (const { state, towns } of cities) {
    const proj = main, f = SOUTH[state] ? { id: SOUTH[state] } : states.find((s) => s.properties.name === state);
    let shape = SOUTH[state] ? country(SOUTH[state]) : project(polys(f), proj);
    // the two sources draw the border at the Rio Grande a little differently: Mexico reaches as far as the states do
    if (state === 'Mexico') shape = pc.union(shape, ...RIO_GRANDE.map((p) => area(...p)));
    // the District of Columbia lies in Maryland here
    if (state === 'Maryland') shape = pc.union(shape, project(polys(states.find((s) => s.properties.name === 'District of Columbia')), proj));
    const large = Math.max(...shape.map(polyArea));
    // rounded first, so that neighbours share the very same border
    shape = pc.union(round(shape.filter((p) => polyArea(p) >= Math.min(ISLAND_KM2, large))));
    if (SOUTH[state]) shape = pc.difference(shape, ...provinces.map((p) => p.shape)).filter((p) => polyArea(p) >= 200);
    const seeds = towns.map((t) => proj(t.at)), [x0, y0, x1, y1] = bbox(shape), vor = Delaunay.from(seeds).voronoi([x0 - 50, y0 - 50, x1 + 50, y1 + 50]);
    const nation = { name: state, code: f.id, provinces: [], capital: provinces.length, city: towns[0].name };
    towns.forEach((t, i) => {
      const cell = round(pc.intersection(shape, [vor.cellPolygon(i)])).filter((p, _, m) => polyArea(p) >= Math.min(40, Math.max(...m.map(polyArea))));
      if (!cell.length || multiArea(cell) < 150) throw new Error(`${t.name}, ${state}: no land (${Math.round(multiArea(cell))} km²)`);
      // the town stands on the largest piece, a little way from its edge
      const mainland = cell.reduce((a, b) => (polyArea(b) > polyArea(a) ? b : a)), b = bbox([mainland]);
      let inner = null, room = -1;
      for (let gx = 0; gx <= 24; gx++) for (let gy = 0; gy <= 24; gy++) { const pt = [b[0] + ((b[2] - b[0]) * gx) / 24, b[1] + ((b[3] - b[1]) * gy) / 24]; if (!inPoly(pt, mainland)) continue; const d = edgeDist(pt, [mainland]); if (d > room) (room = d), (inner = pt); }
      let at = inner;
      for (let k = 0; k <= 20; k++) { const pt = [seeds[i][0] + ((inner[0] - seeds[i][0]) * k) / 20, seeds[i][1] + ((inner[1] - seeds[i][1]) * k) / 20]; if (inPoly(pt, mainland) && edgeDist(pt, [mainland]) >= Math.min(11, room * 0.6)) { at = pt; break; } }
      nation.provinces.push(provinces.length);
      provinces.push({ id: provinces.length, name: t.name, nation: nations.length, center: at.map(Math.round), areaKm2: Math.round(multiArea(cell)), links: [], shape: cell });
    });
    nations.push(nation);
  }
  // ---- the land round them: neighbours from the world's own data, a strip along the border where the two sources differ, less the lakes
  const ours = pc.union(...provinces.map((p) => p.shape));
  const north = [area([-122.6, 48.7], [-118, 48.6], [-110, 48.6], [-100, 48.6], [-95.3, 48.5], [-94.3, 48.2], [-92, 47.9], [-90.2, 47.9], [-89.6, 48.1], [-90, 49.5], [-95, 50.2], [-110, 50], [-122.6, 49.6]),
    area([-76.4, 44.2], [-75.2, 44.6], [-74.6, 44.8], [-71.6, 44.8], [-70.8, 45.1], [-70.1, 45.8], [-69.8, 46.5], [-69.1, 47.1], [-68.3, 47.1], [-67.7, 46.8], [-67.6, 45.7], [-67.3, 45.2], [-66.4, 45.3], [-66.4, 48], [-70, 48], [-76.6, 45.2])];
  const lakes = [
    area([-92.3, 46.6], [-89.6, 47.95], [-89.2, 48.4], [-88.2, 48.95], [-87.3, 48.8], [-86.4, 48.7], [-85.9, 47.95], [-84.9, 47.95], [-84.7, 47.3], [-84.5, 46.55], [-85, 45.8], [-88, 45.8]),
    area([-84.2, 46.3], [-83, 46.2], [-81.7, 46], [-80.8, 45.9], [-80.1, 45.3], [-79.8, 44.8], [-80.1, 44.5], [-80.9, 44.7], [-81.5, 45.2], [-81.4, 44.5], [-81.7, 43.75], [-82.4, 43.05], [-83.5, 43], [-85, 45]),
    area([-83.3, 42.15], [-82.5, 41.98], [-81.9, 42.3], [-81.2, 42.65], [-80.1, 42.6], [-79.2, 42.85], [-78.95, 42.85], [-78.7, 42], [-83.3, 41]),
    area([-79.1, 43.25], [-79.8, 43.3], [-79.4, 43.62], [-78.8, 43.87], [-78.2, 43.95], [-77, 43.95], [-76.5, 44.2], [-75.8, 44], [-76, 42.8], [-79.1, 42.95]),
  ];
  const outside = [];
  for (const [name, ids, more] of [['Canada', ['124'], north], ['The Antilles', ['192', '044', '332', '214', '388'], []], ['South America', ['170', '862', '218'], []]]) {
    let m = pc.union(...countries.filter((c) => ids.includes(String(c.id))).map((c) => project(polys(c), main)), ...more.map((p) => [p]));
    if (name === 'Canada') m = pc.difference(m, ...lakes.map((l) => [l]));
    m = round(pc.difference(round(m), ours)).filter((p) => polyArea(p) > 1500);
    if (m.length) outside.push({ name, shape: m });
  }
  const [sx0, sy0, sx1, sy1] = bbox([...ours, ...outside.flatMap((o) => o.shape)]);
  // ---- roads between provinces that touch, and crossings between pieces of land
  const link = (a, b, sea) => { const A = provinces[a], B = provinces[b]; if (A.links.some((l) => l.to === b)) return; const km = Math.max(1, Math.round(Math.hypot(A.center[0] - B.center[0], A.center[1] - B.center[1]))); A.links.push({ to: b, km, ...(sea ? { sea: true } : {}) }); B.links.push({ to: a, km, ...(sea ? { sea: true } : {}) }); };
  const boxes = provinces.map((p) => bbox(p.shape)), near = (a, b, d) => !(boxes[a][2] + d < boxes[b][0] || boxes[b][2] + d < boxes[a][0] || boxes[a][3] + d < boxes[b][1] || boxes[b][3] + d < boxes[a][1]);
  const apart = (a, b) => { let d = Infinity; for (const p of provinces[a].shape) for (const r of p) for (const v of r) d = Math.min(d, edgeDist(v, provinces[b].shape)); return d; };
  const gap = (a, b) => Math.min(apart(a, b), apart(b, a));
  /** km of border two provinces share: a corner is no road */
  const shared = (a, b) => { const pts = new Set(provinces[b].shape.flatMap((p) => p.flatMap((r) => r.map(String)))); let n = 0; for (const p of provinces[a].shape) for (const r of p) for (const v of r) if (pts.has(String(v)) || edgeDist(v, provinces[b].shape) <= RES * 0.8) n++; return n; };
  for (let a = 0; a < provinces.length; a++) for (let b = a + 1; b < provinces.length; b++) if (near(a, b, RES) && gap(a, b) <= RES && Math.max(shared(a, b), shared(b, a)) >= 2) link(a, b, false);
  const parts = () => { const c = provinces.map(() => -1); let k = 0; for (let s = 0; s < c.length; s++) { if (c[s] >= 0) continue; const q = [s]; c[s] = k; while (q.length) for (const l of provinces[q.pop()].links) if (c[l.to] < 0) (c[l.to] = k), q.push(l.to); k++; } return { c, k }; };
  for (;;) {
    const { c, k } = parts();
    if (k === 1) break;
    let best = null;
    for (let a = 0; a < provinces.length; a++) if (c[a] !== c[0]) for (let b = 0; b < provinces.length; b++) if (c[b] !== c[a] && near(a, b, best?.d ?? 1e9)) { const d = gap(a, b); if (!best || d < best.d) best = { a, b, d }; }
    link(best.a, best.b, true);
  }
  const id = (name) => provinces.findIndex((p) => p.name === name);
  link(id('Traverse City'), id('Sault Ste. Marie'), true); // the two halves of Michigan
  // ---- all of it from 0,0
  const ox = sx0 - MARGIN, oy = sy0 - MARGIN, O = [Math.floor(ox / RES) * RES, Math.floor(oy / RES) * RES], move = (m) => m.map((p) => p.map((r) => r.map(([x, y]) => [x - O[0], y - O[1]])));
  for (const p of provinces) (p.shape = move(p.shape)), (p.center = [p.center[0] - O[0], p.center[1] - O[1]]);
  for (const o of outside) o.shape = move(o.shape);
  nations.forEach((n) => (n.outline = unite(n.provinces.map((p) => provinces[p].shape))));
  save({ source: 'us-atlas 3.0.1 states-10m (US Census Bureau), https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json; the land round it: world-atlas 2.0.2', origin: O, width: Math.ceil(sx1 + MARGIN - O[0]), height: Math.ceil(sy1 + MARGIN - O[1]), nations, land: unite([...nations.map((n) => n.outline), ...outside.map((o) => o.shape)]), provinces, outside });
  const w = JSON.parse(readFileSync(FILE, 'utf8'));
  console.log(`${nations.length} states and countries, ${provinces.length} provinces, ${w.width}×${w.height} km, ${JSON.stringify(w).length} bytes; smallest ${provinces.reduce((a, b) => (b.areaKm2 < a.areaKm2 ? b : a)).name}`);
} else if (step === 'rivers') {
  const w = JSON.parse(readFileSync(FILE, 'utf8')), src = JSON.parse(readFileSync('data/rivers-50m.json', 'utf8')), lines = [];
  for (const river of src.rivers) for (const line of river.lines) {
    let run = [];
    const end = () => { const pts = run.filter((p, i) => !i || i === run.length - 1 || i % 2 === 0); if (pts.length > 1) lines.push(pts); run = []; };
    for (const [lon, lat] of line) {
      const [x, y] = main([lon, lat]), p = [Math.round(x - w.origin[0]), Math.round(y - w.origin[1])];
      if (lon < -126 || lon > -64 || lat < 6 || lat > 53 || p[0] < 0 || p[1] < 0 || p[0] > w.width || p[1] > w.height || !w.nations.some((n) => n.outline.some((q) => inPoly(p, q)))) end();
      else run.push(p);
    }
    end();
  }
  w.rivers = lines;
  const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), cross = (a, b, c, d) => o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  let n = 0;
  for (const p of w.provinces) for (const l of p.links) { delete l.river; if (!l.sea && lines.some((r) => r.some((v, i) => i && cross(p.center, w.provinces[l.to].center, r[i - 1], v)))) (l.river = true), n++; }
  save(w);
  console.log(`${lines.length} river lines, ${n / 2} roads cross one`);
} else if (step === 'outside') {
  const w = JSON.parse(readFileSync(FILE, 'utf8')), nation = { name: 'Outside', code: '', provinces: [], outline: unite(w.outside.map((o) => o.shape)) };
  for (const o of w.outside) {
    const id = w.provinces.length, big = o.shape.reduce((a, b) => (polyArea(b) > polyArea(a) ? b : a)), b = bbox([big]);
    let at = big[0][0], room = -1;
    for (let gx = 1; gx < 30; gx++) for (let gy = 1; gy < 30; gy++) { const pt = [b[0] + ((b[2] - b[0]) * gx) / 30, b[1] + ((b[3] - b[1]) * gy) / 30]; if (inPoly(pt, big)) { const d = edgeDist(pt, [big]); if (d > room) (room = d), (at = pt); } }
    nation.provinces.push(id);
    w.provinces.push({ id, name: o.name, nation: w.nations.length, center: at.map(Math.round), areaKm2: Math.round(multiArea(o.shape)), links: [], shape: o.shape });
  }
  w.nations.push(nation);
  delete w.outside;
  delete w.origin;
  save(w);
  console.log(`${w.nations.length} nations and ${w.provinces.length} provinces with the land outside, ${JSON.stringify(w).length} bytes`);
} else throw new Error('land, rivers or outside');
