// One-off, kept for the record: marks about half of the land links in src/world/worldData.json as tracks.
// Only `track: true` is added (on both directions of a link); geometry, names and ids stay as they were.
// The choice is fixed (mulberry32, seed 1910), so running it again on a file that has tracks gives the same file.
// Usage: node scripts/add-tracks.mjs [src/world/worldData.json]
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] ?? 'src/world/worldData.json';
const world = JSON.parse(readFileSync(file, 'utf8'));

let state = 1910;
function next() {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

for (const p of world.provinces) for (const l of p.links) delete l.track;

// every land link once (lower id first), then shuffle and take exactly half
const pairs = [];
for (const p of world.provinces) for (const l of p.links) if (!l.sea && p.id < l.to) pairs.push([p.id, l.to]);
for (let i = pairs.length - 1; i > 0; i--) {
  const j = next() % (i + 1);
  [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
}
const chosen = pairs.slice(0, Math.round(pairs.length / 2));
for (const [a, b] of chosen) {
  world.provinces[a].links.find((l) => l.to === b).track = true;
  world.provinces[b].links.find((l) => l.to === a).track = true;
}
writeFileSync(file, JSON.stringify(world));
console.log(`${chosen.length} of ${pairs.length} land links are tracks`);
