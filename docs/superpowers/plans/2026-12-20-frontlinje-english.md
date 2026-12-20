# Frontlinje in English Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every text a player sees in Frontlinje is English, with world and invented names in English.

**Architecture:** A guard test lists every player-facing file that still holds Swedish; each task translates one area and removes its files from that list, so the last task ends with an empty list. Text stays in (or moves to) per-area text modules. World names are rewritten in place in worldData.json; geometry is untouched.

**Tech Stack:** TypeScript strict, React 18, Vitest (node env, `tests/**/*.test.ts`), Node server (tsx, ws, node:sqlite).

**Spec:** docs/superpowers/specs/2026-12-20-frontlinje-english-design.md

## Global Constraints

- English only; no language switch, no i18n library, no runtime locale detection.
- Working name stays "Frontlinje"; the paper's masthead is "The Frontlinje Gazette".
- Game rules, balance, ids, map geometry and links unchanged. Layout changes only where English text overflows.
- Phone shell copy (exact): 'Choose target', 'March', 'Cancel', 'Tap the province the army should go to', "The army can't go there", 'Close', 'My country'; tabs 'Map', 'Armies', 'Realm', 'Paper', 'Post'.
- Dates: "1 January 1910"; short form on the phone top bar "1 Jan 1910".
- Tone: plain, short, lightly period-flavoured (around 1910). No machine-stiff phrasing.
- Text sits in named constants or text modules, not long inline literals spread through JSX.
- Phone body text stays ≥15 px; touch targets ≥44 px; no horizontal scroll at 375 px.
- Commit trailer exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; no model identifiers in repo files.

## Review Focus

1. Swedish text without å/ä/ö ("Avbryt", "Marschera", "Spela", "och") slips past the letter scan — the guard's word list must catch common ones; reviewers read the diff for any left.
2. Longer English strings overflow on the phone (top bar date/clock, tab labels, sheet buttons at 375 px and 667×375).
3. Text built from parts (plurals, "1 day" vs "2 days", a/an, possessives with nation names ending in s) reads wrong — each text module's tests assert singular and plural cases.
4. Server and push messages still Swedish because they are produced outside `src/game` (server/, src/match, src/net, public/sw.js) — the guard scans those folders.
5. Existing dev-database matches keep Swedish province names — accepted (spec); nothing may crash on them.

---

### Task 1: Swedish-text guard

**Files:**
- Create: `tests/i18n/noSwedish.test.ts`, `tests/i18n/swedishScan.ts`

**Interfaces:**
- Produces: `STILL_SWEDISH: string[]` (exported from `tests/i18n/swedishScan.ts`) — repo-relative paths, forward slashes. Every later task removes its own files from this list. `findSwedish(text: string): string[]` returns offending lines.

- [ ] **Step 1: Write the tests**

`findSwedish` flags a line when, after removing `//` line comments and `/* */`/JSDoc comment text, it contains `[åäöÅÄÖ]` or a whole-word match (case-insensitive) of: `och, inte, eller, avbryt, marschera, spela, välj, ansluter, fortsätt, armén, provinsen, pengar, kriget, freden, dagar, startsidan, matchen, landet`.
Tests:
- `findSwedish('const a = "Avbryt";')` → 1 line; `findSwedish('// Stäng\nconst a = 1;')` → []; `findSwedish('"Cancel"')` → [].
- `everyScannedFileIsEnglishUnlessListed`: scan `src/**/*.{ts,tsx}`, `server/**/*.ts`, `index.html`, `public/sw.js`, `public/manifest.webmanifest`, and the `name` fields of `src/world/worldData.json` (nations and provinces). Any file with hits that is not in `STILL_SWEDISH` fails, naming file and line.
- `listedFilesStillNeedIt`: every path in `STILL_SWEDISH` still has a hit (so the list shrinks and never goes stale).
Fill `STILL_SWEDISH` with exactly the files that hit today.

- [ ] **Step 2: Run** `npx vitest run tests/i18n` — Expected: PASS (list matches today). Temporarily remove one entry and see it FAIL naming that file; restore.
- [ ] **Step 3: Commit** "Guard: list of files still in Swedish"

### Task 2: World and generated names in English

