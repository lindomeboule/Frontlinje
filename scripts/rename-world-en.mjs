// One-off, kept for the record: gives the nations and provinces of src/world/worldData.json English names.
// Only `name` fields change; geometry, links and ids stay as they were.
// Usage: node scripts/rename-world-en.mjs [src/world/worldData.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { englishNationName, SWEDISH_DIRS } from './world-names.mjs';

const file = process.argv[2] ?? 'src/world/worldData.json';
const world = JSON.parse(readFileSync(file, 'utf8'));

for (const n of world.nations) {
  const name = englishNationName(n.code);
  const own = n.provinces.map((id) => world.provinces[id]);
  if (own.length === 1) own[0].name = name;
  else
    for (const p of own) {
      // "Nordöstra Fiji II" -> "Northeast Fiji II": the old name is "<direction> <Swedish nation name><suffix>"
      const dir = p.name.split(' ')[0];
      const suffix = p.name.slice(dir.length + 1 + n.name.length);
      if (!SWEDISH_DIRS[dir] || p.name.slice(dir.length + 1, dir.length + 1 + n.name.length) !== n.name) throw new Error('unexpected province name ' + p.name);
      p.name = SWEDISH_DIRS[dir] + ' ' + name + suffix;
    }
  n.name = name;
}
writeFileSync(file, JSON.stringify(world));
console.log(`${world.nations.length} nations and ${world.provinces.length} provinces renamed`);
