# Frontlinje special troops, rivers and harbours Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Engineers, mountain troops and transport ships, the harbour, and the world's major rivers, in the sim, the AI, the map and the panels, without breaking old saves or running matches.

**Architecture:** Two one-off scripts add river lines, `river: true` link flags and each coastal province's sailing reach (`sails`) to `src/world/worldData.json`, the way `scripts/add-tracks.mjs` added tracks; `refreshFromWorld` copies the flags into old games. The sim gains three unit types, one building, a third route kind `'sail'`, sea battles by distance, standing work orders on armies (dig in, pave, bombard) and new combat modifiers; all in new small modules (`rivers.ts`, `sea.ts`, `works.ts`) beside the existing ones. The client draws rivers on the static canvas, the new figures from sprites, and offers the new orders on the desktop card and the phone sheet.

**Tech Stack:** TypeScript, Vitest, React 18 + Tailwind, d3-geo (scripts only), Node scripts in `scripts/*.mjs`. No new dependency: the shapefile is read by a small reader inside the script.

**Spec:** `docs/superpowers/specs/2026-12-20-frontlinje-special-troops-design.md` (with the art direction in `docs/superpowers/specs/2026-12-20-frontlinje-map-table-design.md`, section "Art direction (revised after style samples)").

## Global Constraints

- `src/sim` stays pure and deterministic: integers only, no `Date`, no `Math.random`, state mutated in place, a refused order leaves the state untouched. The AI stays pure and without randomness.
- Old saves and running matches load: new unit types start at 0, new link flags and `sails` come from the world data on load via `refreshFromWorld`, every new state field is optional.
- **Save version stays 7 and `WORLD_MAP_VERSION` stays 2.** Bumping the version would make `isOldMap` close every running match and `OLD_KEYS` drop every browser save; nothing here needs that, because every addition is optional or filled in on read (the same way tracks and routes arrived: "missing means road"). Geometry and ids do not change, so the map version does not either.
- Player text in English, British spelling. Exact copy from the spec: "Sail to…" (with the single character `…`), "Bombard", "Dig in", "Build road", "Build a harbour", "Build barracks".
- Same scoring, upkeep and food rules for the new units as for the others (ships eat and count as units; the harbour counts as a building).
- Art: rendered 3D sprites from `public/art/{128,256}` for figures, buildings and field works; river lines, the pontoon bridge and the paved-road overlay are drawn in code as lines.
- Phone: pinch and pan at or above 30 fps at 375×667 with Chrome's 4× CPU throttle (the map-table bar).
- Every task is TDD: failing test first, then code, then the test passes, then the full suite (`npx vitest run`) and `npx tsc --noEmit` pass.
- `tests/ai/simpleAi.test.ts` "100 nations under 10 seconds" is flaky under full-suite load: if only it fails, rerun it alone (`npx vitest run tests/ai/simpleAi.test.ts`); it must pass alone.
- Commit by path only: `git add -- <paths> && git commit -m "<message>" -- <paths>`. End every commit message with the co-author trailer line the controller gives you. Put no model identifiers in repo files.

## Review Focus

1. **An old save or stored match** (version 7, armies without `engineer`/`mountain`/`ship` hit points, edges without `river`/`sea`, no `sails`) loads in the browser and on the server, and plays on: new units at 0, rivers and sailing in effect after `refreshFromWorld` (Task 4 test `old save loads with the new units at 0 and the world flags`).
2. **An army's make-up changes mid-step** (engineers die in a road battle while crossing a river, or a merge adds units): the step length changes under it; it must never get a negative or stuck progress and must arrive no later than an army without engineers would (Task 5 test `losing engineers mid-crossing never strands the army`).
3. **An army of ships only**: it cannot march on land, cannot take a province, can sail, and dies if it lands alone in a defended enemy province (Task 4 tests `ships alone cannot march` and `ships alone take no province`).
4. **A voyage whose destination closes** (peace made, passage ended) while at sea: the army must end up standing in the port it left, not in the sea or in the closed land (Task 8 test `a voyage to a land that closes ends in the home port`).
5. **A bombard order that no longer holds** (peace, the army sailed out of range, its ships sunk, the province changed hands to the bomber's ally): the order ends silently and does no further damage; a target with no armies or buildings costs only morale (Task 9 test `bombard ends when it no longer holds`).

---

## File structure

| File | Responsibility |
|---|---|
| `scripts/rivers-from-shapefile.mjs` (new) | One-off: reads the Natural Earth 1:50m rivers shapefile, keeps major rivers, writes `data/rivers-50m.json` |
| `data/rivers-50m.json` (new, committed) | Major river lines in lon/lat, compact |
| `scripts/add-rivers.mjs` (new) | One-off: projects the rivers onto the world map, writes `rivers` and `river: true` link flags into `worldData.json` |
| `scripts/add-sea-reach.mjs` (new) | One-off: water raster, writes `sails` (coastal provinces a fleet can reach) into `worldData.json` |
| `src/world/world.ts` | `World.rivers`, `WorldLink.river`, `WorldProvince.sails` types |
| `src/sim/types.ts`, `balance.ts` | New unit types, building, fields, constants |
| `src/sim/rivers.ts` (new) | `segmentsCross`, `crossesRiver`, `bridged`, generated-map rivers |
| `src/sim/sea.ts` (new) | Sailing distance, reach, positions at sea, sea-battle grouping, bombarding |
| `src/sim/works.ts` (new) | Dig-in and pave work orders and their completion |
| `src/sim/movement.ts`, `combat.ts`, `orders.ts`, `conquest.ts`, `economy.ts`, `step.ts`, `view.ts`, `tracks.ts`, `worldSetup.ts`, `mapgen.ts` | Rules wired in |
| `src/app/save.ts`, `src/match/compact.ts` | Loading old states; not sending fixed data |
| `src/ai/simpleAi.ts` | AI uses the new troops |
| `src/game/art/sprites.ts` | Sprite set 2 |
| `src/game/map/*`, `src/game/WorldMap.tsx`, `src/game/text.ts` | Drawing |
| `src/game/map/armyActions.ts` (new) | Which special orders an army can be given, and their targets (pure, shared by desktop and phone) |
| `src/game/ui/ProvinceSection.tsx`, `ui/ArmyCard.tsx`, `costText.ts`, `words.ts`, `mobile/rules.ts`, `mobile/MobileShell.tsx`, `App.tsx`, `MatchApp.tsx` | Panels and orders |

## Shared names (defined once, used everywhere)

These are created in the task named and used unchanged later. Values are my calls where the spec says "my calls"; they are the spec's where it gives numbers.

- `UnitType` = `'infantry' | 'cavalry' | 'artillery' | 'armored' | 'engineer' | 'mountain' | 'ship'`; `UNIT_TYPES` in that order (new types appended, so damage, desertion and split orders keep ships last). `LAND_UNIT_TYPES` = `UNIT_TYPES` without `'ship'`. (Task 4)
- `Building` adds `'harbour'`, appended to `BUILDINGS`. (Task 4)
- `Edge` adds `river?: true` and `sea?: true`; `Province` adds `sails?: ProvinceId[]` (sorted ascending) and `fieldworks?: true`. (Task 4, 7)
- `Army` adds `riverRounds?: number` (Task 6), `work?: ArmyWork` (Task 7), `bombard?: ProvinceId` (Task 9). `ArmyWork` = `{ kind: 'dig'; done: number } | { kind: 'pave'; to: ProvinceId; done: number }`.
- `GameState` adds `paved?: [ProvinceId, ProvinceId][]` (pairs lower id first, list sorted). (Task 7)
- `Route` (in `tracks.ts`) = `'road' | 'track' | 'sail'`. (Task 8; Task 5 may already widen it)
- New orders: `{ type: 'sail'; nation; army; to: ProvinceId }`, `{ type: 'bombard'; nation; army; target: ProvinceId | null }`, `{ type: 'dig'; nation; army }`, `{ type: 'pave'; nation; army; to: ProvinceId }`.
- Helpers in `types.ts` (Task 4): `landUnits(army: Pick<Army,'hp'>): number` (unitCount over land types), `shipCount(army: Pick<Army,'hp'>): number`.
- Balance constants (Task 4 adds all of them, so later tasks only import):

| Constant | Value |
|---|---|
| `SPEED_M_PER_STEP` engineer / mountain / ship | 667 / 667 / 1333 (ship: sailing pace; ships add no land pace) |
| `ATTACK_PER_UNIT` engineer / mountain / ship | 1 / 2 / 0 |
| `DEFENSE_PER_UNIT` engineer / mountain / ship | 1 / 2 / 0 |
| `MOUNTAIN_STRENGTH_PERCENT` | 110 |
| `MOUNTAIN_TERRAIN_PERCENT: Record<Terrain, number>` | plain 75, forest 150, mountain 150, coast 100 |
| `UNIT_COST` engineer / mountain / ship | `{ wood: 20, iron: 10, money: 40 }` / `{ food: 15, money: 35 }` / `{ wood: 40, iron: 20, coal: 10, money: 80 }` |
| `UNIT_STEPS` engineer / mountain / ship | 216 / 216 / 288 |
| `UNIT_NEEDS` engineer / mountain / ship | barracks / barracks / harbour |
| `BUILDING_COST.harbour`, `BUILDING_STEPS.harbour` | `{ wood: 50, iron: 20, money: 100 }`, 288 |
| `RIVER_STEP_PERCENT` | 150 |
| `RIVER_ATTACK_PERCENT`, `RIVER_ROUNDS` | 75, 3 |
| `UNITS_PER_ENGINEER` | 10 |
| `FIELDWORKS_DEFENSE` | 25 (percent less damage, like `FORTRESS_DEFENSE`; the larger of the two applies) |
| `DIG_STEPS`, `PAVE_STEPS` | 144, 432 |
| `SHIP_CAPACITY` | 10 |
| `SAIL_MAX_KM` | 1500 |
| `SEA_FIGHT_KM` | 150 |
| `SHIP_SEA_PERCENT`, `NO_SHIP_SEA_PERCENT` | 150, 25 |
| `SAIL_SIGHT_KM`, `BOMBARD_KM` | 300, 300 |
| `BOMBARD_MORALE`, `BOMBARD_BUILDING_CHANCE` | 2, 10 |

- New `MSG` entries (Task 4, 7, 8, 9 add their own; exact copy):
  - `notCoastal: 'Only a coastal province can have a harbour.'`
  - `shipsCannotMarch: 'Ships can only sail.'`
  - `notEnoughShips: 'Not enough ships: one ship carries 10 units.'`
  - `notInPort: 'The army must stand in a coastal province.'`
  - `cantSailThere: "The ships can't sail there."`
  - `noEngineers: 'The army has no engineers.'`
  - `cantDigHere: "Field works can only be dug in your own or an ally's province."`
  - `alreadyDugIn: 'The province already has field works.'`
  - `alreadyPaved: 'That track is already a road.'`
  - `noShips: 'The army has no ships.'`
  - `cantBombard: 'Pick an enemy coast on the same sea within 300 km.'`

---

### Task 1: Sprite set 2

**Files:**
- Modify: `src/game/art/sprites.ts`
- Test: `tests/game/sprites.test.ts`
- Add (controller supplies files): `public/art/128/{engineer,mountain,harbour,harbour_build,fieldworks}.png`, `public/art/256/` the same five
- Modify: `docs/superpowers/specs/2026-12-20-frontlinje-special-troops-design.md` (revision note)

**Interfaces:**
- Produces: `SpriteName` includes `'engineer' | 'mountain' | 'harbour' | 'harbour_build' | 'fieldworks'`. The transport ship unit and boats at sea use the existing `'ship'` sprite. Task 4 maps unit types to sprites; Task 11 and 12 draw them.

The five new sprites, for the controller's image generation (same rules as the existing set: rendered 3D miniature, muted colours, our own grey-green coat and round helmet, transparent PNG, object standing on the bottom edge, 128 and 256 px, no other game's assets):
- `engineer`: a sapper with a spade over the shoulder and a pack.
- `mountain`: a mountain trooper with an alpenstock and a coiled rope, soft mountain cap instead of the helmet.
- `harbour`: a small stone quay with a wooden jetty and one moored wooden transport boat (it replaces the quay sprite at a capital that has a harbour, so the same footprint as `quay`).
- `harbour_build`: the same quay with timber piles and a half-built jetty, no boat.
- `fieldworks`: a short sandbag trench with a timber revetment, low and wide.

