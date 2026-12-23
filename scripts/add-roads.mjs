// Puts back a road between two provinces that share a border where the way round is unreasonably long: thin-roads.mjs took away so many
// that Gotaland could not reach Oslo next to it. Few are added, and no province gets more than five, a capital no more than four. Run after thin-roads.mjs and the
// steps that follow it (it marks rivers and tracks on what it adds). Running it again adds nothing.
// Usage: node scripts/add-roads.mjs [src/world/worldData.json]
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? 'src/world/worldData.json';
const world = JSON.parse(readFileSync(file, 'utf8')), P = world.provinces;
/** a way round this many times the direct road is too long; across a border it is worth less to have another */
const AROUND = 1.9, AROUND_HOME = 2.4, MOST = 5, MOST_CAPITAL = 4;
/** km of common border it takes to be neighbours at all */
const BORDER = 60;

// ---- who shares a border ----
const key = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`);
const edges = new Map(), shared = new Map();
for (const p of P)
  for (const poly of p.shape)
    for (const ring of poly)
      for (let i = 1; i < ring.length; i++) {
        const k = key(ring[i - 1], ring[i]), other = edges.get(k);
        if (other === undefined) edges.set(k, p.id);
        else if (other !== p.id) {
          const pair = `${Math.min(other, p.id)}-${Math.max(other, p.id)}`;
          shared.set(pair, (shared.get(pair) ?? 0) + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
        }
      }
const inside = (p, x, y) => {
  let v = false;
  for (const poly of p.shape) for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) v = !v;
  return v;
};
/** the straight road stays on the land of the two, but for a short way */
const straight = (a, b) => {
  let on = 0;
  for (let k = 1; k < 20; k++) {
    const x = a.center[0] + ((b.center[0] - a.center[0]) * k) / 20, y = a.center[1] + ((b.center[1] - a.center[1]) * k) / 20;
    if (inside(a, x, y) || inside(b, x, y)) on++;
  }
  return on >= 16;
};
const km = (a, b) => Math.max(1, Math.round(Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1])));
/** km by the roads there are, or Infinity past `most` */
function byRoad(from, to, most) {
  const best = new Map([[from, 0]]), open = [from];
  while (open.length) {
    open.sort((a, b) => best.get(b) - best.get(a));
    const at = open.pop();
    if (at === to) return best.get(at);
    for (const l of P[at].links) {
      const d = best.get(at) + l.km * (l.sea ? 2 : 1);
      if (d <= most && d < (best.get(l.to) ?? Infinity)) best.set(l.to, d), open.push(l.to);
    }
  }
  return Infinity;
}
const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const cross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

const wanted = [];
for (const [pair, length] of shared) {
  const [a, b] = pair.split('-').map((n) => P[Number(n)]);
  if (length < BORDER || a.links.some((l) => l.to === b.id) || !a.links.length || !b.links.length || !straight(a, b)) continue;
  wanted.push({ a, b, direct: km(a, b) });
}
const capitals = new Set(world.nations.map((n) => n.capital));
const most = (p) => (capitals.has(p.id) ? MOST_CAPITAL : MOST);
const factor = (w) => (w.a.nation === w.b.nation ? AROUND_HOME : AROUND);
let added = [];
for (;;) {
  let worst = null;
  for (const w of wanted) {
    if (w.done || w.a.links.length >= most(w.a) || w.b.links.length >= most(w.b)) continue;
    const times = byRoad(w.a.id, w.b.id, w.direct * 12) / w.direct;
    if (times >= factor(w) && (!worst || times > worst.times || (times === worst.times && w.a.id < worst.w.a.id))) worst = { w, times };
  }
  if (!worst) break;
  const { a, b, direct } = worst.w;
  worst.w.done = true;
  const river = (world.rivers ?? []).some((r) => r.some((v, i) => i && cross(a.center, b.center, r[i - 1], v)));
  const link = { km: direct, ...(river ? { river: true } : {}), ...(added.length % 2 ? { track: true } : {}) };
  a.links.push({ to: b.id, ...link });
  b.links.push({ to: a.id, ...link });
  added.push(`${a.name}–${b.name} ${direct} km (${worst.times === Infinity ? 'no way' : worst.times.toFixed(1) + ' times as far'})`);
}
if (!process.argv.includes('--dry')) writeFileSync(file, JSON.stringify(world));
const top = Math.max(...P.map((p) => p.links.length));
console.log(`${added.length} roads added to ${P.reduce((n, p) => n + p.links.length, 0) / 2 - added.length}; most at one place ${top}, ${P.filter((p) => p.links.length === 5).length} with five`);
if (process.argv.includes('--list')) console.log(added.join('\n'));
