# Map Table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tracks that armies can choose (slow, hidden, surprise), army figures, goods and buildings on the map, an illustrated side panel and a 1910 war-table look, without slowing phones.

**Architecture:** Rules first in the pure sim (`src/sim/tracks.ts`, movement, orders, combat, view), then a shared art kit of code-drawn SVG components (`src/game/art/`) used by both the map and the panels, then map layers split out of `WorldMap.tsx` into `src/game/map/`, with static layers drawn once to a canvas.

**Tech Stack:** TypeScript strict, React 18, SVG + canvas, d3-zoom, Tailwind, Vitest (node env; render components with `react-dom/server` `renderToStaticMarkup` where a test needs markup).

**Spec:** `docs/superpowers/specs/2026-12-20-frontlinje-map-table-design.md`

**Base:** start only after branch `english` is merged to master. Then `git rebase master` on branch `karta` (it holds only the spec and this plan) and run the suite once to record the baseline.

## Global Constraints

- All player-facing text English, plain 1910 tone; British spelling ("armoured"). Exact copy: `'Main road'`, `'Track'`, `'Prefer tracks'`, `'Goods'`, missing cost as `needs ${n} more ${good}`, unlock text `'Build barracks'` / `'Build a factory'`.
- About 50 % of land links carry a track; sea links never. Same tracks in every match on the world map.
- Track speed = half road speed for every unit type; a railway never speeds a track.
- An army on a track is seen only by owner and allies until it has covered 3/4 of the track; after that also by whoever sees its destination province. Standing armies are seen as today.
- An army that arrives by track and fights in that province gets +25 % strength in its first battle round only.
- Two moving armies only meet on the way if they use the same route between the same two provinces.
- Enemy and neutral armies: no composition in the view sent to them; allies get it.
- Track kind is derived from the match's terrain: `'mountain'` if either end is mountain, else `'forest'`.
- Old saves and running matches load: a missing route means road.
- Art: rendered sprites in `public/art/{128,256}/` (see spec "Art direction (revised after style samples)"), loaded through `src/game/art/sprites.ts` only; lines, fills and badges stay code. No other image files.
- Phone 375×667: pan/zoom ≥ 30 fps with Chrome 4× CPU throttle; key numbers visible without scrolling in the sheet.
- Friend and foe: enemy (war) red, allies blue, own gold, neutral (peace, passage) unchanged; map modes `'nations' | 'relations' | 'goods'` labelled `'Nations'`, `'Friends & foes'`, `'Goods'`.
- Never copy another game's assets, uniforms, flags or UI; our own sprites only. No bases under pieces.

## Review Focus

1. An army ordered onto a track whose destination changes owner mid-march — expect it stops as on roads, and its hidden state ends (it is standing).
2. A save from before this change with armies on the move — expect it loads and those armies keep using roads.
3. An ally viewing a friendly army on a track — expect they see it the whole way, with composition.
4. Zoomed fully out on a phone — expect no towns, symbols or goods icons drawn and no frame drops.
5. A province with all four buildings and a construction under way — expect drawings do not overlap the army piece or the name.

Each line has its test in the owning task (Tasks 2, 2, 3, 7, 6).

---

### Task 1: Tracks in the data

**Files:**
- Create: `src/sim/tracks.ts`, `scripts/add-tracks.mjs`
- Modify: `src/sim/types.ts` (Edge), `src/world/world.ts` (WorldLink), `src/world/worldData.json` (links only), `src/sim/worldSetup.ts`, `src/sim/mapgen.ts`, `tests/world/worldData.test.ts` (geometry hash ignores `track`)
- Test: `tests/sim/tracks.test.ts`

**Interfaces:**
- Produces: `Edge.track?: true`; `WorldLink.track?: true`; `type Route = 'road' | 'track'`; `type TrackKind = 'forest' | 'mountain'`; `hasTrack(state: GameState, a: ProvinceId, b: ProvinceId): boolean`; `trackKind(state: GameState, a: ProvinceId, b: ProvinceId): TrackKind | null`.

