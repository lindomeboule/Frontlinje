// Gives every province of the world map a real name from data/province-names.txt and province-names-more.txt: within each country the names go to the
// provinces (a small country uses the ones that fit it best) so that the names lie as near their true places as they can, all together. Run after gen-world.mjs: node scripts/name-provinces.mjs
// With --check it lists the countries where a name ended up far from its place, and where their provinces really lie.
import fs from 'node:fs';
import { geoNaturalEarth1 } from 'd3-geo';
import { feature } from 'topojson-client';

const FILE = 'src/world/worldData.json';
const world = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const lists = new Map();
for (const line of ['data/province-names.txt', 'data/province-names-more.txt'].flatMap((f) => fs.readFileSync(f, 'utf8').split(/\r?\n/))) {
  if (!line.trim() || line.startsWith('#')) continue;
  const at = line.indexOf(':');
  lists.set(line.slice(0, at), (lists.get(line.slice(0, at)) ?? []).concat(line.slice(at + 1).split(',').map((part) => {
    const m = /^\s*(.+?) (-?[\d.]+) (-?[\d.]+)\s*$/.exec(part);
    if (!m) throw new Error(`${line.slice(0, at)}: ${part}`);
    return { name: m[1], lat: Number(m[2]), lon: Number(m[3]) };
  })));
}

// the map's own projection; where its corner lies is found by laying countries of the atlas over the same ones here
const raw = geoNaturalEarth1().scale(6371).translate([0, 0]);
const atlas = JSON.parse(fs.readFileSync('data/countries-110m.json', 'utf8'));
const shifts = feature(atlas, atlas.objects.countries).features.flatMap((c) => {
  const n = world.nations.find((m) => m.code === c.id);
  if (!n || c.geometry.type !== 'Polygon') return [];
  const pts = c.geometry.coordinates[0].map((v) => raw(v)), own = n.outline.flatMap((poly) => poly[0]);
  const low = (v, i) => Math.min(...v.map((q) => q[i]));
  return [[low(own, 0) - low(pts, 0), low(own, 1) - low(pts, 1)]];
});
const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
const shift = [median(shifts.map((m) => m[0])), median(shifts.map((m) => m[1]))];

/** the order of `names` with the least total distance to `places`: every subset of the names once (12 names: 4096 subsets) */
function assign(cost) {
  const rows = cost.length, n = cost[0].length, best = new Float64Array(1 << n).fill(Infinity), from = new Int8Array(1 << n);
  best[0] = 0;
  for (let used = 0; used < 1 << n; used++) {
    const row = [...Array(n).keys()].filter((k) => used & (1 << k)).length;
    if (row >= rows) continue;
    for (let k = 0; k < n; k++) {
      if (used & (1 << k)) continue;
      const next = used | (1 << k), c = best[used] + cost[row][k];
      if (c < best[next]) (best[next] = c), (from[next] = k);
    }
  }
  const out = new Array(rows);
  let end = -1;
  for (let s = 0; s < 1 << n; s++) if ([...Array(n).keys()].filter((k) => s & (1 << k)).length === rows && (end < 0 || best[s] < best[end])) end = s;
  for (let used = end, row = rows - 1; row >= 0; row--) (out[row] = from[used]), (used &= ~(1 << from[used]));
  return out;
}

// the capital goes to the province whose land it lies on, or whose edge it is nearest (a coast is drawn roughly)
const capitals = new Map(fs.readFileSync('data/capitals.txt', 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
  const m = /^(.+?): (.+?) (-?[\d.]+) (-?[\d.]+)(?: = (.+?))?\s*$/.exec(l);
  return [m[1], { name: m[2], land: m[5], at: raw([Number(m[4]), Number(m[3])]).map((v, i) => v + shift[i]) }];
}));
const inside = (r, x, y) => r.reduce((is, a, i) => { const b = r[(i || r.length) - 1]; return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !is : is; }, false);
const edge = (r, x, y) => Math.min(...r.slice(1).map((b, i) => { const a = r[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); }));
for (const n of world.nations) {
  const c = capitals.get(n.name);
  if (!c) throw new Error(`no capital for ${n.name}`);
  const off = (p) => Math.min(...world.provinces[p].shape.map((poly) => (inside(poly[0], ...c.at) ? 0 : edge(poly[0], ...c.at))));
  n.capital = n.provinces.reduce((a, b) => (off(b) < off(a) ? b : a));
  n.city = c.name;
}

const seen = new Map(), far = new Map();
for (const n of world.nations) {
  const list = lists.get(n.name);
  if (!list || list.length < n.provinces.length) throw new Error(`${n.name}: ${list?.length ?? 'no'} names for ${n.provinces.length} provinces`);
  const spots = list.map((q) => raw([q.lon, q.lat]).map((v, i) => v + shift[i]));
  const span = Math.sqrt(n.provinces.reduce((s, p) => s + world.provinces[p].areaKm2, 0));
  const cost = n.provinces.map((p) => spots.map((s) => ((s[0] - world.provinces[p].center[0]) ** 2 + (s[1] - world.provinces[p].center[1]) ** 2)));
  // the capital's province has first call on the city's name
  const { land, name: city } = capitals.get(n.name), want = list.findIndex((q) => q.name === (land ?? city));
  if (want >= 0) cost[n.provinces.indexOf(n.capital)][want] = -1e12;
  assign(cost).forEach((k, i) => {
    const p = world.provinces[n.provinces[i]], name = want < 0 && land && p.id === n.capital ? land : list[k].name, off = Math.sqrt(Math.max(0, cost[i][k]));
    if (seen.has(name)) throw new Error(`${name}: both ${seen.get(name)} and ${n.name}`);
    seen.set(name, n.name);
    p.name = name;
    if (off > Math.max(60, span * 0.42)) far.set(n.name, [...(far.get(n.name) ?? []), name]);
  });
}
fs.writeFileSync(FILE, JSON.stringify(world));
console.log('names', seen.size);
if (process.argv.includes('--check'))
  for (const [nation, names] of far)
    console.log(`${nation} (${names.join(', ')}): ` + world.nations.find((n) => n.name === nation).provinces.map((p) => {
      const q = world.provinces[p], [lon, lat] = raw.invert([q.center[0] - shift[0], q.center[1] - shift[1]]);
      return `${q.name} ${lat.toFixed(1)} ${lon.toFixed(1)}`;
    }).join(', '));
