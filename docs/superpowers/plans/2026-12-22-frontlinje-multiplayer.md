# Frontlinje multiplayer v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Invited friends play one Frontlinje world match together on an internet server for up to 80 game days (3 h each), won on points, with a daily newspaper and phone notifications.

**Architecture:** `src/sim` gains match rules (score victory, day limit, ally cap) and a daily score; `src/match` holds pure match logic shared by server and client (newspaper, protocol, compact views, notices). `server/` is a Node process that owns every match's `GameState`, steps it every 75 s, runs the existing AI for nations without an active player, saves to SQLite and talks to browsers over WebSocket. The React client gets a lobby and a `MatchApp` that shows server views through the existing map and panels.

**Tech Stack:** TypeScript, Vitest, React 18 + Tailwind (existing); Node 24, `tsx` to run the server, `ws`, built-in `node:sqlite`, `web-push`; hosting on Railway (volume + https).

**Spec:** `docs/superpowers/specs/2026-12-22-frontlinje-multiplayer-design.md`

## Global Constraints

- All player-facing text is Swedish. Code, identifiers and commit messages are English. No model identifiers in repo files.
- `src/sim` stays pure and deterministic: integers only, no `Date`, no `Math.random`, state mutated in place, refusals leave state untouched.
- A player only ever receives `viewFor(state, ownNation)` (compacted) plus public match data (scores, newspapers). The server always overwrites `order.nation` with the player's own nation.
- Step = 10 game minutes, `STEPS_PER_DAY` 144, one step every **75 s** real time (1 game day ≈ 3 h). Match lasts at most **80** game days.
- Score: six parts × 500 = 3000; win **800** alone, **1500** for an alliance group (2–4 nations, all pairwise allied, ≥1 player); at most **3** allies per nation in a match; only groups/nations with a player can win.
- Single-player mode keeps working exactly as before (60 % conquest victory, pause, speeds, browser save).
- Player key: 128 random bits, base64url; stored only as SHA-256 hash; carried in links after `#`, never in a query string or path.
- Join until game day **20**; AI takes over after **24 h** absence; same-kind notice at most once per **30 min** per player; finished matches kept **7 days**.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push, never deploy without the user's explicit yes.

## Review Focus