- [ ] **Step 1: Write failing tests** `tests/sim/tracks.test.ts`:
  - `worldTracksAreAboutHalf`: share of land links in WORLD with `track` is between 0.45 and 0.55; no sea link has one; every track is symmetric (a→b and b→a).
  - `sameTracksEveryMatch`: `createWorldGame(WORLD,{seed:1})` and `{seed:99}` give identical `hasTrack` for every edge.
  - `trackKindFollowsTerrain`: with terrain set to mountain at one end → `'mountain'`; forest/plain → `'forest'`; no track → `null`.
  - `mapgenHasTracks`: `generateMap(rng(7), 60)` gives a track share in 0.35–0.65, symmetric, deterministic for the same seed.
- [ ] **Step 2: Run** `npx vitest run tests/sim/tracks.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Write `scripts/add-tracks.mjs`: picks tracks once over WORLD land links with a fixed seed (mulberry32 or the sim's rng with seed 1910), picks uniformly so the share is 50 %; writes `track: true` on both directions; plain `JSON.stringify` as before; geometry and names untouched. Run it once. Copy `track` into `Edge` in `worldSetup.ts`; in `mapgen.ts` mark ~50 % of land edges from the map's own rng stream (after existing draws, so existing maps keep their shape). Implement `hasTrack`/`trackKind` in `src/sim/tracks.ts`.
- [ ] **Step 4:** Update the geometry-hash test to strip `track` as well as `name`; run the full suite — Expected: PASS.
- [ ] **Step 5: Commit** "Tracks in the world data".

### Task 2: Marching by track and surprise

**Files:**
- Modify: `src/sim/types.ts` (Army, Order), `src/sim/orders.ts`, `src/sim/movement.ts`, `src/sim/combat.ts`, `src/sim/messages.ts`
- Test: `tests/sim/trackMarch.test.ts`

**Interfaces:**
- Consumes: `hasTrack`, `Route` (Task 1).
- Produces: `Army.routes?: Route[]` (same length as `path`; missing = all road); `Army.surprise?: true` (set on arrival by track, cleared after its first battle round or when it moves on); order `{ type: 'move'; nation; army; to; tracks?: boolean }` (`tracks: true` = prefer tracks); new order `{ type: 'route'; nation; army; step: number; route: Route }`; new order `{ type: 'turnBack'; nation; army }`; `stepM(state, army, from, to, route): number` (metres a step needs) and `stepSpeed(state, army, route): number` exported from `movement.ts`; `MSG.noTrack` = "There is no track there."; `MSG.notMarching` = "The army is not marching."; turn back while in battle uses the existing in-battle refusal.

- [ ] **Step 1: Write failing tests** `tests/sim/trackMarch.test.ts`:
  - `trackIsHalfSpeed`: same army, same link; road arrives in N ticks, track in 2N (±1).
  - `railwayDoesNotHelpTrack`: own railway at start; road speeds up, track does not.
  - `preferTracksPicksTrackWhereThereIsOne`: `move` with `tracks: true` → `routes[i] === 'track'` exactly where `hasTrack`.
  - `routeOrderSwitchesOneStep`; `routeOrderRefusesWithoutTrack` → reason "There is no track there.".
  - `oldSaveWithoutRoutesMarchesByRoad`: army with `path` and no `routes` moves at road speed.
  - `armiesMeetOnlyOnSameRoute`: two enemies crossing the same link opposite ways, one by road one by track → no road battle; both by track → battle.
  - `surpriseGivesFirstRoundOnly`: arrival by track into an enemy-held province with a defender → first round attacker strength ×1.25 (compare to same setup by road with fixed rng), second round equal.
  - `turnBackReturnsHome`: army 40 % along a road turns back → after the ticks it needs for that 40 % it stands in the province it left, `path` empty; its later planned steps are gone.
  - `turnBackOnTrackKeepsTrackSpeedAndCover`: same on a track — return takes track time, and it is hidden from the neighbour until within the last quarter by distance.
  - `turnBackRefusals`: standing army → "The army is not marching."; in battle → in-battle refusal.
  - `ownerChangeMidTrackStops`: destination becomes closed mid-track → army stops at `at`, `routes` empty, no `surprise`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** Implement. `routes` follows every change to `path` (shift together, halt keeps the first). Speed on track: `Math.floor(armySpeed(army) / 2)`, no railway. Road-battle key includes the route. Turn back: swap the step's ends (`at` ↔ `path[0]`), `progressM = stepLength − progressM`, keep the step's route, drop the rest of `path`, never set `surprise`. Surprise: in `fightRound`, an army with `surprise` that arrived this battle contributes `×125/100`; clear `surprise` after the round.
- [ ] **Step 4: Run full suite** — Expected: PASS.
- [ ] **Step 5: Commit** "Marching by track".

### Task 3: Who sees what

**Files:**
- Modify: `src/sim/view.ts`, `src/match/compact.ts` (if types need it), `src/game/ui/ArmyCard.tsx` (enemy card shows total only)
- Test: `tests/sim/trackSight.test.ts`

**Interfaces:**
- Consumes: Task 2 fields.
- Produces: `ArmyView.composition?: Record<UnitType, number>` (absent for non-own, non-ally); `ArmyView.routes?: Route[]` (own and allies only); `ArmyView.onTrack: boolean`.

- [ ] **Step 1: Write failing tests**:
  - `trackArmyHiddenFromNeighbour`: a neighbour that sees `at` does not see the army while progress < 3/4 of the track.
  - `trackArmyShowsInLastQuarter`: at ≥ 3/4 it appears to whoever sees the destination.
  - `allySeesTrackArmyAllTheWay` with composition.
  - `enemyGetsNoComposition`: enemy and neutral views have no `composition` key at all (also after `compactView`/JSON).
  - `standingArmySeenAsToday`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** Implement in `viewFor`; ArmyCard renders total units only when `composition` is absent.
- [ ] **Step 4: Run full suite + tsc** — Expected: PASS.
- [ ] **Step 5: Commit** "Track armies hidden; enemy composition private".

### Task 4: The art kit

**Files:**
- Create: `src/game/art/units.tsx`, `src/game/art/buildings.tsx`, `src/game/art/goods.tsx`, `src/game/art/scenes.tsx`, `src/game/art/palette.ts`
- Test: `tests/game/art.test.ts`

**Interfaces:**
- Produces (all return an `<svg>` or `<g>` with a `viewBox`, sized by `size` px, coloured by `tint`):
  - `UnitFigure({ type: UnitType; tint: string; size: number; muted?: boolean })`
  - `BuildingDrawing({ building: Building; tint: string; size: number; stage?: 'pencil' | number /* 0..1 progress */ })`
  - `GoodsIcon({ good: Resource | 'money'; size: number })`
  - `TerrainScene({ terrain: Terrain; good: Resource; buildings: Building[]; tint: string; width: number; height: number })` (province landscape strip)
  - `TabVignette({ tab: 'overview' | 'economy' | 'politics' | 'diplomacy'; tint: string; width: number; height: number })`
  - `PaperEngraving({ kind: 'battle' | 'treaty' | 'conquest' | 'war'; width: number })`
  - `INK`, `PAPER`, `PENCIL` colours in `palette.ts`.

- [ ] **Step 1: Write failing tests**: each component renders via `renderToStaticMarkup` to markup containing `viewBox`, no `<image`, no `href="http`, for every enum value; `muted` adds the grey filter; `stage: 'pencil'` renders dashed strokes.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** Draw them: ink outlines (`INK`), watercolour fill from `tint` softened, style of a 1910 field sketch — tin-soldier infantryman, horseman, field gun, armoured car; hut with pennant, brick hall with chimney and smoke curl, star earthwork, rails with ties; wheat sheaf, log, iron bar, coal heap, oil barrel, coin stack. Keep each under ~40 path elements.
- [ ] **Step 4: Run** — Expected: PASS. Screenshot a sheet of all art (a throwaway dev page is fine, not committed) to the scratchpad as `art-sheet.png`.
- [ ] **Step 5: Commit** "Art kit".