- [ ] **Step 1: Write the failing test** — in `tests/game/sprites.test.ts` change the count test to `expect(SPRITE_NAMES.length).toBe(32)` and `expect(names.size).toBe(32)`, and add:

```ts
it('sprite set 2 is listed', () => {
  for (const n of ['engineer', 'mountain', 'harbour', 'harbour_build', 'fieldworks']) expect(names.has(n)).toBe(true);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/game/sprites.test.ts` — Expected: FAIL (27 names).
- [ ] **Step 3: Append the five names to `SPRITE_NAMES`** after `'ship'`, in the order above. Change nothing else in `sprites.ts`.
- [ ] **Step 4: PNG files — controller supplies files.** The implementer does not make images. Run the test: the new names pass; `every sprite exists at both sizes` fails until the ten PNGs are in place. Stop and report that the code step is done and the test waits for the files; the controller adds them and reruns `npx vitest run tests/game/sprites.test.ts` — Expected: PASS.
- [ ] **Step 5: Spec revision note** — in the special-troops spec, replace "art made in code in the war-table style" in Constraints with "art as in the map-table spec's revised art direction (rendered 3D sprites)", and add at the end of the spec:

```markdown
## Revision note (2026-12-22)

- Art direction changed after this spec was approved: figures, buildings and field works are rendered 3D sprites (see the map-table spec, "Art direction (revised after style samples)"). New sprites: engineer, mountain, harbour, harbour_build, fieldworks; the transport ship and boats at sea use the existing ship sprite. River lines, the pontoon bridge and the paved road stay drawn in code as lines.
```

- [ ] **Step 6: Full suite and tsc**, then commit `src/game/art/sprites.ts tests/game/sprites.test.ts docs/superpowers/specs/2026-12-20-frontlinje-special-troops-design.md` plus the ten PNGs: "Sprite set 2: engineer, mountain trooper, harbour, field works".

---

### Task 2: Rivers in the world data

**Files:**
- Create: `scripts/rivers-from-shapefile.mjs`, `data/rivers-50m.json`, `scripts/add-rivers.mjs`
- Modify: `src/world/world.ts`, `src/world/worldData.json`
- Test: `tests/world/rivers.test.ts`

**Interfaces:**
- Produces: `World.rivers?: Point[][]` (projected km, integers, same frame as province centres); `WorldLink.river?: true` (land links only, set on both directions).

Source: the Natural Earth `ne_50m_rivers_lake_centerlines` set (`.shp` + `.dbf`) downloaded to `C:/Users/alla/AppData/Local/Temp/claude/s/451411302241/scratchpad/rivers-dl/`. That folder is scratch: only `data/rivers-50m.json` is committed. Fields used: `scalerank`, `featurecla`, `name`.

Decisions: keep `featurecla === 'River'` and `scalerank <= 4` (about 150 records: Danube, Rhine, Volga, Nile, Mississippi, Yangtze, Dnipro, Oder, Seine… — the Rhine is scalerank 4, so 3 would lose it); drop `Lake Centerline` and `Canal`. No dependency: polyline shapes are read by a 40-line reader in the script.

- [ ] **Step 1: Write the failing tests** in `tests/world/rivers.test.ts` (import `WORLD` from `src/world/world`, and the river file with `readFileSync`):
  - `rivers-50m.json has only major rivers` — `data/rivers-50m.json` parses; `rivers.length` between 100 and 200; every entry has `name`, `scalerank <= 4`, `lines` of at least one line of at least 2 `[lon, lat]` points with `-180 <= lon <= 180`, `-90 <= lat <= 90`; names include `'Danube'`, `'Volga'`, `'Nile'`, `'Mississippi'`.
  - `the world has river lines` — `WORLD.rivers` has at least 100 lines; every point is integer and inside `[0, width] × [0, height]`.
  - `river flags are land-only and symmetric` — for every link with `river`, `!l.sea` and the reverse link also has `river`.
  - `a fair share of land links cross a river` — between 4 % and 25 % of land links (counted once per pair).
  - `the Danube runs between Romania and Bulgaria` — some link between a province of nation `'Romania'` and one of `'Bulgaria'` has `river`.
  - `geometry is unchanged` — `WORLD.provinces.length === 1400`, `WORLD.nations.length === 175`, and the province-0 centre equals the value read from `git show HEAD:src/world/worldData.json` before the change (hard-code the two numbers in the test).
  - `rivers stay small` — `JSON.stringify(WORLD.rivers).length < 150_000`.
