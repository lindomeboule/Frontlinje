// One-off, kept for the record: gives the nations and provinces of src/world/worldData.json English names.
// Only `name` fields change; geometry, links, tracks and ids stay as they were. Gives every nation its English name and
// its provinces the names provinceNames() makes (see world-names.mjs). Safe to run again: the result is the same.
// Usage: node scripts/rename-world-en.mjs [src/world/worldData.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { englishNationName, provinceNames } from './world-names.mjs';

const file = process.argv[2] ?? 'src/world/worldData.json';
const world = JSON.parse(readFileSync(file, 'utf8'));

for (const n of world.nations) {
  const name = englishNationName(n.code);
  const own = n.provinces.map((id) => world.provinces[id]);
  // the names depend only on where the provinces lie in the nation, so this changes no geometry and no links
  provinceNames(name, own.map((p) => p.center)).forEach((pn, i) => (own[i].name = pn));
  n.name = name;
}
writeFileSync(file, JSON.stringify(world));
console.log(`${world.nations.length} nations and ${world.provinces.length} provinces renamed`);