### Task 5: Roads, tracks, sea lines, towns and route choice on the map

**Files:**
- Create: `src/game/map/roads.ts` (pure geometry), `src/game/map/RoadLayer.tsx`, `src/game/map/towns.ts`, `src/game/map/TownLayer.tsx`, `src/game/map/lod.ts`
- Modify: `src/game/WorldMap.tsx` (mount layers; click on a track line), `src/game/App.tsx` and `src/game/MatchApp.tsx` (send `route` / `tracks` orders)
- Test: `tests/game/mapRoads.test.ts`

**Interfaces:**
- Consumes: `hasTrack` (Task 1); orders (Task 2); `ArmyView.routes` (Task 3).
- Produces: `roadCurve(a: [number,number], b: [number,number]): string` (SVG path, gentle bend); `trackCurve(a, b): string` (bent to the other side); `townSpots(province: { polygon: number[][][]; center: [number,number]; id: number }): [number,number][]` (2 points, inside the polygon, deterministic by id); `lodFor(kmPerPx: number): { towns: boolean; capitals: boolean; symbols: boolean; goods: boolean; split: boolean }`.

- [ ] **Step 1: Write failing tests**: `townSpotsInsidePolygon` for 50 world provinces (point-in-polygon) and stable across calls; `roadAndTrackCurvesDiffer`; `lodHidesDetailAtWorldZoom`: at the world view's kmPerPx every flag except `capitals` is false (capital symbols always show; their names from middle zoom); towns are true only at the closest level.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** Implement. Roads brown ink lines between visible neighbours; tracks thin dashed; sea links dashed blue; selected army route lit, track steps dashed. Desktop: with an army selected, hovering a neighbour with a track highlights both lines; clicking a line sends the move with that route for the first step (`route` order after `move`). Every province capital is a clear town symbol at every zoom (larger for nation capitals; a quay on coastal ones), name from middle zoom. Town names from `makeNames` seeded by province id, small hand-lettered serif with a paper halo, capitals at middle zoom, towns only close.
- [ ] **Step 4: Run full suite; browser check** 1280×800: roads visible, a track march chosen by click shows dashed. Screenshot `map-roads.png`.
- [ ] **Step 5: Commit** "Roads, tracks and towns on the map".