- [ ] **Step 2: Run** `npx vitest run tests/world/rivers.test.ts` — Expected: FAIL (no file, no `rivers`).
- [ ] **Step 3: Write `scripts/rivers-from-shapefile.mjs <dir> <out>`** — usage `node scripts/rivers-from-shapefile.mjs <rivers-dl dir> data/rivers-50m.json`. Readers:
  - `.shp`: 100-byte header; then records, each an 8-byte big-endian header (record number, content length in 16-bit words) and content: little-endian `int32` shape type (3 = PolyLine, 0 = null, skip it), four `float64` bbox, `int32 numParts`, `int32 numPoints`, `int32 parts[numParts]`, then `numPoints` × (`float64 x` = lon, `float64 y` = lat). Part `k` runs from `parts[k]` to `parts[k+1]` (or the end).
  - `.dbf`: `uint32` record count at byte 4, `uint16` header length at 8, `uint16` record length at 10; 32-byte field descriptors from byte 32 until byte `0x0D` (name: 11 bytes NUL-padded, type at +11, length at +16); each record starts with one deletion-flag byte, then the fields in order, as UTF-8 text, trimmed. Record `i` of the dbf belongs to shape record `i`.
  - Keep the records above; simplify each line with Douglas–Peucker at 0.02°, round coordinates to 0.01°, drop lines with fewer than 2 points. Write `{ source: 'Natural Earth 1:50m rivers and lake centerlines (public domain), naturalearthdata.com', rivers: [{ name, scalerank, lines }] }` sorted by `scalerank` then `name`.
- [ ] **Step 4: Run it** and commit-ready check: `node scripts/rivers-from-shapefile.mjs "C:/Users/alla/AppData/Local/Temp/claude/s/451411302241/scratchpad/rivers-dl" data/rivers-50m.json` prints the count kept; the file is under 120 KB.
- [ ] **Step 5: Add types** to `src/world/world.ts`: `river?: true` on `WorldLink` ("the line between the two centres crosses a major river (land links only, set on both sides)"), `rivers?: Point[][]` on `World` ("major rivers, simplified, for drawing").
- [ ] **Step 6: Write `scripts/add-rivers.mjs [data/rivers-50m.json] [src/world/worldData.json]`** — a one-off like `add-tracks.mjs`: only `rivers` and `river: true` are added; geometry, names and ids stay as they are; running it again gives the same file.
  - Projection: `geoNaturalEarth1().scale(6371).translate([0, 0])` exactly as in `gen-world.mjs`, then the world's offset. The offset is not stored, so find it: project every vertex of the source country `'752'` (Sweden) and of `'036'` (Australia) from `data/countries-110m.json` (via `topojson-client` `feature`), take each projected bbox's min x and min y, subtract them from the min x and min y of that nation's stored `outline` in the world data; the two offsets must agree within 8 km (`RES * 2`), else throw. Use their mean, rounded.
  - Project each river line, drop points that fall outside `[0, width] × [0, height]` (split the line there), simplify with Douglas–Peucker at 6 km, round to integers, drop lines under 2 points. Write as `world.rivers`.
  - Flags: first delete every `river` on every link; then for every land link (not `sea`), lower id first, set `river: true` on both directions when the segment between the two centres properly crosses any river segment (`segmentsCross`: orientation test, touching end points do not count). Use a coarse grid (cell 200 km) of river segments so the check is not 1400 × all segments.
  - Print the number of lines, points, and river links of all land links.
- [ ] **Step 7: Run** `node scripts/add-rivers.mjs`, then `npx vitest run tests/world/rivers.test.ts` — Expected: PASS. If the Danube test fails, check the offset first (draw nothing; print the projected Danube's bbox against Romania's outline bbox).
- [ ] **Step 8: Full suite and tsc**, commit `scripts/rivers-from-shapefile.mjs scripts/add-rivers.mjs data/rivers-50m.json src/world/world.ts src/world/worldData.json tests/world/rivers.test.ts`: "World data: major rivers and the links that cross them".

---

### Task 3: Sailing reach in the world data

**Files:**
- Create: `scripts/add-sea-reach.mjs`
- Modify: `src/world/world.ts`, `src/world/worldData.json`, the special-troops spec (revision note)
- Test: `tests/world/seaReach.test.ts`

**Interfaces:**
- Produces: `WorldProvince.sails?: number[]` — for a coastal province, the other coastal provinces its ships can sail to, ascending; absent on inland provinces.