1. A client sends an order with someone else's `nation`, a malformed message, or a huge/fast stream — the server must apply it only to the sender's nation, ignore junk, and never crash the match (Task 12 tests).
2. The server restarts mid-match — the match resumes at the same tick with the same players and keys, and missed real time does not run as a burst (Task 9 + Task 12 tests).
3. Two alliance groups (or a solo player and a group) reach their thresholds on the same day, or nobody does by day 80 — exactly one winner by share, then provinces, then lowest id (Task 3 tests).
4. A player whose nation was eliminated, or who rejoins after day 20, or who opens an old personal link on a second device while the first is connected — gets a clear Swedish answer, never someone else's nation (Task 10 tests).
5. The newspaper or scoreboard leaks secret data (exact stock numbers, unseen armies, other nations' proposals) — only the spec's public list may appear (Task 7 test).

---

### Task 1: Match rules and save version 5

**Files:**
- Modify: `src/sim/types.ts`, `src/sim/balance.ts`, `src/sim/setup.ts`, `src/sim/worldSetup.ts`, `src/app/save.ts`, `tests/sim/helpers.ts`
- Test: `tests/app/save.test.ts`, `tests/sim/worldSetup.test.ts`

**Interfaces:**
- Produces in `types.ts`:
  - `export interface MatchRules { victory: 'conquest' | 'score'; lastDay: number | null; maxAllies: number | null }`
  - `export interface ScoreCard { land: number; building: number; army: number; morale: number; rule: number; economy: number; total: number }`
  - `GameState.version: 5`, `GameState.rules: MatchRules`, `GameState.scores: ScoreCard[]` (one per nation; `[]` until the first score day and always `[]` in conquest games)
- Produces in `balance.ts`: `CONQUEST_RULES: MatchRules = { victory: 'conquest', lastDay: null, maxAllies: null }`, `SCORE_RULES: MatchRules = { victory: 'score', lastDay: 80, maxAllies: 3 }`
- `NewGameOptions` and `WorldGameOptions` get optional `rules?: MatchRules` (default `CONQUEST_RULES`).
- `SAVE_KEY = 'frontlinje.save.v5'`; `'frontlinje.save.v4'` joins `OLD_KEYS`.

- [ ] **Step 1: Write failing tests**
  - `save.test.ts`: `'round-trips rules and scores'` — a world game with `rules: SCORE_RULES` and one hand-set `ScoreCard` per nation survives `deserialize(serialize(g))` with `toEqual`.
  - `'refuses version 4'` — a save with `version: 4` throws `/unknown version/`.
  - `'refuses bad rules'` — `rules.victory: 'x'`, `lastDay: -1`, `maxAllies: 0` each throw `/rules/`; scores with a negative part or `total` ≠ sum or length ≠ nations (when non-empty) throw `/scores/`.
  - `worldSetup.test.ts`: `'defaults to conquest rules'` — `createWorldGame(WORLD, { seed: 1, human: 0 }).rules` equals `CONQUEST_RULES`, `.scores` equals `[]`, `.version` is 5.
- [ ] **Step 2: Run** `npx vitest run tests/app/save.test.ts tests/sim/worldSetup.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the types, defaults in both setups, `helpers.ts` `tiny()` to version 5 with `rules: CONQUEST_RULES, scores: []`, and `deserialize` checks (`rules` object; `lastDay` null or integer ≥ 1; `maxAllies` null or integer ≥ 1; each score part integer 0–500, `total` = sum).
- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit` — Expected: all pass (fix any test fixtures that build `GameState` literals by adding the two fields).
- [ ] **Step 5: Commit** `git commit -m "Match rules and save version 5"` (with trailer).

### Task 2: Daily score

**Files:**
- Create: `src/sim/score.ts`
- Modify: `src/sim/balance.ts`, `src/sim/index.ts`
- Test: `tests/sim/score.test.ts`

**Interfaces:**
- Produces in `balance.ts`: `SCORE_PART_MAX = 500`, `FULL_LAND_PERCENT = 10`, `SCORE_BUILDINGS_PER_PROVINCE = 2`, `SCORE_ARMY_UNITS = 400`, `SCORE_INCOME = 500`, `SOLO_WIN = 800`, `ALLIANCE_WIN = 1500`.
- Produces in `score.ts`:
  - `fullLand(provinceCount: number): number` = `Math.ceil(provinceCount * FULL_LAND_PERCENT / 100)`
  - `scoreNation(state: GameState, nation: NationId): ScoreCard` (all zeros for a dead nation)
  - `scoreAll(state: GameState): ScoreCard[]`
  - `dailyNet(state: GameState, nation: NationId): number` — `project(statecraft, { baseMoney, wars, starving: false }).net` with `baseMoney` summed from `dailyYield` over the nation's provinces (same as `viewFor`); export and reuse it in `view.ts` to remove the duplicate.

Formulas (spec): with `M = fullLand(provinces)` and `part(v, goal) = min(500, floor(500 * max(0, v) / goal))`:
`land = part(owned, M)`, `building = part(finished buildings in owned provinces, 2*M)`, `army = part(sum of unitCount over own armies, 400)`, `morale = part(sum of morale over owned provinces, M*80)`, `rule = min(500, floor(500 * max(0, stability - discontent) * min(owned, M) / (100 * M)))`, `economy = part(dailyNet, 500)`.

- [ ] **Step 1: Write failing tests** in `score.test.ts` using a world game (`createWorldGame(WORLD, { seed: 1, human: 0 })`, 506 provinces so `M = 51`):
  - `'full land is 10 percent rounded up'` — `fullLand(506) === 51`, `fullLand(10) === 1`.
  - `'a one-province nation cannot score high'` — pick a nation with 1 province; its `morale` ≤ `floor(500*80/(51*80))` = 9, `rule` ≤ 9, `land` = 9.
  - `'parts cap at 500 and total is their sum'` — give nation 0 all provinces with morale 80 and stability 100, discontent 0: `land`, `morale`, `rule` are 500; `total` equals the sum of the six parts and is ≤ 3000.
  - `'nobody starts near a win'` — on the fresh world game, `Math.max(...scoreAll(g).map(s => s.total)) < 800`.
  - `'dead nations score zero'`.
- [ ] **Step 2: Run** `npx vitest run tests/sim/score.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `score.ts`, constants, export from `index.ts`, use `dailyNet` in `view.ts`.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `"Daily score from six parts"`.

### Task 3: Score victory and the last day

**Files:**
- Modify: `src/sim/score.ts`, `src/sim/step.ts`, `src/sim/conquest.ts`
- Test: `tests/sim/scoreVictory.test.ts`

**Interfaces:**
- Produces in `score.ts`:
  - `export interface ScoreGroup { members: NationId[]; total: number; threshold: number; share: number /* total*1000/threshold, floored */ }`
  - `candidateGroups(state: GameState, scores: ScoreCard[]): ScoreGroup[]` — every alive nation with `isHuman` alone (threshold 800), plus every set of 2–4 alive nations, all pairwise `'alliance'`, with at least one `isHuman` member (threshold 1500). Members sorted ascending.
  - `scoreDay(state: GameState): void` — sets `state.scores = scoreAll(state)`, then decides a winner (below).
- `step.ts`: in a game with `rules.victory === 'score'`, call `scoreDay` right after `dailyUpdate`/`dailyDiplomacy` at each day change. `conquest.ts`: `checkVictory` returns at once when `rules.victory === 'score'`.

Winner rule: `reached = groups with total >= threshold`. If `reached` is non-empty, or `day = tick / STEPS_PER_DAY >= rules.lastDay` and some group exists, pick from (`reached` if non-empty, else all groups) the best by: highest `share`; then most provinces held by the members together; then lowest smallest member id. `state.winner` = the member with the highest score that `isHuman` (ties: lowest id); push `{ type: 'victory', nation: winner, allies: other members }`. A day-80 end with no candidate group at all (no players alive) sets no winner but the server still ends the match (Task 10).

- [ ] **Step 1: Write failing tests** (build states by setting `rules = SCORE_RULES`, relations and `isHuman`, and stubbing parts by giving provinces/units — or test the picking through an exported pure `pickWinner(groups: ScoreGroup[], provincesOf: (members: NationId[]) => number): ScoreGroup | null`):
  - `'a player at 800 wins alone'`; `'a computer nation at 900 does not win'`.
  - `'two allied nations with 1500 together win, even if one is a computer'`; `'two allies with 1499 do not'`.
  - `'a chain A-B, B-C without A-C is two groups, not one'`.
  - `'when two groups reach their line the same day the higher share wins'`; `'equal share: more provinces wins'`; `'then lowest id'`.
  - `'day 80 without anyone reaching: highest share among player groups wins'`.
  - `'conquest of 60 percent does not end a score game'`.
  - `'a conquest game is unchanged'` — existing conquest tests still pass.
- [ ] **Step 2: Run** `npx vitest run tests/sim/scoreVictory.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `"Score victory, alliance groups and the last day"`.

### Task 4: At most three allies

**Files:**
- Modify: `src/sim/diplomacy.ts`
- Test: `tests/sim/diplomacy.test.ts`

**Interfaces:** consumes `state.rules.maxAllies`; uses `alliesOf` from `relations.ts`.

- [ ] **Step 1: Write failing tests** (world or 5-nation test state with `rules: SCORE_RULES`, nation 0 allied with 1, 2, 3):
  - `'a nation with three allies cannot propose a fourth'` — `propose alliance 0→4` returns `{ ok: false, reason: 'Ni kan ha högst 3 allierade.' }` and state is unchanged (compare snapshot).
  - `'accepting a fourth alliance is refused'` — 4 proposes to 0 (allowed while 4 has room), 0 has meanwhile got 3 allies; `respond accept` returns `'Någon av er har redan 3 allierade.'`, state unchanged.
  - `'no cap in conquest games'` — same setup with `CONQUEST_RULES` succeeds.
- [ ] **Step 2: Run** `npx vitest run tests/sim/diplomacy.test.ts` — Expected: the new tests FAIL.
- [ ] **Step 3: Implement** checks in `propose` (proposer full) and `respond` (either full) for `kind === 'alliance'`; text uses the number from `rules.maxAllies`.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `"Cap alliances at three allies in matches"`.

### Task 5: Scores and rules in the view

**Files:**
- Modify: `src/sim/view.ts`
- Test: `tests/sim/view.test.ts`

**Interfaces:** `NationView` gains `rules: MatchRules` and `scores: ScoreCard[]` (copies; public for every nation by spec).

- [ ] **Step 1: Write failing test** `'every nation sees every score'` — after `scoreDay`, `viewFor(g, 3).scores` equals `g.scores` and is a copy (mutating it leaves `g.scores` unchanged); `rules` equals `g.rules`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** `npm test` — PASS.
- [ ] **Step 5: Commit** `"Scores in every view"`.

### Task 6: Probe and tune the score targets

**Files:**
- Create: `scripts/probe-score.ts`
- Modify (only if the probe says so): `src/sim/balance.ts`

**Interfaces:** consumes `createWorldGame`, `step`, `decideOrders`, `scoreAll`, `AI_INTERVAL_STEPS`.

- [ ] **Step 1:** Write `scripts/probe-score.ts`: computers-only world game with `rules: SCORE_RULES` and no humans, AI as in `GameLoop.runStep`, 80 days; every 10 days print day, the top 5 totals with their parts, and the top 3 alliance-group sums (computed with `candidateGroups` logic ignoring the player requirement). Seeds 1, 2, 3. Run with `npx tsx scripts/probe-score.ts > .superpowers/probe-score.txt`.
- [ ] **Step 2: Judge** against the spec: the best nation should be roughly 600–800 by day 60–80 and nobody ≥ 800 before day 20. If not, change only the target constants (`SCORE_ARMY_UNITS`, `SCORE_INCOME`, `SCORE_BUILDINGS_PER_PROVINCE`, `FULL_LAND_PERCENT`), re-run, and record each change as a ledger `Ruling:` with the before/after numbers.
- [ ] **Step 3: Run** `npm test` — PASS (adjust the Task 2 tests' expected numbers only if `FULL_LAND_PERCENT` changed).
- [ ] **Step 4: Commit** `"Score probe and tuned targets"` with the script; put the final probe table in the plan's ledger and in the final report to the user.

### Task 7: Daily newspaper

**Files:**
- Create: `src/match/newspaper.ts`
- Test: `tests/match/newspaper.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Newspaper {
    day: number;
    headline: string;
    news: string[];
    wars: [NationId, NationId][];               // a < b
    leaders: { nation: NationId; total: number; share: number }[];      // top 5 nations, share = total*1000/800
    alliances: { members: NationId[]; total: number; share: number }[]; // top 3 groups of 2–4 mutually allied (players or not)
    risers: { nation: NationId; change: number }[];   // top 3 by total change since yesterday, change > 0
    fallers: { nation: NationId; change: number }[];  // top 3, change < 0
    richest: NationId[];   // top 5 by sum of all stock (no numbers)
    topIncome: NationId[]; // top 5 by dailyNet (no numbers)
  }
  export function makeNewspaper(state: GameState, dayEvents: GameEvent[], yesterday: ScoreCard[]): Newspaper
  ```
- Public events only: `warDeclared`, `treaty` (not `trade`), `treatyBroken`, `eliminated`, `victory`, `conquered` (summed per winner→loser pair: "Tyskland erövrade 3 provinser från Polen"), `uprising` (summed per nation). Headline priority: victory, eliminated, new alliance, war declared, biggest conquest count, else `'Lugn dag i världen'`. Templates, e.g. `'Krig! ${a} förklarar ${b} krig'`, `'${a} och ${b} sluter fred'`, `'${a} och ${b} bildar allians'`, `'${a} bryter avtalet med ${b}'`, `'${a} är utslaget'`, `'Uppror i ${a} (${n} provinser)'`.

- [ ] **Step 1: Write failing tests:** headline priority (an elimination beats a war declaration); conquests are summed; `'trade treaties and proposals never appear'`; `'no stock numbers appear'` — no string in the paper contains any nation's exact stock total; wars list matches `relations`; leaders sorted by total with ties by lowest id; risers/fallers from `yesterday` (empty `yesterday` → empty lists).
- [ ] **Step 2: Run** `npx vitest run tests/match/newspaper.test.ts` — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `"Daily newspaper"`.

### Task 8: Protocol and compact views

**Files:**
- Create: `src/match/protocol.ts`, `src/match/compact.ts`
- Test: `tests/match/compact.test.ts`

**Interfaces:**
- `protocol.ts` (types only, plus `parseClientMessage(text: string): ClientMessage | null` that validates shape and size ≤ 16 KB):
  ```ts
  type ClientMessage =
    | { t: 'hello'; key: string }
    | { t: 'order'; id: number; order: Order }
    | { t: 'paper'; day: number }
    | { t: 'ping' };
  type ServerMessage =
    | { t: 'welcome'; match: MatchInfo; nation: NationId | null; away: AwaySummary | null }
    | { t: 'view'; view: CompactView; clock: Clock }
    | { t: 'result'; id: number; result: OrderResult }
    | { t: 'paper'; paper: Newspaper }
    | { t: 'over'; winner: NationId | null; allies: NationId[] }
    | { t: 'error'; message: string };
  interface MatchInfo { code: string; name: string; status: 'waiting' | 'running' | 'over'; creator: boolean; players: { name: string; nation: NationId }[]; joinUntilDay: number }
  interface Clock { tick: number; nextStepAt: number /* epoch ms */; stepMs: number; lastDay: number }
  interface AwaySummary { since: number /* tick */; events: GameEvent[] }
  ```
- `compact.ts`: `compactView(v: NationView): CompactView` drops per province `name`, `center`, `polygon`, `neighbors`; `expandView(c: CompactView, base: Province[]): NationView` puts them back from `base` (the client's `createWorldGame(WORLD, { seed: 0, human: null }).provinces`).

- [ ] **Step 1: Write failing tests:** `'expand(compact(v)) equals v'` on a world game view; `'compact view is under a third of the JSON size'`; `parseClientMessage` returns null for non-JSON, unknown `t`, order without `type`, and text over 16 KB.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS (also confirm `neighbors` from seed 0 equal those of other seeds; if not, send `neighbors` too and record a ruling).
- [ ] **Step 5: Commit** `"Match protocol and compact views"`.

### Task 9: Server storage

**Files:**
- Create: `server/db.ts`
- Modify: `package.json` (devDependency `tsx`; dependencies `ws`, `web-push`; dev types `@types/ws`, `@types/web-push`; script `"server": "tsx server/main.ts"`), `tsconfig.json` (`include` adds `server`)
- Test: `tests/server/db.test.ts`

**Interfaces:**
- `openDb(path: string): Db` using `DatabaseSync` from `node:sqlite` (`':memory:'` in tests). Tables: `matches(code PK, name, creator INTEGER, status, state TEXT, created INTEGER, ended INTEGER NULL, papers_from INTEGER)`, `players(id PK AUTOINCREMENT, code, nation, name, key_hash UNIQUE, last_seen INTEGER, push TEXT NULL)`, `events(code, tick, json)`, `papers(code, day, json, PRIMARY KEY(code, day))`.
- `Db` methods: `createMatch(m)`, `saveState(code, state: GameState)` (via `serialize`), `loadMatches(status: 'waiting'|'running'): StoredMatch[]` (via `deserialize`), `setStatus(code, status, ended?)`, `addPlayer(p): number`, `playerByKeyHash(hash)`, `playersOf(code)`, `touch(playerId, now)`, `setPush(playerId, json|null)`, `setNation(playerId, nation)`, `addEvents(code, events)`, `eventsSince(code, tick)`, `addPaper(code, paper)`, `paper(code, day)`, `deleteMatch(code)`, `backup(toPath)` (`VACUUM INTO`).
- `hashKey(key: string): string` (SHA-256 hex) and `newKey(): string` (16 bytes base64url), `newCode(): string` (6 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`) in `server/keys.ts`.

- [ ] **Step 1: Write failing tests:** a match with state saved and loaded is `toEqual` the original; `'a damaged saved state is skipped and reported, not thrown'`; `playerByKeyHash` finds by hash and never stores the raw key (`SELECT *` contains no raw key); `eventsSince` returns ticks strictly greater, in order; `deleteMatch` removes players, events and papers.
- [ ] **Step 2: Run** `npx vitest run tests/server/db.test.ts` — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `"Server storage on SQLite"`.

### Task 10: Match runner

**Files:**
- Create: `server/match.ts`
- Test: `tests/server/match.test.ts`

**Interfaces:**
- `class Match` constructed from `{ code, name, state, players: Player[], creator }` where `Player = { id: number; nation: NationId; name: string; lastSeen: number }`.
- `join(name: string, nation: NationId, now: number): { ok: true; player: Player } | { ok: false; reason: string }` — refusals (Swedish): `'Landet är redan taget.'`, `'Landet är utslaget.'`, `'Matchen tar inte emot fler spelare.'` (after day 20, when over, or 100 players), `'Skriv ett namn.'` (trimmed name 1–24 chars). Sets `nation.isHuman = true`.
- `rejoin(playerId, nation, now)` — only for a player whose nation is dead, before day 20; same refusals.
- `start(): void` (waiting → running).
- `submit(playerId: number, order: Order, now: number): OrderResult` — overwrites `order.nation`, touches `lastSeen`.
- `isAway(p: Player, now: number): boolean` — `now - p.lastSeen >= 24*3600*1000`.
- `runStep(now: number): StepResult` where `StepResult = { events: GameEvent[]; paper: Newspaper | null; over: boolean }` — for each alive nation with `(tick + id) % AI_INTERVAL_STEPS === 0` that is `!isHuman` or whose player `isAway`, apply `decideOrders(viewFor(...))`; `step`; collect events with tick > previous tick; at a day change make the paper from the day's events and yesterday's scores; `over` when `state.winner !== null` or the day reached `rules.lastDay`.
- `awaySummary(p, events)`: events since `p.lastSeen`'s tick that `viewFor` would show that nation.
- Match creation: `createMatch(name, creatorName, nation, seed)` → `createWorldGame(WORLD, { seed, human: null, rules: SCORE_RULES })` then `join`.

- [ ] **Step 1: Write failing tests:** join refusals (taken, dead, day 21, 101st player, empty name); `'submit ignores the nation in the order'` (order says nation 5, player owns 2 → applied to 2); `'computers play unclaimed nations and away players, not present players'` (spy on applied orders by comparing state after a step with a present vs away player); `'a returning away player is no longer run by the computer'`; `'a paper is made exactly at each day change'`; `'the match is over at day 80'` (set tick to 80*144-1, step once); `'rejoin only for the eliminated, before day 20'`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `"Match runner"`.

### Task 11: Notices

**Files:**
- Create: `src/match/notices.ts`, `server/push.ts`
- Test: `tests/match/notices.test.ts`

**Interfaces:**
- `type NoticeKind = 'war' | 'attacked' | 'lost' | 'proposal' | 'broken' | 'allyAttacked' | 'nearWin' | 'over' | 'takenOver'`
- `noticesFor(state: GameState, events: GameEvent[], nation: NationId): { kind: NoticeKind; text: string }[]` — war declared on you; battle in or army entering your province by an enemy (`battle` with your province, `arrived` by an enemy into yours); `conquered` from you; `proposed` to you; `treatyBroken` with you as target; battle in an ally's province; group containing you or anyone reaching ≥ 90 % of its line (once per group, tracked by caller); victory; `takenOver` is raised by the server when a player turns away. Several of one kind in one batch merge: `'3 provinser anfallna'`.
- `class Throttle { allow(playerId: number, kind: NoticeKind, now: number): boolean }` — 30 min per (player, kind).
- `server/push.ts`: `sendPush(subscription: string, text: string): Promise<'ok' | 'gone'>` with `web-push`, VAPID keys from env `VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_SUBJECT`; `'gone'` on 404/410 so the caller clears the subscription. Notices are skipped for players with an open connection.

- [ ] **Step 1: Write failing tests** for `noticesFor` (each kind from a hand-made event; an event about others gives nothing; merging) and `Throttle` (second same-kind notice within 30 min refused, other kind allowed, allowed again after 30 min).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `"Notices and push sending"`.

### Task 12: HTTP, WebSocket hub and the clock

**Files:**
- Create: `server/app.ts` (builds the HTTP server + WebSocket server from a `Db` and options; no globals), `server/main.ts` (reads env, opens the DB, starts the clock, backups, cleanup)
- Test: `tests/server/app.test.ts`

**Interfaces:**
- `startServer(opts: { db: Db; port: number; stepMs: number; now?: () => number; staticDir?: string }): Promise<{ port: number; close(): Promise<void> }>`
- HTTP (JSON): `POST /api/matches {name, playerName, nation}` → `{ code, key }`; `GET /api/matches/:code` → `MatchInfo` without keys plus `taken: NationId[]`, `day`; `POST /api/matches/:code/join {playerName, nation}` → `{ key }` or 400 `{ error }`; `POST /api/matches/:code/start` with header `x-player-key` (creator only); `POST /api/matches/:code/rejoin {nation}` with key; `GET /api/push-key` → `{ key }`; `POST /api/push` `{ subscription }` with key. Body ≤ 16 KB.
- WebSocket at `/ws`: first message must be `hello` within 10 s; then `welcome`, a `view`, and the latest `paper`. Orders → `result`, then a fresh `view` to that player. After each match step: a `view` to every connected player of that match, a `paper` on a new day, `over` at the end; when a player turns away (24 h) send them a `takenOver` push once. At most 20 orders per second per connection (extra get `result` `{ ok: false, reason: 'För många order på en gång.' }`). Invalid messages are ignored.
- Clock: one timer per running match; `nextStepAt` stored in memory; after a restart the first step comes `stepMs` after start (no catch-up). Save state after every step; events and papers to the DB. `main.ts`: `PORT` (8787), `FRONTLINJE_DB` (`./frontlinje.db`), `FRONTLINJE_STEP_MS` (75000), daily `backup` to `<db>.backup-YYYYMMDD` keeping 7, hourly delete of matches over for more than 7 days, serves `dist/` with SPA fallback when present.
- `vite.config.ts`: dev proxy `/api` and `/ws` to `http://localhost:8787`.

- [ ] **Step 1: Write failing tests** with a real server on port 0, `stepMs: 50`, `':memory:'` DB and the `ws` client:
  - `'create, join, start and receive views'` — two players get `welcome` with their own nation and views where `me` is theirs.
  - `'an order for another nation is applied to the sender'`.
  - `'junk messages and a missing hello do not crash the server'` — the match keeps stepping.
  - `'the 21st order in a second is refused'`.
  - `'a restarted server resumes the match at the same tick with the same keys'` — close, start again on the same file DB in a temp dir, `hello` with the old key works and `view.tick` equals the tick saved.
  - `'a player only ever receives their own stock'` — another nation's stock never appears in any message (compare to state).
- [ ] **Step 2: Run** `npx vitest run tests/server/app.test.ts` — FAIL. **Step 3: Implement.** **Step 4: Run** `npm test` — PASS.
- [ ] **Step 5: Manual check:** `npm run server` + `npm run dev`, two browser windows can create/join via curl or the lobby once Task 13 lands.
- [ ] **Step 6: Commit** `"Game server: HTTP, WebSocket and the match clock"`.

### Task 13: Client – lobby, connection and MatchApp

**Files:**
- Create: `src/net/connection.ts`, `src/net/routes.ts`, `src/game/lobby/CreateMatch.tsx`, `src/game/lobby/JoinMatch.tsx`, `src/game/lobby/WaitingRoom.tsx`, `src/game/MatchApp.tsx`, `src/game/clockText.ts`
- Modify: `src/game/main.tsx` (route), `src/game/StartScreen.tsx` (button "Spela med vänner"), `src/game/ui/TopBar.tsx` (optional `clock` prop replacing pause/speeds)
- Test: `tests/net/routes.test.ts`, `tests/game/clockText.test.ts`

**Interfaces:**
- `routes.ts`: `parseRoute(pathname: string, hash: string): { kind: 'single' } | { kind: 'invite'; code: string } | { kind: 'play'; code: string; key: string | null }` — `/m/K7Q2ZP` invite, `/m/K7Q2ZP/spela#k=<key>` play; `personalLink(origin, code, key)`, `inviteLink(origin, code)`. Keys in `localStorage` under `frontlinje.key.<code>`.
- `connection.ts`: `class MatchConnection { constructor(url: string, key: string, handlers: { onWelcome; onView(v: NationView, clock: Clock); onPaper; onOver; onError; onStatus(s: 'connecting'|'open'|'closed') }); submit(order: Order): Promise<OrderResult>; askPaper(day: number): void; close(): void }` — expands views with `expandView`, reconnects with backoff 1, 2, 5, 10, 30 s.
- `clockText(clock: Clock, now: number): string` e.g. `'Dag 12, 14:30 · ny dag om 1 h 20 min · slut dag 80'`.
- `MatchApp` reuses `WorldMap`, `CountryPanel`, `ArmyCard`, `Inbox`, `TopBar` with views from the connection; no pause/speed, no browser save; order refusals shown like today.

- [ ] **Step 1: Write failing tests** for `parseRoute` (invite, play with and without key, unknown path → single; a key in the query string is ignored) and `clockText` (day/time, next day countdown, last day text).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** helpers, then the screens and `MatchApp`.
- [ ] **Step 4: Run** `npm test` and `npm run build` — PASS.
- [ ] **Step 5: Manual check in the browser pane:** server with `FRONTLINJE_STEP_MS=2000`; create a match, copy the invite, join from a second window, start, move an army in each, see both updates; reload a window and continue with the personal link.
- [ ] **Step 6: Commit** `"Lobby and playing a match in the browser"`.

### Task 14: Client – scoreboard, newspaper, away summary, notices

**Files:**
- Create: `src/game/ui/ScorePanel.tsx`, `src/game/ui/Newspaper.tsx`, `src/game/ui/AwaySummary.tsx`, `src/game/ui/NoticeButton.tsx`, `src/game/scoreText.ts`, `public/sw.js`, `public/manifest.webmanifest`
- Modify: `src/game/MatchApp.tsx`, `index.html` (manifest link, theme colour)
- Test: `tests/game/scoreText.test.ts`

**Interfaces:**
- `scoreText.ts`: `PART_NAMES` = `{ land: 'Land', building: 'Utbyggnad', army: 'Armé', morale: 'Moral', rule: 'Styre', economy: 'Ekonomi' }`; `toGoal(total: number, line: number): string` e.g. `'612 av 800 – 188 kvar'`.
- `ScorePanel`: own six parts as bars, then all nations and groups ranked (from `view.scores` + `alliedWith`).
- `Newspaper`: parchment page, opens by itself on the first visit after a day change (last read day in `localStorage`), back/forward through earlier issues via `askPaper`.
- `AwaySummary`: shown from `welcome.away` when non-null.
- `NoticeButton`: asks permission, registers `sw.js`, subscribes with the key from `/api/push-key`, posts to `/api/push`; on iPhone Safari outside the home screen shows `'Lägg till spelet på hemskärmen för att få notiser.'`
- `sw.js`: shows the push text as a notification titled `'Frontlinje'`; click focuses or opens the match link carried in the payload.

- [ ] **Step 1: Write failing tests** for `scoreText` (`toGoal(612, 800)`, `toGoal(900, 800)` → `'900 av 800 – klart'`, part names).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** `npm test` and `npm run build` — PASS.
- [ ] **Step 5: Manual check** with `FRONTLINJE_STEP_MS=500`: the paper opens after a day change, scoreboard updates, a notice arrives in a second window's browser when the first declares war (allowed on localhost).
- [ ] **Step 6: Commit** `"Scoreboard, newspaper, away summary and notices"`.

### Task 15: Hosting on Railway

**Files:**
- Create: `Dockerfile` (node:24-slim; `npm ci`, `npm run build`, `CMD ["npx","tsx","server/main.ts"]`), `.dockerignore`, `docs/drift.md` (Swedish: how to run locally, environment variables, how to deploy, how to restore a backup)
- Modify: `package.json` script `"vapid": "web-push generate-vapid-keys"`

- [ ] **Step 1:** `docker build` locally if Docker exists, else `npm run build && FRONTLINJE_DB=./tmp.db npx tsx server/main.ts` and open `http://localhost:8787`. Expected: the lobby loads from the server, a match can be played.
- [ ] **Step 2: Stop and ask the user** (outward action): they create a Railway account and project; the executor then, only after the user's explicit yes, creates the service with a volume mounted at `/data`, env `FRONTLINJE_DB=/data/frontlinje.db`, `VAPID_*` from `npm run vapid`, and a generated `*.up.railway.app` domain (https).
- [ ] **Step 3: Check on the live address:** create a match, join from a phone, add to home screen on iPhone, allow notices, receive one.
- [ ] **Step 4: Commit** `"Hosting: Dockerfile and operations notes"`.
