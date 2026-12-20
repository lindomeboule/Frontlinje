// One-off, kept for the record: gives the nations and provinces of src/world/worldData.json English names.
// Only `name` fields change; geometry, links and ids stay as they were.
// Safe to run again on names that are already English (it also turns a doubled "South South Africa" into "Southern South Africa").
// Usage: node scripts/rename-world-en.mjs [src/world/worldData.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { ADJECTIVE, CENTRAL, DIRS, englishNationName, provinceDirection, SWEDISH_DIRS } from './world-names.mjs';

// a direction word as the data may hold it now: Swedish, English, or already the adjective form
const ADJECTIVE_BACK = Object.fromEntries(Object.entries(ADJECTIVE).map(([k, v]) => [v, k]));
const direction = (word) => SWEDISH_DIRS[word] ?? ADJECTIVE_BACK[word] ?? (DIRS.includes(word) || word === CENTRAL ? word : null);

const file = process.argv[2] ?? 'src/world/worldData.json';
const world = JSON.parse(readFileSync(file, 'utf8'));

for (const n of world.nations) {
  const name = englishNationName(n.code);
  const own = n.provinces.map((id) => world.provinces[id]);
  if (own.length === 1) own[0].name = name;
  else
    for (const p of own) {
      // a name made by gen-world.mjs ends with the English nation name and needs nothing
      if (p.name.endsWith(' ' + name)) continue;
      // "Nordöstra Fiji II" -> "Northeast Fiji II": the old name is "<direction> <Swedish nation name><suffix>"
      const dir = p.name.split(' ')[0];
      const suffix = p.name.slice(dir.length + 1 + n.name.length);
      if (!direction(dir) || p.name.slice(dir.length + 1, dir.length + 1 + n.name.length) !== n.name) throw new Error('unexpected province name ' + p.name);
      p.name = provinceDirection(direction(dir), name) + ' ' + name + suffix;
    }
  n.name = name;
}
writeFileSync(file, JSON.stringify(world));
console.log(`${world.nations.length} nations and ${world.provinces.length} provinces renamed`);