Decision (the spec leaves the data format to the builder): instead of naming sea basins, each coastal province lists the coastal provinces reachable **by water within 2,000 km of sailing** whose centres are **within `SAIL_MAX_KM` (1,500 km)**. This is what "same sea" was for: ships cannot cross land, isthmuses (Panama's two coasts are thousands of km apart by water) or between two coasts of a country facing different seas, and it needs no hand-drawn basins. Straits narrower than the raster cell are closed, so a sea the 1:110m land outline closes off (the Black Sea, the Caspian) is its own sea.

- [ ] **Step 1: Write the failing tests** in `tests/world/seaReach.test.ts` (coastal = `coastalProvinces(WORLD)` from `src/game/map/towns.ts`, which mirrors the sim's coast rule):
  - `only coastal provinces sail, and only to coastal provinces` — every province with `sails` is coastal, every id in it is coastal and not itself; at least 80 % of coastal provinces have a non-empty list.
  - `sailing reach is symmetric and ascending`.
  - `nothing beyond 1,500 km` — every pair's centre distance ≤ 1500.
  - `the Baltic is one sea` — some province of `'Sweden'` lists some province of `'Finland'`.
  - `the Caucasus is land` — no province of `'Azerbaijan'` lists any province of `'Georgia'`, and the reverse.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Add `sails?: number[]`** to `WorldProvince` in `world.ts` with the doc line above.
- [ ] **Step 4: Write `scripts/add-sea-reach.mjs [src/world/worldData.json]`** — one-off like `add-tracks.mjs`; deletes and rewrites only `sails`. Algorithm:

```text
CELL = 10 km; grid W = ceil(width/CELL)+2, H = ceil(height/CELL)+2; land = Uint8Array(W*H)
rasterise every polygon of world.land (outer ring minus holes) by scanline at cell centres -> land=1
coastal(p) = same rule as createWorldGame: >= 2 outer-ring vertices of p.shape on a world.land outer ring, or a sea link
seeds(p) = for each such coastline vertex of p, the water cells within 2 cells of it (land==0)
for each coastal p: multi-source BFS over water cells from seeds(p), 8-connected, cost 10 per straight step and 14 per diagonal,
  stop past 2000 km; record, per water cell reached, the cost
  sails(p) = coastal q != p with any seed cell of q reached and |centre p - centre q| <= 1500
make it symmetric by keeping only pairs found from both sides; sort ascending; write only non-empty lists
```

  Print the number of coastal provinces, those with sails, and the mean list length.
- [ ] **Step 5: Run** `node scripts/add-sea-reach.mjs`, then the test — Expected: PASS. The file grows by under 150 KB.
- [ ] **Step 6: Spec revision note** — append to the spec's "Revision note (2026-12-22)": "Same sea: the world data lists, for each coastal province, the coastal provinces reachable by water within 2,000 km of sailing and within 1,500 km centre to centre (`sails`), instead of named basins. Straits narrower than 10 km in the 1:110m outline count as closed."
- [ ] **Step 7: Full suite and tsc**, commit `scripts/add-sea-reach.mjs src/world/world.ts src/world/worldData.json tests/world/seaReach.test.ts docs/superpowers/specs/2026-12-20-frontlinje-special-troops-design.md`: "World data: where each coast's ships can sail".

---

### Task 4: New unit types, the harbour, and world flags in the sim

**Files:**
- Modify: `src/sim/types.ts`, `src/sim/balance.ts`, `src/sim/messages.ts`, `src/sim/orders.ts`, `src/sim/movement.ts`, `src/sim/conquest.ts`, `src/sim/worldSetup.ts`, `src/sim/mapgen.ts`, `src/app/save.ts`, `src/match/compact.ts`, `src/game/words.ts`, `src/game/costText.ts`, `src/game/art/sprites.ts`
- Create: `src/sim/rivers.ts`
- Modify tests that build `hp` literals (`tests/sim/helpers.ts` and the files `grep -rln "armored: [0-9]" tests` lists): spread `noUnits()` so they compile
- Test: `tests/sim/specialUnits.test.ts`, `tests/sim/worldFlags.test.ts`, `tests/app/save.test.ts`, `tests/game/sprites.test.ts`

**Interfaces:**
- Consumes: Task 2 `WorldLink.river`, `World.rivers`; Task 3 `WorldProvince.sails`; Task 1 sprite names.
- Produces: everything under "Shared names" for unit types, building, `Edge.river/sea`, `Province.sails`, constants and `MSG` entries listed for this task; `landUnits`, `shipCount`, `LAND_UNIT_TYPES`; `segmentsCross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean` and `crossesRiver(state: GameState, a: ProvinceId, b: ProvinceId): boolean` in `src/sim/rivers.ts`; `unitSprite` for the new types (`engineer → 'engineer'`, `mountain → 'mountain'`, `ship → 'ship'`); `unlockText(unit): 'Build barracks' | 'Build a factory' | 'Build a harbour'`.

- [ ] **Step 1: Write the failing tests.**
  `tests/sim/specialUnits.test.ts` (use `tiny()` from `tests/sim/helpers.ts`; give province 0 `terrain: 'coast'` where needed):
  - `recruits an engineer and a mountain trooper in barracks` — with barracks, `recruit` engineer pays `{ wood: 20, iron: 10, money: 40 }`, is ready after 216 steps, joins the standing army (`hp.engineer === 10`); same for mountain (`{ food: 15, money: 35 }`, 216).
  - `a ship needs a harbour` — `recruit` ship without harbour → `MSG.buildingMissing`; with one: pays `{ wood: 40, iron: 20, coal: 10, money: 80 }`, 288 steps.
  - `a harbour only by the sea` — `build` harbour on a `plain` province → `{ ok: false, reason: MSG.notCoastal }`, stock unchanged; on `coast`: pays `{ wood: 50, iron: 20, money: 100 }`, done after 288 steps, `buildings` ends with `'harbour'`.
  - `ships add no pace on land` — `armySpeed` of 5 infantry + 1 ship is 667; of ships only is 0.
  - `ships alone cannot march` — `move` order for an army of only ships → `MSG.shipsCannotMarch`.
  - `ships alone take no province` — an army of only ships standing in an enemy province with no enemy army: after `resolveConquest` the owner is unchanged.
  - `old armies count the new units as none` — `unitCount`, `landUnits` and `shipCount` of `{ ...noUnits(), infantry: 30, ship: 20 }` are 5, 3 and 2.
  `tests/sim/worldFlags.test.ts`:
  - `a world game carries rivers, sea links and sailing reach` — `createWorldGame(WORLD, { seed: 1, human: null })`: for every link, `Edge.river === WorldLink.river`, `Edge.sea === WorldLink.sea`; `provinces[i].sails` equals `WORLD.provinces[i].sails` (both absent or equal arrays).
  - `refreshFromWorld adds the flags to an old game` — strip `river`, `sea` and `sails` from a fresh world game, call `refreshFromWorld`, compare as above.
  - `generated maps have rivers and reach` — `createGame({ seed: 3, nations: 6, humanNation: null })`: some edge has `river`, every `river` is symmetric; every coast province with another coast province within 1500 km has `sails`; and `createGame` with seed 3 gives the same provinces' owners, terrain and resources as before this task (compare with values recorded from master in the test — mapgen must not draw rivers from the shared rng).
  `tests/app/save.test.ts`:
  - `old save loads with the new units at 0 and the world flags` — serialise a world game, delete `engineer`, `mountain`, `ship` from every army's `hp` and `river`/`sea`/`sails` from provinces; `deserialize` succeeds; every army has the three keys at 0; after `refreshFromWorld` the flags are back. Same through `deserializeStored`.
  - `a save with a harbour and new units round-trips`.
  - `a damaged new unit is refused` — `hp.ship = -1` throws.
  `tests/game/sprites.test.ts`: `unitSpriteCoversAllUnitTypes` also expects `unitSprite('engineer') === 'engineer'`, `'mountain'`, `'ship'`; `buildingSpriteCoversAll` includes `'harbour'`.
  `tests/game` (existing cost text test file, or `tests/game/text.test.ts`): `unlockText('ship') === 'Build a harbour'`, `unlockText('engineer') === 'Build barracks'`.
- [ ] **Step 2: Run** the new and changed tests — Expected: FAIL (types and values missing; also compile errors).
- [ ] **Step 3: Types and balance.** Extend `UnitType`, `UNIT_TYPES`, `noUnits`, `Building`, `BUILDINGS`, `Edge`, `Province` as in "Shared names"; add `LAND_UNIT_TYPES`, `landUnits`, `shipCount`; add every constant in the table to `balance.ts` (all of them now, so later tasks only import). Add this task's `MSG` entries (`notCoastal`, `shipsCannotMarch`).
- [ ] **Step 4: Rules.**
  - `orders.ts` `build`: harbour on a province whose `terrain !== 'coast'` → `MSG.notCoastal`. `move`: an army with `landUnits(army) === 0` → `MSG.shipsCannotMarch`.
  - `movement.ts` `armySpeed`: the slowest of the land types present; 0 when there are none.
  - `conquest.ts` `resolveConquest`: skip armies with `landUnits(army) === 0`.
- [ ] **Step 5: World flags.**
  - `src/sim/rivers.ts`: `segmentsCross` (proper crossing by orientation; collinear or touching ends do not count) and `crossesRiver` (the edge `a→b` has `river`).
  - `worldSetup.ts`: `createWorldGame` copies `river` and `sea` onto each `Edge` (as it copies `track`) and `sails` onto each `Province` (a copy of the array; omitted when absent). `refreshFromWorld` sets/deletes `river` and `sea` exactly as it does `track`, and sets or deletes `sails`.
  - `mapgen.ts`: after the tracks, a local generator (mulberry32 seeded from the current `s.rng` value, which it does not advance) draws 3 straight river lines across the map's bounding box; an edge whose centre segment `segmentsCross`es one gets `river: true` on both sides. Then `sails` for every `coast` province: the other `coast` provinces within `SAIL_MAX_KM` centre to centre, ascending. Neither step may call `randInt(s, …)`.
- [ ] **Step 6: Loading and sending.**
  - `save.ts`: `UNITS` and `BUILDINGS` lists gain the new values. In `read`, before any check, give every army object missing `engineer`, `mountain` or `ship` in `hp` the value 0 (only those three keys; anything else stays a check). Edge check allows `river` and `sea` (`undefined` or `true`); province check allows `sails` (array of province ids) and `fieldworks` (`undefined` or `true`).
  - `compact.ts`: `CompactProvince` also omits `sails`; `compactView` drops it; `expandView` copies it from `base` (absent stays absent).
- [ ] **Step 7: Words and art maps.** `words.ts`: `UNIT_NAME` engineer `'engineer'`, mountain `'mountain trooper'`, ship `'transport ship'`; `UNIT_PLURAL` `'engineers'`, `'mountain troops'`, `'transport ships'`; `BUILDING_NAME.harbour = 'harbour'`, `BUILDING_ICON.harbour = '⚓'`, `BUILDING_HELP.harbour = 'Lets you build transport ships here. Coastal provinces only.'`. `costText.ts` `unlockText`: `'Build a harbour'` for units needing a harbour. `sprites.ts` `UNIT_SPRITE` gains the three types.
- [ ] **Step 8: Fix test literals** so the suite compiles: every test `hp: { infantry, cavalry, artillery, armored }` literal becomes `hp: { ...noUnits(), infantry: … }`. Do not change any expectation.
- [ ] **Step 9: Run** the new tests — Expected: PASS. Full suite and tsc (rerun the 100-nations test alone if only it fails).
- [ ] **Step 10: Commit** the files above: "Sim: engineers, mountain troops, transport ships and the harbour; rivers and sailing reach from the world".

---

### Task 5: Rivers and mountain troops on the march

**Files:**
- Modify: `src/sim/movement.ts`, `src/sim/orders.ts`, `src/sim/combat.ts` (meeting test only), `src/sim/view.ts`, `src/sim/rivers.ts`, `src/game/map/marks.ts`, `src/game/text.ts`, `src/game/map/routeOrders.ts`
- Test: `tests/sim/riverMarch.test.ts`, `tests/game/hoursLeftSim.test.ts`, `tests/sim/view.test.ts`

**Interfaces:**
- Consumes: Task 4 constants, `crossesRiver`, `landUnits`.
- Produces:
  - `bridged(army: Pick<Army,'hp'>): boolean` in `rivers.ts` — at least one engineer and `engineers * UNITS_PER_ENGINEER >= unitCount(army)`.
  - `stepM(state, army, from, to, route): number` (existing signature) — road/track: `roadM`, times `RIVER_STEP_PERCENT / 100` (rounded) when the edge crosses a river and the army is not `bridged`.
  - `trackSpeed(army: Army): number` in `movement.ts` — the slowest of the land types present, each at `SPEED_M_PER_STEP[t]` for mountain troops and `Math.floor(SPEED_M_PER_STEP[t] / 2)` for the rest; 0 with no land units.
  - `ArmyView` gains `stepM: number` (the length of the step it is on, 0 when standing; for every army seen), `trackSpeedM?: number` and `bridged?: boolean` (only where `speedM` is shown), `pontoon: boolean` (on a river step and bridged; for every army seen).
  - `hoursLeft(view, army)` reads `trackSpeedM` for track steps and multiplies a river step's length by `RIVER_STEP_PERCENT / 100` unless `army.bridged`; its `army` pick adds `'trackSpeedM' | 'bridged'`.

- [ ] **Step 1: Write the failing tests** in `tests/sim/riverMarch.test.ts` (use `tiny()`, all provinces owned by nation 0 as in `hoursLeftSim`, mark edge 0–1 `river: true` both ways):
  - `a river step takes half as long again` — 5 infantry from 0 to 1: steps to arrive = `ceil(45000 / 667)`; without the river `ceil(30000 / 667)`.
  - `engineers bridge the river` — 9 infantry + 1 engineer: `ceil(30000 / 667)`; 10 infantry + 1 engineer (11 units, cover 10): river time.
  - `mountain troops keep road pace on a track` — mountain troops only on a track step: `ceil(30000 / 667)`; with 1 infantry added: `ceil(30000 / 333)`.
  - `turning back on a river step goes back the way it came` — progress 15000 of a 45000 step, `turnBack`: arrives back after `ceil(15000 / 667)` steps.
  - `losing engineers mid-crossing never strands the army` — bridged army at progress 29000 on the river step; set `hp.engineer = 0`; it arrives within `ceil((45000 - 29000) / 667) + 1` steps and `progressM` is never negative.
  - `armies meeting on a river road meet when their shares add up` — a bridged and an unbridged enemy army on the same river road from opposite ends meet on the first step where `xProgress / xStepM + yProgress / yStepM >= 1`, not before.
  - `a track is hidden until three quarters of its river length` — viewer sees an enemy on a river track at progress ≥ 3/4 of 45000, not at 3/4 of 30000.
  In `tests/game/hoursLeftSim.test.ts` add (same `within1` helper): `hoursLeft matches the sim: a river step`, `…: a river step with engineers`, `…: mountain troops on a track`, `…: mixed army on a track`.
  In `tests/sim/view.test.ts`: `stepM, pontoon and the near-only paces` — a bridged army on a river step shows `pontoon: true` and `stepM === 30000` to an enemy; `trackSpeedM` and `bridged` are present only where `speedM` is.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `bridged`, `trackSpeed`, the river factor in `stepM`, and `stepSpeed` for `'track'` using `trackSpeed(army)` (still no railway).
- [ ] **Step 4: Use `stepM` wherever a step's length is meant:** `orders.ts` `turnBack` (length of the step it turns on), `view.ts` `armySeen` (three quarters of the track step), and `combat.ts` `findBattles` road meeting: `x.progressM * yLen + y.progressM * xLen >= xLen * yLen` with each army's own `stepM`.
- [ ] **Step 5: View and client.** `viewFor` fills the new `ArmyView` fields. `hoursLeft` as above. `armyPoint` (`text.ts`) and `routeLegs` (`routeOrders.ts`) take the first leg's share as `progressM / stepM` when `stepM > 0` (fall back to the edge km).
- [ ] **Step 6: Run** the tests — Expected: PASS. Full suite and tsc.
- [ ] **Step 7: Commit**: "Sim: rivers slow a march unless engineers bridge them; mountain troops keep pace on tracks".

---

### Task 6: Rivers, mountain troops and engineers in battle

**Files:**
- Modify: `src/sim/combat.ts`, `src/sim/movement.ts`, `src/sim/types.ts`, `src/app/save.ts`
- Test: `tests/sim/specialCombat.test.ts`

**Interfaces:**
- Consumes: Task 4 constants and power tables; Task 5 `bridged`.
- Produces: `Army.riverRounds?: number` (rounds left at the river penalty, 1–3).

Rules (the spec's, with my calls marked):
- An army that ends a step by road or track across a river, not bridged, gets `riverRounds = RIVER_ROUNDS`. In each battle round it fights in, its strength is `× RIVER_ATTACK_PERCENT / 100` and then `riverRounds` drops by one (deleted at 0). If it is not in a battle on the step it arrived, the flag is deleted (it crossed into an undefended province). Moving on deletes it, like `surprise`.
- Per unit strength: `count × power[t]`, mountain troops `× MOUNTAIN_STRENGTH_PERCENT / 100`, and in a battle inside a province (not on a road, not at sea) also `× MOUNTAIN_TERRAIN_PERCENT[province.terrain] / 100`, for attacker and defender alike. Sum in hundredths and floor once per army so small armies do not lose to rounding.
- Engineers fight at 1/1, ships at 0/0 on land (from the tables).

- [ ] **Step 1: Write the failing tests** in `tests/sim/specialCombat.test.ts`. Pin the damage roll by comparing two otherwise equal battles from the same `rng` (as existing combat tests do), or read the strength through an exported pure helper `armyStrength(state: GameState, battle: Battle, army: Army, atHome: boolean): number` (export it and the `Battle` type from `combat.ts`): one army's strength with surprise, river, mountain and sea factors, before the defender's morale and the nation's spending factor, which `fightRound` still applies to the nation's sum:
  - `a river crossing weakens the first three rounds` — attacker across a river edge: strength 75 % of the same attack without the river in rounds 1–3, 100 % in round 4.
  - `engineers cross without the penalty`.
  - `the penalty is dropped when nobody is there` — crossing into an empty province, then attacked there next hour: full strength.
  - `mountain troops: plus half in mountains and forest, minus a quarter on plain` — 10 mountain troops attacking: strength 2×10×1.10×1.50 = 33 in mountain, 33 in forest, 16 on plain (floor of 16.5), 22 on coast; on a road battle 22.
  - `the terrain bonus is only the mountain troops' share` — 5 mountain + 5 infantry in a mountain province: 5×2×1.65 + 5×2 = 26 (floor of 26.5).
  - `engineers are half infantry and ships do not fight on land` — 10 engineers attack at 10; 10 ships at 0.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `riverRounds` (set in `moveArmies` on arrival, as `surprise` is), the strength helper and its use in `fightRound`, the drop after each round and the clean-up in `resolveCombat`. `save.ts` accepts `riverRounds` (`undefined` or integer 1–3).
- [ ] **Step 4: Run** — Expected: PASS. Full suite and tsc.
- [ ] **Step 5: Commit**: "Sim: river crossings, mountain terrain and engineers in battle".

---

### Task 7: Field works and paved tracks

**Files:**
- Create: `src/sim/works.ts`
- Modify: `src/sim/types.ts`, `src/sim/orders.ts`, `src/sim/step.ts`, `src/sim/movement.ts`, `src/sim/combat.ts`, `src/sim/conquest.ts`, `src/sim/tracks.ts`, `src/sim/view.ts`, `src/sim/messages.ts`, `src/app/save.ts`, `src/game/map/marks.ts`
- Test: `tests/sim/works.test.ts`, `tests/app/save.test.ts`, `tests/game/hoursLeftSim.test.ts`

**Interfaces:**
- Consumes: Task 4 constants; Task 5 `stepSpeed`, `trackSpeed`, `hoursLeft`.
- Produces:
  - Orders `dig` and `pave` (see "Shared names"); `Army.work`, `Province.fieldworks`, `GameState.paved`.
  - `isPaved(paved: readonly [number, number][] | undefined, a: number, b: number): boolean` in `tracks.ts`.
  - `finishArmyWork(state: GameState): void` in `works.ts`, called from `step` right after `finishWork`.
  - `NationView.paved: [number, number][]` (public); `ArmyView.work?: ArmyWork` (own and allied armies only); `ProvinceView.fieldworks` only when the province is visible.
  - `hoursLeft` view pick adds `'paved'`; a paved track step runs at `speedM` with no railway.

Rules:
- `dig`: the army stands (`path` empty), is not in battle, has an engineer (`MSG.noEngineers`), stands in its own or an allied province (`MSG.cantDigHere`), and the province has no field works (`MSG.alreadyDugIn`). Sets `work = { kind: 'dig', done: tick + DIG_STEPS }`.
- `pave`: same first three checks except the province rule; `to` must be a track neighbour (`MSG.noTrack`); not already paved (`MSG.alreadyPaved`). Sets `work = { kind: 'pave', to, done: tick + PAVE_STEPS }`.
- Work ends without result when the army moves (`move`, `sail`, `turnBack` or a march begins in `moveArmies`), merges away, or has no engineer left when it is due. A new `dig`/`pave` replaces the old work.
- When due (`done <= tick`) and the army still stands where it started: `dig` sets `fieldworks: true` if the province is still its own or an ally's; `pave` adds the pair `[min, max]` to `state.paved` (kept sorted, no duplicates).
- Field works: the owner takes `FIELDWORKS_DEFENSE` % less damage; with a fortress only the fortress counts (the larger). They vanish only when the province changes owner (`resolveConquest`), not in an uprising.
- Paved track (my calls): stays a separate route kind `'track'`; road speed for every unit (`armySpeed`), railway still does not help; `armySeen` does not hide an army on it; arriving by it gives no `surprise` (the surprise comes from being unseen).

- [ ] **Step 1: Write the failing tests** in `tests/sim/works.test.ts` (use `tiny()`; give army 0 an engineer):
  - `digging in takes a day` — `dig` ok; after 143 steps no field works, after 144 `fieldworks === true`, `work` gone.
  - `dig refusals` — no engineer → `MSG.noEngineers`; in an enemy province → `MSG.cantDigHere`; twice → `MSG.alreadyDugIn`; marching → `MSG.armyMustStand`.
  - `moving off stops the digging` — `dig`, then `move` after 50 steps: at 144 no field works.
  - `field works cut damage by a quarter, a fortress counts instead` — defender damage taken with field works 75 %, with fortress 60 %, with both 60 % (compare equal battles from the same rng).
  - `field works go with the province` — after conquest `fieldworks` is absent.
  - `paving a track takes three days` — `pave` ok at a track end; at `tick + 432` `state.paved` contains `[0, 1]`.
  - `pave refusals` — no track → `MSG.noTrack`; already paved → `MSG.alreadyPaved`.
  - `a paved track has road pace, no railway, no hiding, no surprise` — steps to arrive equal the road's; with a railway in the start province still the road's (not twice as fast); an enemy sees it from the first step; no `surprise` on arrival.
  In `tests/game/hoursLeftSim.test.ts`: `hoursLeft matches the sim: a paved track`.
  In `tests/app/save.test.ts`: `work, field works and paved tracks round-trip`; `a paved pair that is not a track end is refused` (ids out of range, or `a >= b`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `works.ts`, the orders and messages (`noEngineers`, `cantDigHere`, `alreadyDugIn`, `alreadyPaved`), `finishArmyWork` in `step`, the paved rules in `stepSpeed`/`armySeen`/`moveArmies`, field works in `fightRound` and `resolveConquest`, the view fields, and `hoursLeft`. `save.ts` checks `work` (kind, `done` natural, `to` a province), `paved` (pairs of province ids, lower first).
- [ ] **Step 4: Run** — Expected: PASS. Full suite and tsc.
- [ ] **Step 5: Commit**: "Sim: engineers dig in and pave tracks".

---

### Task 8: Sailing, fights at sea and who sees a fleet

**Files:**
- Create: `src/sim/sea.ts`
- Modify: `src/sim/tracks.ts` (Route), `src/sim/types.ts`, `src/sim/orders.ts`, `src/sim/movement.ts`, `src/sim/combat.ts`, `src/sim/view.ts`, `src/sim/messages.ts`, `src/app/save.ts`, `src/game/map/marks.ts`, `src/game/map/routeOrders.ts`
- Test: `tests/sim/sailing.test.ts`, `tests/game/hoursLeftSim.test.ts`, `tests/app/save.test.ts`

**Interfaces:**
- Consumes: Task 4 `Province.sails`, `Edge.sea`, `shipCount`, `landUnits`, constants; Task 5 `stepM`.
- Produces (all in `src/sim/sea.ts` unless noted):
  - `sailKm(a: [number, number], b: [number, number]): number` — `Math.max(1, Math.round(Math.hypot(…)))`; also used by the client.
  - `canCarry(army: Pick<Army,'hp'>): boolean` — at least one ship and `shipCount * SHIP_CAPACITY >= landUnits`.
  - `atSea(state: GameState, army: Army): boolean` — marching and the step is `'sail'` or its edge has `sea`.
  - `armyPosition(state: GameState, army: Army): [number, number]` — standing: the province centre; marching: along the straight line between centres at `progressM / stepM`.
  - `seaBattles(state: GameState, taken: Set<Army>): Army[][]` — used by `findBattles`.
  - `Route` gains `'sail'`; order `sail`; `stepM` for `'sail'` is `sailKm(centres) * 1000`; `stepSpeed` for `'sail'` is `SPEED_M_PER_STEP.ship`.
  - `ArmyView.atSea: boolean` (every army seen). `hoursLeft` handles a `'sail'` step (length from `sailKm`, pace `SPEED_M_PER_STEP.ship`). `routeLegs` legs gain `sail: boolean`.

Rules:
- `sail` order: army standing, not in battle; `canCarry` (`MSG.noShips` with no ship, `MSG.notEnoughShips` otherwise); `state.provinces[at].terrain === 'coast'` (`MSG.notInPort`); `to` in `provinces[at].sails` (`MSG.cantSailThere`); `canEnter(to)` (`MSG.noAccess`). Sets `path = [to]`, `routes = ['sail']`, `progressM = 0`, deletes `returning`, `surprise`, `work`.
- A `route` order on a `'sail'` step, or asking for `'sail'`, is `MSG.invalidOrder`. `move` from a sailing army keeps the sail step, as for any step under way. `turnBack` on a sail step works as on a road (length from `stepM`).
- The existing "land ahead has closed" rule in `moveArmies` then leaves a sailing army standing in the port it left.
- Fights at sea: armies at sea are not put in road groups. Every army at sea is linked to every army at sea of a nation it is at war with whose `armyPosition` is within `SEA_FIGHT_KM`; each connected group (armies sorted by id, groups by lowest id) is one battle with `inProvince: false` and a new flag `atSea: true`. In such a battle each army's strength uses `ATTACK_PER_UNIT`, then `× SHIP_SEA_PERCENT / 100` if it has a ship, else `× NO_SHIP_SEA_PERCENT / 100`; no terrain, morale, fortress, river or mountain effects. The battle event's province is the lowest-id army's `at`, as for road battles.
- Sight of a sailing army (`'sail'` step) for a non-seer: seen if the port it left or the port it heads for is visible, or a visible `coast` province's centre is within `SAIL_SIGHT_KM` of its `armyPosition`. Armies on an ordinary sea crossing keep today's rule.
- Arriving by sail gives no `surprise` and no `riverRounds`.

- [ ] **Step 1: Write the failing tests** in `tests/sim/sailing.test.ts`. Build a small sea map helper in the test file: `seaMap()` — five `coast` provinces 0–4, centres along x at 0, 300, 600, 900, 2000 km; land edges 0–1 only; `sails`: 0↔2, 0↔3, 2↔3 (4 is too far, and 1 is a different sea); nation 0 owns 0–1, nation 1 owns 2–4, at war.
  - `sails to a coast on the same sea` — 10 infantry + 1 ship at 0, `sail` to 3: ok; arrives after `ceil(900000 / 1333)` steps.
  - `sailing refusals` — no ship → `MSG.noShips`; 11 infantry + 1 ship → `MSG.notEnoughShips`; to 1 → `MSG.cantSailThere`; to 4 → `MSG.cantSailThere`; from an inland province → `MSG.notInPort`; marching → `MSG.armyMustStand`; a `route` order with `'sail'` → `MSG.invalidOrder`.
  - `a voyage to a land that closes ends in the home port` — sail to 2, make peace halfway: the army stands at 0, `path` empty.
  - `fleets at war fight within 150 km` — two enemy fleets sailing towards each other meet once their positions are within 150 km (not before); a fleet 200 km from the other does not fight.
  - `ships win at sea` — 10 infantry + 1 ship vs 20 infantry on a sea crossing (edge with `sea`, no ships): strength 30 vs 10 (use the strength helper from Task 6).
  - `who sees a sailing army` — an enemy sees it when it sees port 0 or 2, or a coast province within 300 km of its position; not otherwise; its owner's ally always.
  - `turning back at sea` — progress 300000 of 600000, `turnBack`: back in port 0 after `ceil(300000 / 1333)` steps.
  In `tests/game/hoursLeftSim.test.ts`: `hoursLeft matches the sim: a voyage` (build the voyage with the `sail` order on `seaMap()`-like provinces in that file).
  In `tests/app/save.test.ts`: `a sailing army round-trips` (`routes: ['sail']`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `sea.ts`, the order and messages (`notEnoughShips`, `notInPort`, `cantSailThere`, `noShips`), `stepM`/`stepSpeed` for sail, sea battles in `findBattles` and their strength in `fightRound`, the sight rule in `armySeen`, `ArmyView.atSea`, `save.ts` (routes may be `'sail'`), and the client: `hoursLeft` and `routeLegs` for sail steps (length from `sailKm` of the two centres, since there is no edge).
- [ ] **Step 4: Run** — Expected: PASS. Full suite and tsc.
- [ ] **Step 5: Commit**: "Sim: transport ships sail between coasts and win fights at sea".

---

### Task 9: Bombarding coastal capitals

**Files:**
- Modify: `src/sim/sea.ts`, `src/sim/types.ts`, `src/sim/orders.ts`, `src/sim/step.ts`, `src/sim/view.ts`, `src/sim/messages.ts`, `src/app/save.ts`
- Test: `tests/sim/bombard.test.ts`

**Interfaces:**
- Consumes: Task 8 `armyPosition`, `atSea`, `sailKm`; Task 4 constants.
- Produces: order `bombard` (`target: null` cancels); `Army.bombard?: ProvinceId`; `seaReach(state: GameState, army: Army): Set<ProvinceId>` (standing in a coastal province: it and its `sails`; at sea: the same for both ends of the step; else empty); `bombardReason(state, army, target): string | null` (null = allowed); `resolveBombard(state: GameState): void`, called from `step` right after `resolveCombat`; `ArmyView.bombard?: ProvinceId` (own and allied only).

Rules:
- Allowed when: the army has a ship (`MSG.noShips`); the target is `coast`, owned by a nation the army's owner is at war with, in `seaReach`, and its centre within `BOMBARD_KM` of `armyPosition` (all `MSG.cantBombard`). The army may stand or sail. Setting it does not stop a march.
- Once per game hour (`tick % STEPS_PER_HOUR === 0`), for each army with `bombard` in id order: if `bombardReason` is no longer null, delete `bombard` and do nothing. Otherwise:
  - damage = `shipCount × ATTACK_PER_UNIT.artillery × roll / 100` (roll `randInt(DAMAGE_ROLL_MIN, DAMAGE_ROLL_MAX)`), halved (floor) when the province has a fortress; dealt to the standing armies in the target province whose owner is at war with the bomber, in army id order, unit types in `UNIT_TYPES` order (as `fightRound` deals it); destroyed armies are removed with an `armyDestroyed` event;
  - province morale `-BOMBARD_MORALE`, not below 0;
  - `randInt(1, 100) <= BOMBARD_BUILDING_CHANCE`: if a construction is under way, its `done` moves later by half its building's `BUILDING_STEPS` (my call: the hit falls on the work in progress); else if the province has buildings, one picked by `randInt(0, n - 1)` leaves `buildings` and becomes `construction = { building, done: tick + Math.floor(BUILDING_STEPS[b] / 2) }`.
  - It never changes the owner.
- No new event type (the map shows the bombarding army; morale and buildings show in the panel).

- [ ] **Step 1: Write the failing tests** in `tests/sim/bombard.test.ts` (own copy of a `seaMap()`-style helper: a fleet of 10 infantry + 2 ships standing in own coast province 0; enemy coast province A 250 km away and enemy coast province B 400 km away, both in 0's `sails`; one inland enemy province; one coast province of a nation at peace):
  - `bombard refusals` — no ship → `MSG.noShips`; inland target, a target at peace, the 400 km target, a target not in reach → `MSG.cantBombard`.
  - `an hour of bombarding` — at the next hour tick: an enemy army there loses between `floor(2×5×80/100)` and `floor(2×5×120/100)` hit points; morale −2; with a fortress the loss is halved.
  - `a building can be hit` — with a seeded rng found by the test to roll ≤ 10: a finished building goes back to construction at half its time; with a construction under way, its `done` moves by half.
  - `bombard ends when it no longer holds` — after peace, after sailing out of range, after the ships are gone, after the province passes to an ally: `bombard` is deleted and nothing changes on later hours; a target with no armies and no buildings loses only morale.
  - `ships never take the coast` — 48 hours of bombarding: owner unchanged.
  - `bombard null cancels`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** in `sea.ts`, the order and `MSG.cantBombard`, `step.ts`, the view field and `save.ts` (`bombard` a province id).
- [ ] **Step 4: Run** — Expected: PASS. Full suite and tsc; `tests/sim/determinism.test.ts` must still pass.
- [ ] **Step 5: Commit**: "Sim: transport ships bombard coastal capitals".

---

### Task 10: The AI uses the new troops

**Files:**
- Modify: `src/ai/simpleAi.ts`
- Test: `tests/ai/specialAi.test.ts`

**Interfaces:**
- Consumes: the view fields of Tasks 5–9, `UNIT_COST`, `UNIT_NEEDS`, `SHIP_CAPACITY`, `UNITS_PER_ENGINEER`, `Province.sails` (in the view), `Edge.river`.
- Produces: nothing new for others; `decideOrders` stays pure and without randomness.

Heuristics (the spec's minimum, my calls on the details):
- **Engineers:** when an own province has a river edge to a province of a nation at war, and own engineers are fewer than `ceil(own units / UNITS_PER_ENGINEER)`, the first barracks province not recruiting recruits an engineer before anything else. Field armies merge as today, so engineers travel with them.
- **Mountain troops:** a nation with at least 3 provinces that are `mountain` or `forest` puts `'mountain'` before `'infantry'` in its recruit preference.
- **Ships:** when the capital is coastal, the nation is at war, and no enemy province is reachable by land (`hops` −1 for all of them) but an enemy province is in the capital's `sails`: build a harbour in the capital (before the fortress), then recruit ships there until `ships × SHIP_CAPACITY` covers the largest field army at the capital (at most 3 ships). A ready field army in a coastal province with `canCarry` and no land target sails to the enemy coastal province in its `sails` with the fewest visible enemy units (ties: lowest id), if that passes `AI_ODDS_PERCENT`.

- [ ] **Step 1: Write the failing tests** in `tests/ai/specialAi.test.ts` (small hand-built views or `tiny()`-style states through `viewFor`):
  - `recruits engineers when a river faces the enemy` — river edge to an enemy province, barracks, money: the orders include `recruit` engineer.
  - `no engineers without a river`.
  - `mountain nations prefer mountain troops` — 3 mountain provinces: recruits `'mountain'` where it used to recruit infantry.
  - `an island nation builds a harbour and ships, then sails` — coastal capital, enemy only across the sea in `sails`: first a `build` harbour; with a harbour, `recruit` ship; with ships enough, a `sail` order to the weakest enemy coast.
  - `the same view gives the same orders` (determinism).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** in `simpleAi.ts`; keep `economyOrders` and `decideOrders` readable (small helper functions).
- [ ] **Step 4: Run** the new tests, then `npx vitest run tests/ai` alone (the 100-nations timing must still pass alone), then the full suite and tsc.
- [ ] **Step 5: Commit**: "AI: engineers at rivers, mountain troops in the mountains, ships for overseas wars".

---

### Task 11: Rivers, new figures and works on the map

**Files:**
- Modify: `src/game/map/staticLayer.ts`, `src/game/map/roads.ts`, `src/game/WorldMap.tsx`, `src/game/map/marks.ts`, `src/game/mapModel.ts`, `src/game/map/ArmyPieces.tsx`, `src/game/map/ProvinceMarks.tsx`, `src/game/map/towns.ts`, `src/game/map/TownLayer.tsx`, `src/game/App.tsx`, `src/game/MatchApp.tsx`, `src/game/mobile/MobileShell.tsx`
- Test: `tests/game/staticLayer.test.ts`, `tests/game/mapRoads.test.ts`, `tests/game/mapMarks.test.ts`, `tests/game/mapLayers.test.ts`

**Interfaces:**
- Consumes: `World.rivers` (Task 2); `ArmyView.atSea`, `pontoon`, `stepM`, `work` (Tasks 5, 7, 8); `NationView.paved`; `ProvinceView.fieldworks`; sprites from Task 1.
- Produces:
  - `riverPath(rivers: [number, number][][]): string` in `roads.ts`; `buildLines(world, hidden?, paved?)` puts a paved track into `roads` drawn along `trackCurve` (road style and ties) instead of into `tracks`.
  - `DrawOp` gains `{ group: 'base'; kind: 'river'; path: string }`, added by `staticLayerSpec` after the fills and before the province lines; `RIVER_STYLE = { color: '#5b8fb0', width: 1.3, alpha: 0.9 }` (px, constant at any zoom, like the coast).
  - `ArmyMarker` gains `boat: boolean` (at sea: the `'ship'` figure, also for far armies), `pontoon?: [number, number]` (the crossing point to draw a pontoon at), `digging?: number` (0–1, own works). `leadType` covers the new types by `UNIT_TYPES` order.
  - `ProvinceMark` gains `fieldworks: boolean`; `markSlots` leaves `'harbour'` out of the building row (the harbour stands at the quay) and puts the `fieldworks` sprite in the next free slot.
  - `describeMarks(world, nationCaps, coastal, …, harbours?: ReadonlySet<number>)` — `Mark.quay` becomes `'quay' | 'harbour' | null` (a capital whose province has a visible harbour shows the harbour sprite in the quay's place).

- [ ] **Step 1: Write the failing tests.**
  - `tests/game/staticLayer.test.ts`: `rivers are drawn from world zoom` — `staticLayerSpec(WORLD, owners, colors)` has one `river` op with a non-empty path, placed before `provinceLines`; `opsForZoom(spec, 60)` keeps it.
  - `tests/game/mapRoads.test.ts`: `riverPath` of `[[[0,0],[10,0],[10,10]]]` is `'M0 0L10 0L10 10'`; `a paved track is drawn as a road along the track's curve` — with `paved = [[a, b]]` the track curve of that pair is in `roads` and not in `tracks`.
  - `tests/game/mapMarks.test.ts`: `an army at sea is a boat` (also far, also enemy); `a pontoon while engineers cross` — the marker's `pontoon` is the midpoint of the step; `markSlots` with `['barracks', 'harbour']` has one building slot; `fieldworks` takes a slot; `leadType` of `{ …, mountain: 5 }` is `'mountain'`.
  - `tests/game/mapLayers.test.ts` (or the towns test file): `a capital with a harbour shows the harbour instead of the quay`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** the pure parts (`roads.ts`, `staticLayer.ts` spec and painter, `marks.ts`, `towns.ts`), then the layers: `WorldMap` passes `WORLD.rivers` into the static spec (drawn once, repainted only when the spec changes) and `view.paved` into `buildLines` (memo key includes the paved list); `ArmyPieces` draws the `'ship'` sprite for `boat`, a code-drawn pontoon (three short plank strokes across a 10 px line in `#6b5a45` at the crossing point) and a thin progress bar for `digging`; `ProvinceMarks` draws `fieldworks`; `TownLayer` takes the set of provinces with a visible harbour from the hosts (`App.tsx`, `MatchApp.tsx`, `MobileShell.tsx` compute it from `view.provinces`).
- [ ] **Step 4: Run** — Expected: PASS. Full suite and tsc.
- [ ] **Step 5: Browser check** (`npm run dev`): at 1280×800 and 375×667, rivers show at world zoom and do not hide borders; a fleet at sea is a boat; a harbour stands at a coastal capital. Phone bar: at 375×667 with Chrome DevTools 4× CPU throttle, pan and pinch for 5 s and count frames (performance panel or a `requestAnimationFrame` counter in the console): **≥ 30 fps**. Save screenshots `rivers-desktop.png` and `rivers-phone.png` in the scratchpad (not the repo) and report the fps.
- [ ] **Step 6: Commit**: "Map: rivers, new figures, boats at sea, pontoons, field works, paved roads and harbours".

---

### Task 12: Panel tiles and the new army orders, desktop and phone

**Files:**
- Create: `src/game/map/armyActions.ts`
- Modify: `src/game/ui/ProvinceSection.tsx`, `src/game/ui/ArmyCard.tsx`, `src/game/mobile/rules.ts`, `src/game/mobile/MobileShell.tsx`, `src/game/App.tsx`, `src/game/MatchApp.tsx`, `src/game/screenText.ts`
- Test: `tests/game/armyActions.test.ts`, `tests/game/panelArt.test.ts`, `tests/game/mobileRules.test.ts`

**Interfaces:**
- Consumes: orders `sail`, `bombard`, `dig`, `pave`; view fields `sails`, `atSea`, `work`, `bombard`, `paved`; `sailKm`, `BOMBARD_KM`, `SHIP_CAPACITY`, `UNITS_PER_ENGINEER` constants.
- Produces, in `armyActions.ts` (pure, the client's mirror of the sim checks, like `mobile/rules.ts canEnter`):
  - `type ArmyAction = 'sail' | 'bombard' | 'stopBombard' | 'dig' | 'pave'`
  - `armyActions(view: NationView, army: ArmyView): ArmyAction[]` — only for own armies not in battle: `sail` when standing in a coastal province with ships enough and a non-empty `sails`; `bombard` when it has a ship and `bombardTargets` is non-empty; `stopBombard` when `army.bombard` is set; `dig` when standing with an engineer in an own or allied province without field works; `pave` when standing with an engineer and `paveTargets` is non-empty.
  - `sailTargets(view, army): ProvinceId[]`, `bombardTargets(view, army): ProvinceId[]`, `paveTargets(view, army): ProvinceId[]` (track neighbours not paved).
  - `ACTION_LABEL: Record<ArmyAction, string>` = `{ sail: 'Sail to…', bombard: 'Bombard', stopBombard: 'Stop bombarding', dig: 'Dig in', pave: 'Build road' }`.
  - `pickOrder(view, army, action: 'sail' | 'bombard' | 'pave', province: ProvinceId): Order | null` — the order when the province is a valid target, else null.

UI rules:
- Build grid: the harbour tile only on `coast` provinces. Recruit grid: the three new tiles from `UNIT_TYPES`; a locked tile shows `unlockText` ("Build barracks", "Build a harbour").
- Army card (desktop and phone `ArmyCardBody`): one button per `armyActions` entry with `ACTION_LABEL`, shown only when it applies. `dig` and `stopBombard` send their order at once. `sail`, `bombard` and `pave` start a pick: the map's next province click (desktop) or tap (phone) sends `pickOrder` if valid; any other click/tap or the card's close ends the pick with no order. While picking, the card shows a hint: sail `'Click the coast to sail to.'` / phone `'Tap the coast to sail to'`; bombard `'Click the enemy coast to bombard.'` / `'Tap the enemy coast to bombard'`; pave `'Click the other end of the track.'` / `'Tap the other end of the track'`. With `pave` and exactly one target, the order goes at once.
- Status line: digging `'Digging in, done in N h.'`; paving `'Building a road to X, done in N h.'`; bombarding `'Bombarding X.'` (N in whole hours, at least 1).
- Phone: `TargetMode` `choosing`/`confirm` gain `action?: 'sail' | 'bombard' | 'pave'`; `targetStep` with an action accepts only that action's targets and its `'march'` event returns `pickOrder` instead of a move.

- [ ] **Step 1: Write the failing tests.**
  - `tests/game/armyActions.test.ts` (views from `viewFor` on small states as in Tasks 7–9): each action appears exactly when the sim would accept it and not otherwise (one case per refusal reason in Tasks 7–9); `pickOrder` returns the sim's order for a valid province and null for another; for every `sailTargets` entry, `applyOrder` with the returned order is ok (mirror check); labels equal the exact copy above.
  - `tests/game/panelArt.test.ts`: `ProvinceSection` of a `plain` own province has no harbour tile; of a `coast` one has it; the ship tile without a harbour says `Build a harbour`; the engineer tile without barracks says `Build barracks`.
  - `tests/game/mobileRules.test.ts`: `targetStep` with `action: 'sail'`: tapping a non-target gives the refused hint; tapping a target then `march` returns the `sail` order.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `armyActions.ts`, the tiles in `ProvinceSection`, the buttons and hints in `ArmyCardBody` (props: `actions: ArmyAction[]`, `onAction(a: ArmyAction): void`, `picking?: ArmyAction | null`), the pick state and province-click handling in `App.tsx`, `MatchApp.tsx` and `MobileShell.tsx`, and `TargetMode` in `rules.ts`. Put the new copy beside the existing strings (`screenText.ts` or the component constants), British spelling.
- [ ] **Step 4: Run** — Expected: PASS. Full suite and tsc.
- [ ] **Step 5: Browser check** at 1280×800 and 375×667: a coastal province shows the harbour tile; an army with ships in port shows "Sail to…", the pick sends the fleet; "Dig in" and "Build road" show for an engineer army and start the work; buttons stay at least 44 px tall on the phone.
- [ ] **Step 6: Commit**: "Panels: new troop and harbour tiles; Sail to…, Bombard, Dig in and Build road on the army card".
