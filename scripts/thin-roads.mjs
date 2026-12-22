// Takes away roads until no province has more than four, so that a place can be defended: run after gen-world.mjs and before
// add-rivers, add-tracks, add-sea-reach and name-provinces. Large provinces touched dozens of others (Moscow had 33 roads).
// The longest roads abroad go first. A road only goes when both its ends can still be reached from each other, inside the
// country when it was a road at home. The last road between two countries is kept as long as the four allow it.
// Then every country a person can lead gets a way to at least two others: islands get a sea crossing to the nearest coasts.
// Usage: node scripts/thin-roads.mjs [src/world/worldData.json]
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] ?? 'src/world/worldData.json';
const world = JSON.parse(readFileSync(file, 'utf8')), P = world.provinces;
/** roads a province may have, and a country's capital */
const MOST = 4, MOST_CAPITAL = 3;
/** a way round no longer than this many provinces, and as a last resort */
const ROUND = 6, ROUND_LAST = 40;
/** other countries a country can always get to */
const NEIGHBOURS = 2;

// the capitals are placed by name-provinces.mjs, which does not mind the roads: on a fresh map run that once first
const capitals = new Set(world.nations.map((n) => n.capital).filter((c) => c !== undefined));
if (!capitals.size) throw new Error('no capitals yet: run name-provinces.mjs first');
const cap = (p) => (capitals.has(p) ? MOST_CAPITAL : MOST);
const abroad = (a, b) => P[a].nation !== P[b].nation;

function wayRound(a, b, inside, longest) {
  let edge = [a];
  const seen = new Set(edge);
  for (let hop = 0; hop < longest; hop++) {
    const next = [];
    for (const p of edge)
      for (const l of P[p].links) {
        if ((p === a && l.to === b) || seen.has(l.to) || (inside && P[l.to].nation !== P[a].nation)) continue;
        if (l.to === b) return true;
        seen.add(l.to);
        next.push(l.to);
      }
    edge = next;
  }
  return false;
}
/** countries a country has a way to */
const reach = (n, without) => new Set(world.nations[n].provinces.flatMap((p) => P[p].links.filter((l) => !(without && ((p === without[0] && l.to === without[1]) || (p === without[1] && l.to === without[0])))).map((l) => P[l.to].nation)).filter((m) => m !== n)).size;

const before = P.reduce((s, p) => s + p.links.length, 0) / 2, most = Math.max(...P.map((p) => p.links.length));
const pairOnly = (a, b) => {
  let n = 0;
  for (const p of world.nations[P[a].nation].provinces) for (const l of P[p].links) if (P[l.to].nation === P[b].nation) n++;
  return n < 2;
};
/** one round of taking away; `strict`: the last road between two countries stays */
function thin(most, strict, longest, sea = false) {
  const stuck = new Set();
  for (;;) {
    let at = -1, over = 0;
    for (const p of P) if (!stuck.has(p.id) && p.links.length - most(p.id) > over) (over = p.links.length - most(p.id)), (at = p.id);
    if (at < 0) return stuck;
    const order = P[at].links.filter((l) => sea || !l.sea).sort((x, y) => Number(abroad(at, y.to)) - Number(abroad(at, x.to)) || y.km - x.km || x.to - y.to);
    const gone = order.find((l) => P[l.to].links.length > 2 && wayRound(at, l.to, !abroad(at, l.to), longest) && (!abroad(at, l.to) ||
      ((!strict || !pairOnly(at, l.to)) && [P[at].nation, P[l.to].nation].every((n) => reach(n, [at, l.to]) >= Math.min(NEIGHBOURS, reach(n))))));
    if (!gone) {
      stuck.add(at);
      continue;
    }
    P[at].links = P[at].links.filter((l) => l !== gone);
    P[gone.to].links = P[gone.to].links.filter((l) => l.to !== at);
  }
}
// ---- a road that runs past a third town, almost on top of the two roads by way of it, is not needed ----
const PAST = 1.12;
function dropDoubles() {
  let n = 0;
  for (const p of P)
    for (const l of [...p.links]) {
      if (l.sea || l.to < p.id) continue;
      const past = p.links.some((m) => !m.sea && m.to !== l.to && P[m.to].links.some((k) => !k.sea && k.to === l.to && m.km + k.km < l.km * PAST));
      if (!past || (abroad(p.id, l.to) && (pairOnly(p.id, l.to) || [p.nation, P[l.to].nation].some((c) => reach(c, [p.id, l.to]) < Math.min(NEIGHBOURS, reach(c)))))) continue;
      // inside a country the way round stays inside it
      if (!abroad(p.id, l.to) && !wayRound(p.id, l.to, true, ROUND)) continue;
      p.links = p.links.filter((m) => m !== l);
      P[l.to].links = P[l.to].links.filter((m) => m.to !== p.id);
      n++;
    }
  return n;
}
console.log('roads on top of others taken away:', dropDoubles());
thin(cap, true, ROUND);
thin(cap, false, ROUND);
thin(() => MOST, false, ROUND_LAST);
// an island with too many crossings gives up the longest
const stuck = thin(() => MOST, false, ROUND_LAST, true);

// ---- sea crossings for countries with too few neighbours ----
const shore = new Set(world.land.flatMap((poly) => poly[0].map(([x, y]) => `${x},${y}`)));
const coastal = P.map((p) => p.shape.reduce((n, poly) => n + poly[0].filter(([x, y]) => shore.has(`${x},${y}`)).length, 0) >= 2);
const added = [];
world.nations.forEach((n, id) => {
  if (n.provinces.length < 8) return; // always the computer's (Lesotho lies wholly inside South Africa)
  while (reach(id) < NEIGHBOURS) {
    let best = null;
    for (const a of n.provinces) {
      if (!coastal[a] || P[a].links.length >= MOST) continue;
      const known = new Set(n.provinces.flatMap((p) => P[p].links.map((l) => P[l.to].nation)));
      for (const b of P) {
        if (b.nation === id || known.has(b.nation) || !coastal[b.id] || b.links.length >= MOST) continue;
        const km = Math.max(1, Math.round(Math.hypot(P[a].center[0] - b.center[0], P[a].center[1] - b.center[1])));
        if (!best || km < best.km) best = { a, b: b.id, km };
      }
    }
    if (!best) throw new Error(`no way out of ${n.name}`);
    P[best.a].links.push({ to: best.b, km: best.km, sea: true });
    P[best.b].links.push({ to: best.a, km: best.km, sea: true });
    added.push(`${n.name}–${world.nations[P[best.b].nation].name} ${best.km}`);
  }
});
writeFileSync(file, JSON.stringify(world));
const seen = new Set([0]), queue = [0];
while (queue.length) for (const l of P[queue.pop()].links) if (!seen.has(l.to)) seen.add(l.to), queue.push(l.to);
if (seen.size !== P.length) throw new Error('the world has come apart');
console.log(`${before} links became ${P.reduce((s, p) => s + p.links.length, 0) / 2}; most at one place ${most} -> ${Math.max(...P.map((p) => p.links.length))}`);
console.log('sea crossings added:', added.join(', ') || 'none');
console.log('still over:', [...stuck].map((p) => `${P[p].name} ${P[p].links.length}`).join(', ') || 'none');