### Task 12: Sprite set (runs before Task 6; replaces Task 4's kit for the map and panels)

**Files:**
- Create: `src/game/art/sprites.ts`
- Test: `tests/game/sprites.test.ts`
- Assets already committed: `public/art/256/*.png`, `public/art/128/*.png` (27 names: soldier, cavalry, cannon, armored, unknown, barracks, factory, fortress, railway, barracks_build, factory_build, fortress_build, railway_build, capital, town, quay, food, wood, iron, coal, oil, money, forest, mountains, hills, battle, ship).

**Interfaces:**
- Produces: `type SpriteName` (the 27 names); `SPRITE_NAMES: readonly SpriteName[]`; `unitSprite(t: UnitType | 'unknown'): SpriteName` (infantry→soldier, cavalry→cavalry, artillery→cannon, armoured→armored); `buildingSprite(b: Building, building: boolean): SpriteName`; `goodsSprite(g: Resource | 'money'): SpriteName`; `spriteUrl(name: SpriteName, cssPx: number, dpr: number): string` (`/art/128/<name>.png` when cssPx*dpr ≤ 128, else 256; respects Vite `import.meta.env.BASE_URL`); `loadSprites(names, size): Promise<Map<SpriteName, ImageBitmap>>` (browser only, decoded once, cached); `<Sprite name size />` React img with width/height set, `draggable={false}`, `alt=""`.

- [ ] **Step 1: Write failing tests**: every `SPRITE_NAMES` entry has both files on disk (fs check of `public/art/128` and `256`); `unitSpriteCoversAllUnitTypes` (every UNIT_TYPES value plus 'unknown'); `buildingSpriteCoversAll` (every Building, built and under construction); `goodsSpriteCoversAll`; `spriteUrlPicksSize` (32 px @1x → 128, 100 px @2x → 256).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4: Run full suite** — Expected: PASS.
- [ ] **Step 5: Commit** "Sprite set".

### Task 6: Army pieces, goods, buildings and friend-or-foe on the map

**Files:**
- Create: `src/game/map/ArmyPieces.tsx`, `src/game/map/ProvinceMarks.tsx`, `src/game/map/marks.ts`, `src/game/map/RelationLayer.tsx`, `src/game/map/relations.ts`
- Modify: `src/game/WorldMap.tsx` (replace ArmyLayer pills; Goods mode toggle), `src/game/mapModel.ts` (ArmyMarker gets `lead: UnitType`, `split?: Record<UnitType, number>`, `marching?: [number,number]`)
- Test: `tests/game/mapMarks.test.ts`