**Files:**
- Create: `scripts/rename-world-en.mjs` (one-off, kept for the record)
- Modify: `src/world/worldData.json`, `scripts/gen-world.mjs`, `src/sim/names.ts`, `tests/world/worldData.test.ts`, `tests/i18n/swedishScan.ts`
- Test: `tests/world/worldData.test.ts`, `tests/sim/names.test.ts` (create if missing)

- [ ] **Step 1: Tests**
  - worldData: `at('Northern Sweden')` lies north of `at('Southern Sweden')`-style check rewritten from the Swedish one, using the new names (direction words: 'East', 'Northeast', 'North', 'Northwest', 'West', 'Southwest', 'South', 'Southeast', 'Central'; e.g. "North Sweden", "Southwest Fiji II"); USA provinces starting 'East' lie east of those starting 'West'; a nation named 'Sweden' exists; no nation or province name contains å/ä/ö, " - " or parentheses; all 875 province names unique.
  - Geometry unchanged: a test computes a hash of the JSON with every `name` field removed and compares to the hash of the same projection at the base commit (store the expected hash as a constant computed before the rename).
  - English-name check: every nation name equals the English name the script produces (or its override), and no province name starts with a Swedish direction word (Norra, Södra, Östra, Västra, Nordöstra, Nordvästra, Sydöstra, Sydvästra, Centrala) — the å/ä/ö guard alone misses names like Kina or Norra.
  - names: `makeNames(rng, 875)` gives 875 unique names, none with å/ä/ö, all matching `/^[A-Z][a-z]+$/`.
- [ ] **Step 2: Run** — Expected: FAIL (Swedish names).
- [ ] **Step 3: Implement**
  - `rename-world-en.mjs`: read worldData.json; nation name = `new Intl.DisplayNames(['en'],{type:'region'}).of(alpha2)` via the ALPHA2 table in gen-world.mjs, with overrides so names are short and plain (e.g. CD 'DR Congo', CG 'Congo', MM 'Myanmar', no " - " or parentheses; NO_ISO entries: 'Kosovo', 'Northern Cyprus', 'Somaliland', 'Palestine', 'Myanmar'); province name = Swedish direction word mapped to English + ' ' + English nation name + same Roman suffix (single-province nations: the nation name). Write back with the same `JSON.stringify` (no spacing) so only names change.
  - gen-world.mjs: same English direction list, English names, same overrides (one shared table in the script).
  - names.ts: English FIRST/LAST parts (≥ 875 combinations, readable, no real country names, nothing offensive).
- [ ] **Step 4: Run** full suite — Expected: PASS. Remove worldData.json and names.ts from `STILL_SWEDISH` if present.
- [ ] **Step 5: Commit** "World and generated names in English"

### Task 3: Rule messages in English

**Files:**
- Modify: `src/sim/diplomacy.ts`, `src/sim/orders.ts`, `src/sim/statecraft.ts`, `src/sim/setup.ts`, their tests (`tests/sim/diplomacy.test.ts`, `tests/sim/statecraft.test.ts`, `tests/sim/statecraftGame.test.ts`, `tests/ai/diplomacyAi.test.ts`), `tests/i18n/swedishScan.ts`

