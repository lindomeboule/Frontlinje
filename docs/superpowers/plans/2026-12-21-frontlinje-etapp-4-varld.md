# Frontlinje etapp 4 – världen in i spelet

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The real game runs on the world map with every country a nation, the statecraft rules live, and the React interface (top bar, map, tabbed panel) replacing the old DOM interface.

**Architecture:** `src/sim` stays pure and deterministic. A new `createWorldGame(world, opts)` builds the state from the precomputed world data (passed in, so sim does not import JSON). Statecraft becomes part of each Nation and is changed only by orders. The React app in `src/game` reads only `viewFor` and gives orders through `GameLoop.submit`.

**Tech Stack:** TypeScript strict, Vite, Vitest, React 18, Tailwind 3, lucide-react, d3-zoom.

**Spec:** docs/superpowers/specs/2026-12-21-frontlinje-etapp-4-design.md

## Global Constraints

- Sim: integers in state, seeded rng only, all changes through `applyOrder`; UI and AI read only `viewFor`.
- Swedish text everywhere the player reads; reasons for refused orders in Swedish.
- Save format v4, key `frontlinje.save.v4`; v1–v3 keys removed on save (old random-map games cannot be continued).
- Sea links take twice as long as land: road km ×2.
- Speeds in the interface: pause, 1× = 7200 (a game day every 12 s), 2× = 14400, 3× = 28800.
- Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. 175 AI nations: a game day at 3× must take well under the 3 s of real time it has (performance).
2. A nation with one province, or only island provinces, still gets a capital, food and a starting army.
3. Statecraft orders with bad input (NaN tax, missing budget key, unknown government) are refused without changing state.
4. Loading a damaged or v3 save never crashes: it is refused and a new game offered.
5. Selecting an army, then a province, moves it; Escape and clicking empty sea clear the selection.

---

### Task 1: World game setup

**Files:** Create `src/sim/worldSetup.ts`; Modify `src/sim/index.ts`, `src/sim/types.ts` (nothing yet); Test `tests/sim/worldSetup.test.ts`

**Interfaces:**
- Produces: `createWorldGame(world: World, opts: { seed: number; human: NationId | null }): GameState`; `colorNations(world): string[]` (moved here from `src/game/mapModel.ts`, which re-exports it as `nationColors`).

- [ ] Test: one nation per world nation, names from world, every province owned by its world nation; capital is one of its own provinces; every nation has ≥1 food province and a starting army in its capital with a barracks; neighbors mirror world links with sea km doubled; terrain 'coast' for provinces with sea links or on the coastline; same seed ⇒ identical state; `human` marks exactly that nation.
- [ ] Implement; terrain from coastline vertex match + rng, resource from `RESOURCE_ODDS`; polygon = largest outer ring.
- [ ] Commit.

### Task 2: Statecraft in the game

**Files:** Modify `src/sim/types.ts` (Nation.statecraft; Order setPolicy/reform; GameState version 4), `src/sim/setup.ts`, `src/sim/worldSetup.ts`, `src/sim/orders.ts`, `src/sim/economy.ts`, `src/sim/combat.ts`, `src/sim/view.ts`, `src/app/save.ts`; Test `tests/sim/statecraftGame.test.ts`, update `tests/app/save.test.ts`.

**Interfaces:**
- Orders `{type:'setPolicy', nation, tax, spending, budget}` and `{type:'reform', nation, government}`.
- `NationView.statecraft: Statecraft | null`, `NationView.projection: Projection | null`; `NationSummary.government`, `.stability`, `.discontent` (public).
- [ ] Tests: setPolicy changes and refuses bad input untouched; reform costs influence/stability and respects cooldown; daily money = `project(...).net` from province money yields (equal to stage 2 at start settings); production % scales resource yield; combat % scales damage dealt; discontent > 75 can cause uprisings; dailyStatecraft runs once a day with wars counted; save v4 round-trips and rejects bad statecraft.
- [ ] Implement, run suite, commit.

### Task 3: Loop speeds and performance

**Files:** Modify `src/app/loop.ts`; Test `tests/app/loop.test.ts`, `tests/sim/worldPerf.test.ts`.
- [ ] `SPEEDS` gains 7200, 14400, 28800; `UI_SPEEDS = { 1: 7200, 2: 14400, 3: 28800 }`.
- [ ] Perf test: world game, 2 game days with all AI, < 6 s total in node. Optimize if not.
- [ ] Commit.

### Task 4: React game

**Files:** Create `src/game/main.tsx`, `src/game/App.tsx`, `src/game/StartScreen.tsx`, `src/game/ui/ArmyCard.tsx`, `src/game/ui/ProvinceSection.tsx`, `src/game/ui/Inbox.tsx`, `src/game/text.ts` (pure helpers moved from `src/ui/panels.ts`: costText, formatDate→calendar date, hoursLeft, describeEvent); Modify `src/game/WorldMap.tsx` (armies, paths, fog), `src/game/ui/CountryPanel.tsx` (wired to view/orders), `index.html`.
- [ ] Unit tests for new pure helpers (calendar date, army marker layout) first.
- [ ] Start screen: pick a country (search + click on the map, default Sverige), or continue the saved game.
- [ ] Map: army pills (flag colour + units), own/enemy/ally styling, selected army path; click army selects, click province moves it.
- [ ] Panel: Översikt (province section with build/recruit for own provinces), Ekonomi/Politik send setPolicy/reform, Diplomati uses actionsFor + proposals.
- [ ] Inbox for proposals and an event log; notices for refused orders; winner overlay.
- [ ] Browser check with screenshots.
- [ ] Commit.

### Task 5: Remove the old interface

- [ ] Delete `src/ui/main.ts`, `mapView.ts`, `panels.ts`, `terrainArt.ts`, `style.css` and their tests; move `input.ts`, `diplomacyPanel.ts`, `words.ts` under `src/game/` with tests; `world.html`/`preview.tsx` removed.
- [ ] Full suite, tsc, build; commit.

### Final review
Fresh reviewer on the whole branch; one fix pass; report rulings and deferred minors.