**Interfaces:**
- Consumes: art kit (Task 4), `lodFor` (Task 5), `ArmyView.composition` (Task 3).
- Produces: `leadType(composition: Record<UnitType, number> | undefined, units: number): UnitType` (largest type; ties in UNIT_TYPES order; `'infantry'` when unknown); `markSlots(center: [number,number], buildings: Building[], hasConstruction: boolean): { goods: [number,number]; buildings: [number,number][]; construction?: [number,number] }` (no slot overlaps the army anchor or the name anchor); `type MapMode = 'nations' | 'relations' | 'goods'`; `type Side = 'self' | 'ally' | 'enemy' | 'neutral'`; `sideOf(viewer: NationId, owner: NationId, relation: Relation | null): Side` (alliance → ally, war → enemy, peace/passage/null → neutral, viewer → self); `SIDE_COLOR: Record<Side, string>` (red, blue, gold, wood/parchment); `hoursLeft(view: NationView, army: ArmyView): number | null` (sum over remaining steps with `stepM`/`stepSpeed` from Task 2, minus progress, steps per hour from the clock; null when standing) and `etaLabel(h: number): string` ("5 h", "under 1 h").

- [ ] **Step 1: Write failing tests**: `hoursLeftSumsRemainingSteps` (two steps, one on a track, halfway through the first); `hoursLeftNullWhenStanding`; `etaLabelFormats` (0.4 → "under 1 h", 5.2 → "5 h"); `enemyMarchShowsNoGoal` (marker for an enemy army has no goal or eta, only the next province); `sideOfMapsRelations` (each Relation and self); `relationsModeUsesFourWashes` (fill per province in `'relations'` mode is one of the four SIDE_COLOR values); `sideUpdatesWhenRelationChanges` (same province, relation war → alliance gives enemy → ally); `leadTypePicksLargest`, `leadTypeUnknownIsInfantry`; `markSlotsNeverOverlap` for all four buildings plus construction (Review Focus 5); `goodsModeFadesNations` (pure function returning fill opacity per mode).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** (Art per spec "Art direction (revised)": use `unitSprite`/`buildingSprite`/`goodsSprite` from Task 12 wherever this step says UnitFigure, BuildingDrawing or goods icon; no round base — side shown by the badge colour; construction = the `_build` sprite plus a progress bar.) Implement. Piece = `UnitFigure` of `leadType` with pennant (owner colour, total), fixed screen size, short shadow lower right; split row `8 · 3 · 1 · 0` only when `lodFor().split` and composition known; crossed swords in battle; pencil arrow toward next step. Own and allied marching armies: full route line to the goal (from middle zoom), a flag at the goal with `Goal · 5 h`, and a time tag by the piece; at world zoom only flag and time. Enemy/neutral: arrow to next province only. Goods icon by capital dot; owned factory province shows "+50%". Buildings via `BuildingDrawing`, construction as pencil with progress; at world zoom only fortresses as a thick ring. Map mode switch `'Nations' / 'Friends & foes' / 'Goods'` next to the zoom buttons. RelationLayer (live SVG, memoised on owners + relations): enemy land red pencil hatching + red border, allies blue wash + blue border, own thin gold edge; in `'relations'` mode flat washes instead of nation colours. Each piece stands on a round base in its SIDE_COLOR; the pennant stays the owner's colour.
- [ ] **Step 4: Run full suite; browser check** 1280×800 zoomed out and in; screenshots `map-pieces.png`, `map-goods.png`, `map-friends-foes.png` (a game with one war and one alliance set up).
- [ ] **Step 5: Commit** "Army pieces, goods and buildings on the map".

### Task 7: The table look and phone speed

**Files:**
- Create: `src/game/map/staticLayer.ts` (draw table, sea, land fills, relief, symbols once to a canvas; return an object URL or canvas), `src/game/map/SeaWaves.ts`
- Modify: `src/game/WorldMap.tsx` (use the static image under the live SVG; pen borders strong between nations, thin between provinces; table shadow)
- Test: `tests/game/staticLayer.test.ts`

**Interfaces:**
- Consumes: art kit, `lodFor`.
- Produces: `staticLayerSpec(world, owners, colors): { drawOps: DrawOp[] }` (pure, testable list of what to draw) and `paintStatic(ctx: CanvasRenderingContext2D, spec): void`; redraw only when owners change (conquest), never on pan/zoom.