- [ ] **Step 1:** Update the tests that assert refusal text to the English text first (one English message per refusal; keep each message's meaning). Run — Expected: FAIL.
- [ ] **Step 2:** Translate every refusal/notice string in these four files; gather each file's messages into a `const MSG = { … } as const` at the top of the file (or one `src/sim/messages.ts` if shared). Do not change any rule.
- [ ] **Step 3:** Full suite PASS; remove the four files from `STILL_SWEDISH`.
- [ ] **Step 4: Commit** "Rule messages in English"

### Task 4: Newspaper, notices, server and network messages

**Files:**
- Modify: `src/match/newspaper.ts`, `src/match/notices.ts`, `server/app.ts`, `server/match.ts`, `src/net/api.ts`, `src/net/connection.ts`, `public/sw.js`, `public/manifest.webmanifest`, and tests `tests/match/newspaper.test.ts`, `tests/match/notices.test.ts`, `tests/server/app.test.ts`, `tests/server/match.test.ts`, `tests/server/db.test.ts`, `tests/net/api.test.ts`, `tests/net/connection.test.ts`, `tests/game/sw.test.ts`; `tests/i18n/swedishScan.ts`

- [ ] **Step 1:** Update tests to English first; add singular/plural cases for any counted text (e.g. "1 province" / "3 provinces", "1 day" / "2 days") in newspaper and notices. Run — FAIL.
- [ ] **Step 2:** Translate. Headlines short and period-flavoured. Push notice titles and bodies English. Manifest `name`/`short_name`/`description` English (name stays Frontlinje), `lang: "en"`.
- [ ] **Step 3:** Full suite PASS; remove these files from `STILL_SWEDISH`.
- [ ] **Step 4: Commit** "Paper, notices and server in English"

### Task 5: Game text modules

**Files:**
- Modify: `src/game/text.ts`, `src/game/words.ts`, `src/game/clockText.ts`, `src/game/scoreText.ts`, `src/game/diplomacy.ts`, `src/game/rejoin.ts`, `src/game/mobile/rules.ts`, `src/game/mobile/shell.ts`, `src/game/mobile/ArmyList.tsx` (compares shell.ts's status text — translate together), `src/game/paperDay.ts`, and tests `tests/game/text.test.ts`, `clockText.test.ts`, `scoreText.test.ts`, `diplomacy.test.ts`, `rejoin.test.ts`, `mobileRules.test.ts`, `mobileShell.test.ts`, `mapModel.test.ts`; `tests/i18n/swedishScan.ts`

- [ ] **Step 1:** Tests first: `calendarDate(0) === '1 January 1910'`; the phone short date `'1 Jan 1910'`; prices "40 timber, 60 money"-style lists; plurals in clock and score texts. Run — FAIL.
- [ ] **Step 2:** Translate (MONTHS, TERRAIN_NAME, UNIT_NAME, BUILDING_NAME, STOCK_NAME, TREATY_NAME, event texts, clock and score texts, rejoin and mobile rule texts using the Global Constraints copy).
- [ ] **Step 3:** Full suite PASS; remove these files from `STILL_SWEDISH`.
- [ ] **Step 4: Commit** "Game words, dates and event texts in English"

### Task 6: Panels

**Files:**
- Modify: `src/game/ui/*.tsx` (CountryPanel, Newspaper, NoticeButton, ArmyCard, ScorePanel, TopBar, ProvinceSection, parts, EliminatedBanner, AwaySummary, Inbox) and `tests/game/homeScreenGuide.test.ts`; `tests/i18n/swedishScan.ts`

- [ ] **Step 1:** Update homeScreenGuide test to English steps (Share → "Add to Home Screen" → open from the home screen). Run — FAIL.
- [ ] **Step 2:** Translate; long inline copy becomes named constants at the top of each component. Masthead "The Frontlinje Gazette".
- [ ] **Step 3:** Full suite + tsc PASS; browser check at 1280×800 and 375×667 (single player: country panel all tabs, army card; Vite on 5181) — no overflow; remove these files from `STILL_SWEDISH`.
- [ ] **Step 4: Commit** "Panels in English"

### Task 7: Screens, shells and final sweep

**Files:**
- Modify: `src/game/App.tsx`, `MatchApp.tsx`, `StartScreen.tsx`, `WorldMap.tsx`, `main.tsx`, `src/game/lobby/*.tsx`, `src/game/mobile/*.tsx`, `index.html` (`lang="en"`, title Frontlinje); `tests/i18n/swedishScan.ts`

- [ ] **Step 1:** Translate; set `lang="en"` in index.html and `"lang": "en"` in the manifest with a test asserting both; then `STILL_SWEDISH` must be `[]`. Run `npx vitest run` — Expected: PASS with an empty list.
- [ ] **Step 2:** Browser sweep (Vite 5181; match server `FRONTLINJE_DB=<tmp>/m.db FRONTLINJE_STEP_MS=500 PORT=8787 npx tsx server/main.ts` if 8787 is free): start, lobby, waiting room, single-player game, match with paper/realm/post at 1280×800, 375×667 and 667×375. Read every visible text for leftover Swedish and overflow; fix. Save screenshots en-start.jpg, en-game-desktop.jpg, en-game-phone.jpg, en-paper.jpg to the scratchpad. Stop servers, reset viewport.
- [ ] **Step 3: Commit** "Screens in English; no Swedish left"