- [ ] **Step 1: Write failing tests**: `staticSpecDeterministic`; `staticSpecChangesOnlyWithOwners` (pan/zoom inputs are not parameters); `mountainAndTreeSymbolsFollowTerrainOnly`; `noDetailOpsAtWorldZoomPass` (symbols drawn in a separate op group the renderer skips under `lodFor`) — covers Review Focus 4 at the data level.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** (Art per spec "Art direction (revised)": flat light nation colours, white province lines, darker nation lines, light blue-grey sea, no table or paper grain; terrain decoration = forest/mountains/hills sprites from Task 12 drawn into the static canvas; roads restyled to grey lines with cross-ties. The rest of this step is superseded where it conflicts.) Implement: wood table colour around the sheet, soft sheet shadow, watercolour fills with paper grain, painted sea with small wave marks and darker coast band, ink mountain/tree symbols by terrain, one light from upper left.
- [ ] **Step 4:** Full suite; browser check at 375×667 with Chrome DevTools 4× CPU throttle (via the browser tools' performance or a frame counter in the console): pan and pinch for 5 s, record fps ≥ 30. Before/after screenshots `table-desktop.png`, `table-phone.png`.
- [ ] **Step 5: Commit** "The war-table look".

### Task 8: Phone: route buttons, goods bar, Goods mode

**Files:**
- Modify: `src/game/mobile/MobileShell.tsx`, `src/game/mobile/rules.ts`, `src/game/mobile/MobileTopBar.tsx`, `src/game/mobile/TabBar.tsx` (or the Map tab menu)
- Test: `tests/game/mobileRoutes.test.ts`

**Interfaces:**
- Consumes: orders (Task 2), `stepSpeed`/`stepM` (Task 2), GoodsIcon (Task 4), map mode (Task 6).
- Produces: `routeChoices(view, army, target): { route: Route; label: 'Main road' | 'Track'; hours: number }[]` (one entry when no track); `shortAmount(n: number): string` ("950", "8.4k", "12k", "1.2M").

- [ ] **Step 1: Write failing tests**: `routeChoicesOneWithoutTrack`, `routeChoicesTwoWithTrackTrackSlower`; `shortAmountFormats` (0, 950, 8400 → "8.4k", 12000 → "12k", 1_200_000 → "1.2M").
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** Target mode shows "Main road" and "Track" buttons with hours when the target has a track; top bar shows money and the five goods with icons and `shortAmount`, red under one day's upkeep, tap opens the economy tab; Map tab menu gets "Nations", "Friends & foes" and "Goods". The Armies list shows goal and `etaLabel` for each marching army.
- [ ] **Step 4: Full suite; browser** 375×667 and 667×375: buttons fit, top bar fits without wrapping. Screenshot `phone-route.png`.
- [ ] **Step 5: Commit** "Phone: route choice and goods bar".

### Task 9: The illustrated side panel

**Files:**
- Modify: `src/game/ui/CountryPanel.tsx`, `src/game/ui/parts.tsx`, `src/game/ui/ArmyCard.tsx`, `src/game/ui/Newspaper.tsx`, `src/game/costText.ts` (or the existing cost helper)
- Test: `tests/game/panelArt.test.ts`

**Interfaces:**
- Consumes: art kit (Task 4).
- Produces: `missingFor(cost: Partial<Stock>, stock: Stock): { good: Resource | 'money'; amount: number }[]`; `missingText(m): string` → `needs 20 more iron` (first missing; "and more" when several); `unlockText(unit: UnitType): 'Build barracks' | 'Build a factory'`.

- [ ] **Step 1: Write failing tests**: `missingForListsShortfalls`, `missingTextFormat` ("needs 20 more iron"), `unlockTextByUnit`; `overviewMarkupHasPictures` (renderToStaticMarkup of the overview body contains a TerrainScene, four BuildingDrawings and four UnitFigures).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** (Art per spec "Art direction (revised)": tiles and headers use Task 12 sprites instead of the code-drawn kit; tab vignettes may be the capital/barracks/factory sprites; no engravings needed.) Implement per spec: tab vignettes; province landscape strip with chips (place, terrain, food/day, morale); Build as a 2×2 grid of picture tiles (drawing, name, cost as goods icons, time, missing goods in red, check when built, progress when building); Recruit 2×2 tiles (figure, attack/defence/speed bars from balance values, cost, time; locked = muted figure + padlock + unlock text); provinces/armies tiles with small pictures; army card shows figures with counts; paper headlines get a small `PaperEngraving` by event type. Phone sheet uses the same pieces; at 375×667 the province chips and the build grid's first row are visible without scrolling.
- [ ] **Step 4: Full suite; browser** 1280×800 and 375×667 screenshots `panel-desktop.png`, `panel-phone.png`.
- [ ] **Step 5: Commit** "Illustrated side panel".

### Task 10: Points win the game against the computer too

The user: "det är poäng som gäller för att vinna" and "alltid poäng" — single player wins by score like matches, not by holding 60 % of provinces. *(Calls: computer nations can still win by points in single player, as they could by conquest before, so the player can lose; no last day; alliances up to 4 members as in matches; old saves switch to points on load.)*

**Files:**
- Modify: `src/sim/balance.ts` (new `SOLO_RULES`), `src/app/` where a single-player game is created, `src/app/save.ts` (old saves → points), `src/sim/score.ts` (`scoreDay` honours an `aiCanWin` rule), `src/sim/types.ts` (`MatchRules.aiCanWin?: boolean`), `src/game/screenText.ts` (`HOW_TO_WIN`)
- Test: `tests/sim/soloScore.test.ts`

**Interfaces:**
- Produces: `SOLO_RULES: MatchRules = { victory: 'score', lastDay: null, maxAllies: 3, aiCanWin: true }`; matches keep `SCORE_RULES` (players only).

- [ ] **Step 1: Write failing tests**: `newSoloGameUsesPoints` (rules.victory === 'score', lastDay null); `aiCanWinSolo` (a computer nation at 800 points wins in a SOLO_RULES game; in SCORE_RULES it does not); `holding60PercentNoLongerWinsSolo`; `oldConquestSaveLoadsAsPoints`; `howToWinText` = "Win by reaching 800 points alone, or 1500 together with allies." (numbers from SOLO_WIN / ALLIANCE_WIN).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** Implement. In `scoreDay`, with `aiCanWin` the winner is the group member with most points, human or not; the existing 'victory' event and end screens handle a computer winner as conquest did.
- [ ] **Step 4: Full suite + tsc** — Expected: PASS. Browser: start screen shows the new line.
- [ ] **Step 5: Commit** "Points win against the computer too".

### Task 11: Eight provinces per nation (runs right after Task 3)

The user: "Jag vill utöka varje land till 8 provinser också. Det är lite lite med 5" and, on old games, "avsluta gamla spel". *(Order ruling: run after Task 3 and before Task 4, so tracks are redone on the new map and the drawing tasks draw it once.)*

**Files:**
- Modify: `scripts/gen-world.mjs` (`PROVINCES_PER_NATION = 8`), `src/world/worldData.json` (regenerated, then names via `scripts/rename-world-en.mjs`, tracks via `scripts/add-tracks.mjs`), `tests/world/worldData.test.ts` (counts, new geometry hash), `src/sim/types.ts` + `src/app/save.ts` (save version 6 → 7; key `frontlinje.save.v7`; v6 key listed as old), `server/` match loading (matches whose stored province count differs from WORLD are closed), `src/sim/balance.ts` (land score calibrated for 8 provinces per nation — keep SOLO_WIN 800 / ALLIANCE_WIN 1500), any test that hard-codes 875 or 5-per-nation
- Test: `tests/world/eightProvinces.test.ts`

**Interfaces:**
- Produces: `WORLD_MAP_VERSION = 2` exported from `src/world`; saves and stored matches carry it (or are recognised by province count); `OLD_MAP_TEXT = 'This game was played on an older map.'`

- [ ] **Step 1: Write failing tests**: `everyNationHasEightProvinces` (every nation that could be split has exactly 8; list any that cannot, as gen-world already reports); `provincesAreEnglishAndUnique` (no Swedish, no doubled direction words — reuse the existing checks); `tracksAboutHalfOnNewMap` (Task 1's rules hold); `oldSaveIsRefused` (a v6 save loads as null and the start screen shows OLD_MAP_TEXT once, then is cleared); `oldMatchIsClosed` (a stored match with 875 provinces loads as ended with OLD_MAP_TEXT, not playable); `landScoreStillReachable` (a nation holding the same share of the world as before scores the same land points).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3:** Regenerate with the same seed and source (`data/countries-110m.json`), then the rename and track scripts; update the geometry hash. Province names: the existing direction scheme needs more words for 8 parts (e.g. "Northwest", "North Central", …) — extend `scripts/world-names.mjs` so names stay unique and readable. Keep ids dense 0..n-1.
- [ ] **Step 4: Full suite + tsc + build** — Expected: PASS. Browser 1280×800 and 375×667: map loads, pans smoothly, a new game starts; old save shows the notice. Screenshot `eight-provinces.png`.
- [ ] **Step 5: Commit** "Eight provinces per nation; old games closed".
