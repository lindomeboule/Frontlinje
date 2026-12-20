# Frontlinje etapp 1 (krig) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En spelbar match i webbläsaren mot datorstyrda nationer: genererad karta, arméer som marscherar, strid, erövring, seger, spara/ladda.

**Architecture:** Spelreglerna ligger i `src/sim/` som ren, deterministisk TypeScript utan webbläsar-API:er. All påverkan sker genom order (dataobjekt) som `sim` validerar. Gränssnitt och AI läser tillståndet genom `viewFor`. `src/app/` driver klockan, `src/ui/` ritar SVG.

**Tech Stack:** TypeScript (strict), Vite, Vitest, `d3-delaunay` (Voronoi). Inget UI-ramverk.

**Spec:** `docs/superpowers/specs/2026-12-20-frontlinje-design.md`

## Global Constraints

- `src/sim/` och `src/ai/` får inte använda `Math.random`, `Date`, `window`, `document`, `localStorage` eller importera från `src/ui/` eller `src/app/`.
- Samma starttillstånd, frö och order ger exakt samma tillstånd (jämförs med `JSON.stringify`).
- Ett steg = 10 spelminuter. 6 steg = en speltimme, 144 steg = ett speldygn.
- Resurser, styrka, hp och avstånd är heltal. Avstånd i meter i beräkningar, km i kartdata.
- `GameState` är ren JSON-data: inga klasser, `Map`, `Set`, `undefined`-fält eller funktioner.
- `sim` muterar tillståndet på plats (`step(state)`, `applyOrder(state, order)`).
- Gränssnitt och AI läser bara `NationView`, aldrig `GameState` direkt.
- Kartan ska fungera för 6 × 7 = 42 och 100 × 6 = 600 provinser.
- Identifierare och kod på engelska. All text spelaren ser på svenska.
- Egna namn på nationer och provinser (genererade). Inga verkliga länder, inga namn eller bilder från andra spel.
- Alla tal för balans ligger i `src/sim/balance.ts`.

## Review Focus

1. **Trasigt eller gammalt sparat spel** i webbläsaren: spelet ska starta med "Nytt spel", inte krascha. (Task 10)
2. **Ogiltiga order**: okänd armé, annan nations armé, mål som inte finns, mål = nuvarande provins, delning med 0, för många eller decimaltal. Ska avvisas med skäl och lämna tillståndet orört. (Task 4)
3. **100 nationer**: `createGame` med 100 × 6 och 1000 steg med AI för alla ska gå på några sekunder, annars fungerar inte snabbspolning. (Task 9)
4. **Fliken i bakgrunden eller en lång paus mellan bildrutor**: klockan får inte försöka köra ikapp tusentals steg och låsa sidan. (Task 10)
5. **Spelarens nation utslagen, och strider med tre eller fler nationer på samma plats**: inget får krascha, spelaren ser "Du är utslagen" och kan titta vidare. (Task 6, 8, 11)

---

## Filstruktur

```
index.html
package.json, tsconfig.json, vite.config.ts
src/sim/types.ts      alla datatyper
src/sim/balance.ts    alla tal
src/sim/rng.ts        frösatt slump
src/sim/names.ts      namn på provinser och nationer
src/sim/mapgen.ts     provinser, grannar, terräng
src/sim/setup.ts      createGame: nationer, områden, startarméer
src/sim/path.ts       kortaste väg
src/sim/orders.ts     applyOrder
src/sim/movement.ts   marsch längs vägar
src/sim/combat.ts     strider
src/sim/conquest.ts   erövring, utslagning, seger, dygnsproduktion
src/sim/step.ts       ett steg: anropar delarna i fast ordning
src/sim/view.ts       viewFor
src/sim/index.ts      det som exporteras utåt
src/ai/simpleAi.ts    decideOrders
src/app/loop.ts       GameLoop: klocka, orderkö, AI-anrop
src/app/save.ts       serialize, deserialize, localStorage
src/ui/main.ts        start, nytt spel-dialog, koppling
src/ui/mapView.ts     SVG-karta, zoom, panorering, klick
src/ui/panels.ts      toppfält, sidopanel, händelselogg
src/ui/style.css
tests/sim/*.test.ts, tests/ai/*.test.ts, tests/app/*.test.ts
```

---

### Task 1: Projektgrund, typer, balans, slump

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`
- Create: `src/sim/types.ts`, `src/sim/balance.ts`, `src/sim/rng.ts`
- Test: `tests/sim/rng.test.ts`

**Interfaces:**
- Produces (`types.ts`):

```ts
export type NationId = number; export type ProvinceId = number; export type ArmyId = number;
export type Terrain = 'plain' | 'forest' | 'mountain' | 'coast';
export type UnitType = 'infantry';
export interface Edge { to: ProvinceId; km: number }
export interface Province {
  id: ProvinceId; name: string;
  center: [number, number]; polygon: [number, number][];   // km, heltal
  neighbors: Edge[]; terrain: Terrain;
  owner: NationId; morale: number;                          // 0–100
}
export interface Nation { id: NationId; name: string; color: string; capital: ProvinceId; isHuman: boolean; alive: boolean }
export interface Army {
  id: ArmyId; owner: NationId;
  hp: Record<UnitType, number>;       // total hp per enhetstyp
  at: ProvinceId;                     // provinsen den står i eller senast lämnade
  path: ProvinceId[];                 // återstående provinser; tom = står stilla i `at`
  progressM: number;                  // meter avverkade mot path[0]
  inBattle: boolean;
}
export type GameEvent =
  | { tick: number; type: 'arrived'; nation: NationId; army: ArmyId; province: ProvinceId }
  | { tick: number; type: 'battle'; nations: NationId[]; province: ProvinceId }
  | { tick: number; type: 'armyDestroyed'; nation: NationId; province: ProvinceId }
  | { tick: number; type: 'conquered'; nation: NationId; from: NationId; province: ProvinceId }
  | { tick: number; type: 'eliminated'; nation: NationId }
  | { tick: number; type: 'victory'; nation: NationId };
export interface GameState {
  version: 1; seed: number; rng: number; tick: number;
  width: number; height: number;       // km
  provinces: Province[]; nations: Nation[]; armies: Army[];
  nextArmyId: number; events: GameEvent[]; winner: NationId | null;
}
export type Order =
  | { type: 'move'; nation: NationId; army: ArmyId; to: ProvinceId }
  | { type: 'halt'; nation: NationId; army: ArmyId }
  | { type: 'merge'; nation: NationId; army: ArmyId; into: ArmyId }
  | { type: 'split'; nation: NationId; army: ArmyId; units: number };
export type OrderResult = { ok: true } | { ok: false; reason: string };
```

- Produces (`balance.ts`), exakta värden:

```ts
export const STEPS_PER_HOUR = 6, STEPS_PER_DAY = 144;
export const UNIT_HP = 10;
export const SPEED_M_PER_STEP: Record<UnitType, number> = { infantry: 667 };   // 4 km/h
export const ATTACK_PER_UNIT: Record<UnitType, number> = { infantry: 2 };      // hp skada per enhet och stridsomgång
export const DAMAGE_ROLL_MIN = 80, DAMAGE_ROLL_MAX = 120;                       // procent
export const TERRAIN_DEFENSE: Record<Terrain, number> = { plain: 0, coast: 0, forest: 25, mountain: 50 }; // % mindre skada för ägaren
export const START_UNITS = 5, START_MORALE = 80;
export const CONQUERED_MORALE = 25, MORALE_PER_DAY = 5, MORALE_CAP = 80;
export const CAPITAL_UNITS_PER_DAY = 1;
export const VICTORY_PERCENT = 60;
export const MAX_EVENTS = 200;
export const PROVINCE_SPACING_KM = 60;
```

- Produces (`rng.ts`): `nextU32(s: { rng: number }): number` (mulberry32, flyttar fram `s.rng`), `randInt(s: { rng: number }, min: number, max: number): number` (inklusive båda).
- Produces: `unitCount(army: Army): number` i `types.ts` = summan av `Math.ceil(hp[t] / UNIT_HP)`.

- [ ] **Step 1:** Skapa projektet: `npm init -y`, installera `typescript vite vitest d3-delaunay @types/d3-delaunay`. `tsconfig.json` med `strict: true`, `noUncheckedIndexedAccess: false`, `target: ES2022`, `moduleResolution: bundler`. Skript: `dev` = `vite`, `build` = `tsc --noEmit && vite build`, `test` = `vitest run`. `.gitignore`: `node_modules`, `dist`. `index.html` med `<div id="app">` och `<script type="module" src="/src/ui/main.ts">`.
- [ ] **Step 2:** Skriv `types.ts` och `balance.ts` exakt enligt ovan.
- [ ] **Step 3: Skriv fallerande test** `tests/sim/rng.test.ts`:

```ts
test('same seed gives same sequence', () => {
  const a = { rng: 42 }, b = { rng: 42 };
  expect([nextU32(a), nextU32(a), nextU32(a)]).toEqual([nextU32(b), nextU32(b), nextU32(b)]);
});
test('randInt stays in range and hits both ends', () => {
  const s = { rng: 1 }; const seen = new Set<number>();
  for (let i = 0; i < 500; i++) { const v = randInt(s, 3, 6); expect(v).toBeGreaterThanOrEqual(3); expect(v).toBeLessThanOrEqual(6); seen.add(v); }
  expect(seen.size).toBe(4);
});
test('state is a uint32 after each call', () => { const s = { rng: 7 }; nextU32(s); expect(Number.isInteger(s.rng) && s.rng >= 0 && s.rng < 2 ** 32).toBe(true); });
```

- [ ] **Step 4:** Kör `npx vitest run tests/sim/rng.test.ts`. Förväntat: FAIL, `nextU32` finns inte.
- [ ] **Step 5:** Implementera `rng.ts`.
- [ ] **Step 6:** Kör testet igen. Förväntat: PASS. Kör `npx tsc --noEmit`. Förväntat: inga fel.
- [ ] **Step 7:** Commit: `git add -A && git commit -m "Scaffold project, core types, balance and seeded rng"`

---

### Task 2: Kartgenerering

**Files:**
- Create: `src/sim/names.ts`, `src/sim/mapgen.ts`
- Test: `tests/sim/mapgen.test.ts`

**Interfaces:**
- Consumes: `nextU32`, `randInt`, `Province`, `PROVINCE_SPACING_KM`.
- Produces: `makeNames(s: { rng: number }, count: number): string[]` (unika, påhittade, svenskklingande namn satta ihop av förled och efterled, t.ex. "Västmark", "Gråvik"; minst 40 förled × 25 efterled).
- Produces: `generateMap(s: { rng: number }, provinceCount: number): { width: number; height: number; provinces: Province[] }`. Provinserna har `owner: -1` och `morale: START_MORALE`.

Metod (bestämd):
- `width = round(sqrt(n * 1.5)) * PROVINCE_SPACING_KM`, `height = round(sqrt(n / 1.5)) * PROVINCE_SPACING_KM`.
- Slumpa `n` punkter med `randInt`, kör 2 varv Lloyd-relaxering med `d3-delaunay`, klipp Voronoi mot rektangeln.
- `neighbors` = celler som delar en Voronoi-kant (`voronoi.neighbors(i)`), sorterade efter `to`. `km` = avrundat avstånd mellan mittpunkter, minst 1.
- Avrunda `center` och `polygon` till heltal.
- Terräng: celler som rör kartkanten är `coast`. Övriga: `randInt(s, 1, 100)`, 1–50 `plain`, 51–80 `forest`, 81–100 `mountain`.

- [ ] **Step 1: Skriv fallerande test:**

```ts
const gen = (seed: number, n: number) => generateMap({ rng: seed }, n);
test.each([42, 600])('%i provinces: right count, unique ids and names', (n) => {
  const m = gen(1, n);
  expect(m.provinces.length).toBe(n);
  expect(m.provinces.map(p => p.id)).toEqual([...Array(n).keys()]);
  expect(new Set(m.provinces.map(p => p.name)).size).toBe(n);
});
test.each([42, 600])('%i provinces: neighbor graph is symmetric and connected', (n) => {
  const m = gen(1, n);
  for (const p of m.provinces) for (const e of p.neighbors) {
    expect(m.provinces[e.to].neighbors.find(b => b.to === p.id)?.km).toBe(e.km);
    expect(e.km).toBeGreaterThan(0);
  }
  // BFS from 0 reaches all
  const seen = new Set([0]); const q = [0];
  while (q.length) for (const e of m.provinces[q.pop()!].neighbors) if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to); }
  expect(seen.size).toBe(n);
});
test('same seed gives identical map, different seed differs', () => {
  expect(JSON.stringify(gen(5, 42))).toBe(JSON.stringify(gen(5, 42)));
  expect(JSON.stringify(gen(5, 42))).not.toBe(JSON.stringify(gen(6, 42)));
});
test('all coordinates are integers inside the map', () => {
  const m = gen(3, 42);
  for (const p of m.provinces) for (const [x, y] of [p.center, ...p.polygon]) {
    expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
    expect(x >= 0 && x <= m.width && y >= 0 && y <= m.height).toBe(true);
  }
});
test('600 provinces generate in under 2 seconds', () => { const t = performance.now(); gen(1, 600); expect(performance.now() - t).toBeLessThan(2000); });
```

- [ ] **Step 2:** Kör `npx vitest run tests/sim/mapgen.test.ts`. Förväntat: FAIL.
- [ ] **Step 3:** Implementera `names.ts` och `mapgen.ts` enligt metoden ovan.
- [ ] **Step 4:** Kör testet. Förväntat: PASS.
- [ ] **Step 5:** Commit: `git commit -am "Add seeded map generator"` (lägg till nya filer först).

---

### Task 3: Nytt spel

**Files:**
- Create: `src/sim/setup.ts`
- Test: `tests/sim/setup.test.ts`

**Interfaces:**
- Consumes: `generateMap`, `makeNames`, typer, balans.
- Produces: `createGame(opts: { seed: number; nations: number; provincesPerNation?: number; humanNation?: NationId | null }): GameState`. Förval `provincesPerNation = 7`, `humanNation = 0`. Kastar `Error` om `nations < 2`, `nations > 100` eller `provincesPerNation < 2`.

Metod (bestämd):
- `rng` startar på `seed >>> 0`. Karta med `nations * provincesPerNation` provinser.
- Huvudstäder: första = provinsen närmast (0, 0). Sedan upprepat den provins som har störst minsta avstånd till redan valda (lägst id vid lika).
- Områden: nationerna turas om i id-ordning att ta den lediga grannprovins till sitt område som ligger närmast huvudstaden (lägst id vid lika), tills ingen ledig finns. En nation utan lediga grannar står över.
- Varje nation: namn från `makeNames`, färg `hsl(${round(id * 360 / nations)} 55% ${id % 2 ? 45 : 60}%)`, `alive: true`.
- En armé per huvudstad med `hp.infantry = START_UNITS * UNIT_HP`.
- `tick: 0`, `events: []`, `winner: null`, `version: 1`.

- [ ] **Step 1: Skriv fallerande test:**

```ts
test.each([[6, 7], [100, 6]])('%i nations x %i: every province owned, territories connected', (n, ppn) => {
  const g = createGame({ seed: 1, nations: n, provincesPerNation: ppn });
  expect(g.provinces.every(p => p.owner >= 0 && p.owner < n)).toBe(true);
  for (const nat of g.nations) {
    const mine = g.provinces.filter(p => p.owner === nat.id);
    expect(mine.length).toBeGreaterThanOrEqual(1);
    expect(g.provinces[nat.capital].owner).toBe(nat.id);
    // flood fill from capital through own provinces reaches all of them
    const seen = new Set([nat.capital]); const q = [nat.capital];
    while (q.length) for (const e of g.provinces[q.pop()!].neighbors)
      if (g.provinces[e.to].owner === nat.id && !seen.has(e.to)) { seen.add(e.to); q.push(e.to); }
    expect(seen.size).toBe(mine.length);
  }
});
test('each nation starts with one army of 5 units standing in its capital', () => {
  const g = createGame({ seed: 1, nations: 6 });
  expect(g.armies.length).toBe(6);
  for (const a of g.armies) { expect(a.at).toBe(g.nations[a.owner].capital); expect(unitCount(a)).toBe(5); expect(a.path).toEqual([]); }
});
test('only the chosen nation is human; null means none', () => {
  expect(createGame({ seed: 1, nations: 6 }).nations.filter(n => n.isHuman).map(n => n.id)).toEqual([0]);
  expect(createGame({ seed: 1, nations: 6, humanNation: null }).nations.some(n => n.isHuman)).toBe(false);
});
test('state survives a JSON round trip unchanged', () => { const g = createGame({ seed: 9, nations: 6 }); expect(JSON.parse(JSON.stringify(g))).toEqual(g); });
test('rejects bad sizes', () => { for (const n of [1, 101]) expect(() => createGame({ seed: 1, nations: n })).toThrow(); });
```

- [ ] **Step 2:** Kör `npx vitest run tests/sim/setup.test.ts`. Förväntat: FAIL.
- [ ] **Step 3:** Implementera `setup.ts`.
- [ ] **Step 4:** Kör testet. Förväntat: PASS.
- [ ] **Step 5:** Commit: `"Add createGame with nation placement"`.

---

### Task 4: Väg och order

**Files:**
- Create: `src/sim/path.ts`, `src/sim/orders.ts`
- Test: `tests/sim/orders.test.ts`

**Interfaces:**
- Produces: `findPath(provinces: Province[], from: ProvinceId, to: ProvinceId): ProvinceId[] | null`. Dijkstra på `km`, lägst id vid lika. Returnerar provinserna efter `from` fram till och med `to`; `[]` om `from === to`.
- Produces: `applyOrder(state: GameState, order: Order): OrderResult`.

Regler (bestämda):
- Avvisa med skäl och lämna tillståndet orört när: spelet har en vinnare; nationen saknas eller är död; armén saknas eller ägs av någon annan; armén är `inBattle`; fält saknas eller har fel typ (`Number.isInteger` krävs för alla id och `units`).
- `move`: `to` måste finnas. Armé som står stilla: `path = findPath(at, to)`; avvisa om tom eller `null`. Armé på marsch: går klart till `path[0]` och får sedan `path = [path[0], ...findPath(path[0], to)]`.
- `halt`: armé på marsch får `path = [path[0]]`. Stillastående: ok, ingen ändring.
- `merge`: båda arméerna samma ägare, båda stillastående i samma provins, olika id, ingen `inBattle`. `into` får hp, `army` tas bort.
- `split`: armén stillastående, `1 <= units < unitCount(army)`. Ny armé med `units * UNIT_HP` hp, id från `nextArmyId++`, samma provins.

- [ ] **Step 1: Skriv fallerande test.** Bygg en hjälpfunktion `tiny()` som ger ett `GameState` med fyra provinser på rad 0–1–2–3 (30 km mellan varje), nation 0 äger 0–1, nation 1 äger 2–3, en armé per nation (id 0 i provins 0, id 1 i provins 3, 5 enheter var). Lägg den i `tests/sim/helpers.ts`; senare tester använder den.

```ts
test('findPath returns provinces after start', () => { expect(findPath(tiny().provinces, 0, 3)).toEqual([1, 2, 3]); expect(findPath(tiny().provinces, 2, 2)).toEqual([]); });
test('move sets path', () => { const g = tiny(); expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 })).toEqual({ ok: true }); expect(g.armies[0].path).toEqual([1, 2]); });
test('split then merge restores the army', () => {
  const g = tiny();
  expect(applyOrder(g, { type: 'split', nation: 0, army: 0, units: 2 }).ok).toBe(true);
  expect(g.armies.filter(a => a.owner === 0).map(unitCount).sort()).toEqual([2, 3]);
  const fresh = g.armies.find(a => a.owner === 0 && a.id !== 0)!;
  expect(applyOrder(g, { type: 'merge', nation: 0, army: fresh.id, into: 0 }).ok).toBe(true);
  expect(unitCount(g.armies.find(a => a.id === 0)!)).toBe(5);
});
test.each<[string, any]>([
  ['unknown army', { type: 'move', nation: 0, army: 99, to: 1 }],
  ['someone else\'s army', { type: 'move', nation: 0, army: 1, to: 1 }],
  ['unknown target', { type: 'move', nation: 0, army: 0, to: 99 }],
  ['target is current province', { type: 'move', nation: 0, army: 0, to: 0 }],
  ['NaN target', { type: 'move', nation: 0, army: 0, to: NaN }],
  ['split zero', { type: 'split', nation: 0, army: 0, units: 0 }],
  ['split all', { type: 'split', nation: 0, army: 0, units: 5 }],
  ['split fraction', { type: 'split', nation: 0, army: 0, units: 1.5 }],
  ['merge into self', { type: 'merge', nation: 0, army: 0, into: 0 }],
  ['unknown order type', { type: 'nuke', nation: 0 }],
])('rejects %s and leaves state untouched', (_n, order) => {
  const g = tiny(); const before = JSON.stringify(g);
  const r = applyOrder(g, order); expect(r.ok).toBe(false); expect(JSON.stringify(g)).toBe(before);
});
test('rejects orders for an army in battle and after victory', () => {
  const g = tiny(); g.armies[0].inBattle = true; expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 }).ok).toBe(false);
  const h = tiny(); h.winner = 1; expect(applyOrder(h, { type: 'move', nation: 0, army: 0, to: 1 }).ok).toBe(false);
});
```

- [ ] **Step 2:** Kör `npx vitest run tests/sim/orders.test.ts`. Förväntat: FAIL.
- [ ] **Step 3:** Implementera `path.ts` och `orders.ts`.
- [ ] **Step 4:** Kör testet. Förväntat: PASS.
- [ ] **Step 5:** Commit: `"Add pathfinding and order validation"`.

---

### Task 5: Steg och marsch

**Files:**
- Create: `src/sim/movement.ts`, `src/sim/step.ts`
- Test: `tests/sim/movement.test.ts`

**Interfaces:**
- Produces: `moveArmies(state: GameState): void`, `pushEvent(state: GameState, e: GameEvent): void` (behåller de senaste `MAX_EVENTS`), `step(state: GameState): void`.
- `step` gör i denna ordning: om `winner !== null` returnera; `moveArmies`; `tick += 1`. Task 6 och 7 lägger till anrop efter `moveArmies`.

Regler (bestämda):
- Arméer behandlas i id-ordning. `inBattle`-arméer och arméer med tom `path` rör sig inte.
- Fart = lägsta `SPEED_M_PER_STEP` bland arméns enhetstyper med hp > 0.
- `progressM += fart`. När `progressM >= km * 1000` för sträckan `at → path[0]`: `at = path.shift()`, `progressM = 0` (överskott kastas), händelse `arrived` bara när `path` blev tom.

- [ ] **Step 1: Skriv fallerande test** (använder `tiny()`, 30 km = 30000 m, 667 m/steg ger ankomst i steg 45):

```ts
test('army covers 30 km in 45 steps and reports arrival', () => {
  const g = tiny(); applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  for (let i = 0; i < 44; i++) step(g);
  expect(g.armies[0].at).toBe(0);
  step(g);
  expect(g.armies[0]).toMatchObject({ at: 1, path: [], progressM: 0 });
  expect(g.events.at(-1)).toMatchObject({ type: 'arrived', army: 0, province: 1 });
  expect(g.tick).toBe(45);
});
test('halt on the march stops at the next province', () => {
  const g = tiny(); g.provinces[2].owner = 0; g.armies.pop();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 }); step(g);
  applyOrder(g, { type: 'halt', nation: 0, army: 0 });
  for (let i = 0; i < 200; i++) step(g);
  expect(g.armies[0].at).toBe(1);
});
test('redirect on the march finishes the current leg first', () => {
  const g = tiny(); applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 }); step(g);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 0 });
  expect(g.armies[0].path).toEqual([1, 0]);
});
test('events are capped at MAX_EVENTS', () => { const g = tiny(); for (let i = 0; i < 300; i++) pushEvent(g, { tick: i, type: 'eliminated', nation: 0 }); expect(g.events.length).toBe(MAX_EVENTS); expect(g.events[0].tick).toBe(100); });
test('step does nothing once there is a winner', () => { const g = tiny(); g.winner = 0; step(g); expect(g.tick).toBe(0); });
```

- [ ] **Step 2:** Kör `npx vitest run tests/sim/movement.test.ts`. Förväntat: FAIL.
- [ ] **Step 3:** Implementera `movement.ts` och `step.ts`.
- [ ] **Step 4:** Kör testet. Förväntat: PASS.
- [ ] **Step 5:** Commit: `"Add step loop and army movement"`.

---

### Task 6: Strid

**Files:**
- Create: `src/sim/combat.ts`
- Modify: `src/sim/step.ts` (anropa `resolveCombat` efter `moveArmies`)
- Test: `tests/sim/combat.test.ts`

**Interfaces:**
- Produces: `resolveCombat(state: GameState): void`.

Regler (bestämda). I etapp 1 är alla nationer i krig med alla.
- **Plats i provins:** stillastående arméer (`path` tom) i samma provins.
- **Plats på väg:** två arméer på samma sträcka i motsatt riktning (A: `at = x, path[0] = y`; B: `at = y, path[0] = x`) har mötts när `A.progressM + B.progressM >= km * 1000`. Arméer i samma riktning möts inte.
- Varje steg: sätt `inBattle = true` för arméer på en plats där minst två nationer finns, annars `false`. Första steget en plats får strid: händelse `battle` (`province` = provinsen, eller `at` för armén med lägst id vid vägstrid).
- En armé som anländer till en provins där en fientlig armé står stannar där: `path = []`.
- **Stridsomgång** när `tick % STEPS_PER_HOUR === 0`, platser i stigande ordning (provinser efter id, sedan vägar efter lägsta provins-id-par), nationer i id-ordning:
  - Nationens styrka = summan av `unitCount * ATTACK_PER_UNIT` för dess arméer på platsen.
  - Om platsen är en provins och nationen äger den: styrkan multipliceras med `(50 + morale / 2) / 100`.
  - Skada = `floor(styrka * randInt(state, DAMAGE_ROLL_MIN, DAMAGE_ROLL_MAX) / 100)`, delad lika (`floor`) mellan de fientliga nationerna på platsen.
  - En nation som äger provinsen tar `TERRAIN_DEFENSE[terrain]` procent mindre skada (`floor`).
  - All skada räknas ut på hp från omgångens början och dras sedan av samtidigt. Inom en nation dras skadan från arméerna i id-ordning tills den är slut.
  - Armé med 0 hp tas bort, händelse `armyDestroyed`.

- [ ] **Step 1: Skriv fallerande test.** Lägg `place(g, armyId, province)` i `helpers.ts` (ställer en armé stilla i en provins).

```ts
test('equal armies on neutral ground both take damage each hour and one side eventually dies', () => {
  const g = tiny(); g.provinces[1].terrain = 'plain'; g.provinces[1].owner = 2 as any; // owned by neither
  place(g, 0, 1); place(g, 1, 1);
  step(g); expect(g.armies.every(a => a.inBattle)).toBe(true);
  expect(g.events.some(e => e.type === 'battle')).toBe(true);
  for (let i = 0; i < 6; i++) step(g);
  expect(g.armies.every(a => a.hp.infantry < 50)).toBe(true);
  for (let i = 0; i < 2000 && g.armies.length === 2; i++) step(g);
  expect(g.armies.length).toBeLessThan(2);
  expect(g.events.some(e => e.type === 'armyDestroyed')).toBe(true);
});
test('mountain owner takes about half damage', () => {
  const g = tiny(); g.provinces[1].terrain = 'mountain'; g.provinces[1].morale = 100; // owner 0
  place(g, 0, 1); place(g, 1, 1);
  for (let i = 0; i < 7; i++) step(g);
  const [def, att] = [g.armies.find(a => a.owner === 0)!, g.armies.find(a => a.owner === 1)!];
  expect(50 - def.hp.infantry).toBeLessThan(50 - att.hp.infantry);
});
test('armies marching toward each other on the same road stop and fight', () => {
  const g = tiny(); place(g, 0, 1); place(g, 1, 2);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 }); applyOrder(g, { type: 'move', nation: 1, army: 1, to: 1 });
  for (let i = 0; i < 30; i++) step(g);
  expect(g.armies.every(a => a.inBattle)).toBe(true);
  expect(g.armies[0].at).toBe(1); expect(g.armies[1].at).toBe(2);
});
test('arriving in a province with an enemy army stops the march', () => {
  const g = tiny(); place(g, 1, 1); applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
  for (let i = 0; i < 46; i++) step(g);
  expect(g.armies.find(a => a.id === 0)).toMatchObject({ at: 1, path: [], inBattle: true });
});
test('three nations in one province: nobody crashes, damage is shared', () => {
  const g = tiny(); g.nations.push({ ...g.nations[1], id: 2, name: 'Tredje' });
  g.armies.push({ id: 2, owner: 2, hp: { infantry: 50 }, at: 1, path: [], progressM: 0, inBattle: false }); g.nextArmyId = 3;
  place(g, 0, 1); place(g, 1, 1);
  for (let i = 0; i < 7; i++) step(g);
  expect(g.armies.every(a => a.hp.infantry < 50 && a.hp.infantry > 0)).toBe(true);
});
test('battle ends: survivor is released', () => {
  const g = tiny(); place(g, 0, 1); place(g, 1, 1); g.armies[1].hp.infantry = 1;
  for (let i = 0; i < 8; i++) step(g);
  expect(g.armies.length).toBe(1); expect(g.armies[0].inBattle).toBe(false);
});
```

- [ ] **Step 2:** Kör `npx vitest run tests/sim/combat.test.ts`. Förväntat: FAIL.
- [ ] **Step 3:** Implementera `combat.ts` och koppla in i `step.ts`.
- [ ] **Step 4:** Kör `npx vitest run`. Förväntat: alla PASS.
- [ ] **Step 5:** Commit: `"Add province and road combat"`.

---

### Task 7: Erövring, dygn, utslagning, seger

**Files:**
- Create: `src/sim/conquest.ts`, `src/sim/index.ts`
- Modify: `src/sim/step.ts`
- Test: `tests/sim/conquest.test.ts`, `tests/sim/determinism.test.ts`

**Interfaces:**
- Produces: `resolveConquest(state: GameState): void`, `dailyUpdate(state: GameState): void`.
- Slutlig ordning i `step`: vinnarkontroll → `moveArmies` → `resolveCombat` → `resolveConquest` → `tick += 1` → om `tick % STEPS_PER_DAY === 0`: `dailyUpdate`.
- `index.ts` exporterar: alla typer, `createGame`, `applyOrder`, `step`, `findPath`, `unitCount`, balanskonstanterna. (`viewFor` läggs till i Task 8.)

Regler (bestämda):
- **Erövring:** en stillastående armé som inte är `inBattle` i en provins som ägs av en annan nation tar över den: `owner` = arméns ägare, `morale = CONQUERED_MORALE`, händelse `conquered`.
- **Flyttad huvudstad:** en nation som förlorar sin huvudstad men har provinser kvar får som ny huvudstad den provins den äger med högst moral (lägst id vid lika).
- **Utslagning:** en nation utan provinser får `alive = false`, dess arméer tas bort, händelse `eliminated`.
- **Seger:** en nation som äger minst `ceil(provinser * VICTORY_PERCENT / 100)` provinser sätts som `winner`, händelse `victory`. Kontrolleras efter erövring varje steg.
- **Dygn:** varje levande nation får `CAPITAL_UNITS_PER_DAY * UNIT_HP` hp i huvudstaden: läggs på nationens stillastående armé där med lägst id om den inte är `inBattle`, annars skapas en ny armé. Ingen förstärkning om en fientlig armé står i huvudstaden. Varje provins med `morale < MORALE_CAP` får `+MORALE_PER_DAY`, högst `MORALE_CAP`.

- [ ] **Step 1: Skriv fallerande test:**

```ts
test('army standing alone in an enemy province takes it', () => {
  const g = tiny(); g.armies = g.armies.filter(a => a.id === 0); place(g, 0, 2);
  step(g);
  expect(g.provinces[2]).toMatchObject({ owner: 0, morale: CONQUERED_MORALE });
  expect(g.events.at(-1)).toMatchObject({ type: 'conquered', nation: 0, from: 1, province: 2 });
});
test('no conquest while a defender is fighting', () => { const g = tiny(); place(g, 0, 2); place(g, 1, 2); step(g); expect(g.provinces[2].owner).toBe(1); });
test('losing the capital moves it; losing everything eliminates the nation and removes its armies', () => {
  const g = tiny(); g.nations[1].capital = 3; place(g, 1, 2); g.armies[1].hp.infantry = 0; g.armies = g.armies.filter(a => a.id === 0);
  place(g, 0, 3); step(g);
  expect(g.nations[1]).toMatchObject({ capital: 2, alive: true });
});
test('owning 60 percent wins and freezes the game', () => {
  const g = tiny(); g.armies = g.armies.filter(a => a.id === 0); place(g, 0, 2); step(g); // 3 of 4 provinces
  expect(g.winner).toBe(0); expect(g.events.at(-1)).toMatchObject({ type: 'victory', nation: 0 });
  const t = g.tick; step(g); expect(g.tick).toBe(t);
});
test('each capital gains one unit per day and morale recovers', () => {
  const g = tiny(); g.provinces[1].morale = 25;
  for (let i = 0; i < STEPS_PER_DAY; i++) step(g);
  expect(g.armies.map(unitCount)).toEqual([6, 6]); expect(g.provinces[1].morale).toBe(30);
});
```

`determinism.test.ts`:

```ts
function run(seed: number) {
  const g = createGame({ seed, nations: 6, humanNation: null });
  for (let t = 0; t < 2000; t++) {
    if (t % 50 === 0) for (const a of [...g.armies]) { // scripted orders, no AI yet
      const nb = g.provinces[a.at].neighbors; applyOrder(g, { type: 'move', nation: a.owner, army: a.id, to: nb[(t / 50 + a.id) % nb.length].to });
    }
    step(g);
  }
  return JSON.stringify(g);
}
test('same seed and same orders give identical state after 2000 steps', () => { expect(run(7)).toBe(run(7)); });
test('different seeds diverge', () => { expect(run(7)).not.toBe(run(8)); });
test('sim and ai sources use no forbidden globals', () => {
  // read every .ts under src/sim and src/ai; none may match /Math\.random|Date\.|\bwindow\b|\bdocument\b|localStorage/
});
```

- [ ] **Step 2:** Kör `npx vitest run tests/sim/conquest.test.ts tests/sim/determinism.test.ts`. Förväntat: FAIL.
- [ ] **Step 3:** Implementera `conquest.ts`, `index.ts`, uppdatera `step.ts`.
- [ ] **Step 4:** Kör `npx vitest run`. Förväntat: alla PASS.
- [ ] **Step 5:** Commit: `"Add conquest, daily update, elimination and victory"`.

---

### Task 8: Vy per nation

**Files:**
- Create: `src/sim/view.ts`
- Modify: `src/sim/index.ts`
- Test: `tests/sim/view.test.ts`

**Interfaces:**
- Produces:

```ts
export interface ProvinceView extends Omit<Province, 'morale'> { morale: number | null; visible: boolean }
export interface ArmyView { id: ArmyId; owner: NationId; units: number; at: ProvinceId; path: ProvinceId[]; progressM: number; inBattle: boolean }
export interface NationSummary { id: NationId; name: string; color: string; capital: ProvinceId; alive: boolean; isHuman: boolean; provinces: number }
export interface NationView {
  tick: number; me: NationId; width: number; height: number; winner: NationId | null;
  nations: NationSummary[]; provinces: ProvinceView[]; armies: ArmyView[]; events: GameEvent[];
}
export function viewFor(state: GameState, nation: NationId): NationView;
```

Regler (bestämda):
- Synlig provins = egen, granne till egen, eller en där en egen armé står eller är på väg till/från (`at` och `path[0]`).
- Alla provinsers form, namn, terräng och ägare syns alltid. `morale` är `null` i osynliga provinser.
- Egna arméer syns alltid, med hela `path`. Andras arméer syns om `at` eller `path[0]` är en synlig provins, och då med `path` avkortad till högst första elementet.
- Händelser: de där nationen själv ingår (`nation`, `from`, `nations`) eller där `province` är synlig, samt alla `eliminated` och `victory`.
- En utslagen eller okänd nation får en giltig vy (inga egna provinser, bara det som är allmänt känt). Kastar aldrig.
- Vyn är en kopia: ändringar i den påverkar inte `state`.

- [ ] **Step 1: Skriv fallerande test:**

```ts
test('sees own and adjacent provinces, not distant ones', () => {
  const v = viewFor(tiny(), 0);
  expect(v.provinces.map(p => p.visible)).toEqual([true, true, true, false]);
  expect(v.provinces[3].morale).toBeNull(); expect(v.provinces[3].owner).toBe(1);
});
test('hides enemy armies outside visible provinces and shows them inside', () => {
  const g = tiny(); expect(viewFor(g, 0).armies.map(a => a.id)).toEqual([0]);
  place(g, 1, 2); expect(viewFor(g, 0).armies.map(a => a.id)).toEqual([0, 1]);
});
test('enemy path is cut to the next province', () => {
  const g = tiny(); place(g, 1, 2); g.armies[1].path = [1, 0];
  expect(viewFor(g, 0).armies.find(a => a.id === 1)!.path).toEqual([1]);
});
test('view is a copy', () => { const g = tiny(); const v = viewFor(g, 0); v.provinces[0].owner = 1; v.armies[0].units = 99; expect(g.provinces[0].owner).toBe(0); });
test('eliminated or unknown nation still gets a view', () => {
  const g = tiny(); g.nations[1].alive = false; g.provinces[2].owner = 0; g.provinces[3].owner = 0; g.armies.pop();
  expect(viewFor(g, 1).armies).toEqual([]); expect(() => viewFor(g, 99)).not.toThrow();
});
```

- [ ] **Step 2:** Kör `npx vitest run tests/sim/view.test.ts`. Förväntat: FAIL.
- [ ] **Step 3:** Implementera `view.ts`, exportera från `index.ts`.
- [ ] **Step 4:** Kör testet. Förväntat: PASS.
- [ ] **Step 5:** Commit: `"Add per-nation view with fog of war"`.

---

### Task 9: Datormotståndare

**Files:**
- Create: `src/ai/simpleAi.ts`
- Test: `tests/ai/simpleAi.test.ts`

**Interfaces:**
- Consumes: `NationView`, `Order`, `findPath`.
- Produces: `decideOrders(view: NationView): Order[]`. Ren funktion utan slump. Tom lista för en utslagen nation.
- Produces: `export const AI_GARRISON = 3, AI_FIELD_ARMY_MIN = 4, AI_ODDS_PERCENT = 150;`

Beteende (ramen är bestämd, avvägningar inom den är byggarens):
- Huvudstadens armé behåller minst `AI_GARRISON` enheter. När den har `AI_GARRISON + AI_FIELD_ARMY_MIN` eller fler delas överskottet av till en fältarmé.
- Flera egna stillastående fältarméer i samma provins slås ihop.
- En stillastående fältarmé anfaller den fientliga grannprovins som har minst synligt försvar, om egna enheter × 100 ≥ försvarets enheter × `AI_ODDS_PERCENT` (inget synligt försvar = anfall). Lägst id vid lika.
- Finns ingen fientlig granne går armén mot närmaste fientliga provins.
- Står en fientlig armé i eller intill huvudstaden med fler enheter än garnisonen går närmaste fältarmé hem.
- Ger aldrig order till arméer som är `inBattle` eller redan på marsch.

- [ ] **Step 1: Skriv fallerande test:**

```ts
test('every order the AI gives is accepted by the sim', () => {
  const g = createGame({ seed: 3, nations: 6, humanNation: null });
  for (let t = 0; t < 3000 && g.winner === null; t++) {
    if (t % 36 === 0) for (const n of g.nations) if (n.alive)
      for (const o of decideOrders(viewFor(g, n.id))) expect(applyOrder(g, o)).toEqual({ ok: true });
    step(g);
  }
});
test('AI nations expand: provinces change hands within 20 game days', () => {
  const g = createGame({ seed: 3, nations: 6, humanNation: null }); runWithAi(g, 20 * STEPS_PER_DAY);
  expect(g.events.some(e => e.type === 'conquered') || g.winner !== null).toBe(true);
});
test('a game between AIs ends with a winner within 400 game days', () => {
  const g = createGame({ seed: 3, nations: 4, provincesPerNation: 5, humanNation: null }); runWithAi(g, 400 * STEPS_PER_DAY);
  expect(g.winner).not.toBeNull();
});
test('capital keeps its garrison', () => {
  const g = createGame({ seed: 3, nations: 6, humanNation: null }); runWithAi(g, 10 * STEPS_PER_DAY);
  for (const n of g.nations) if (n.alive && g.provinces[n.capital].owner === n.id && !g.armies.some(a => a.at === n.capital && a.owner !== n.id))
    expect(g.armies.filter(a => a.owner === n.id && a.at === n.capital && a.path.length === 0).reduce((s, a) => s + unitCount(a), 0)).toBeGreaterThanOrEqual(AI_GARRISON);
});
test('deterministic: same view gives same orders', () => { const v = viewFor(createGame({ seed: 3, nations: 6 }), 1); expect(decideOrders(v)).toEqual(decideOrders(v)); });
test('eliminated nation gets no orders', () => { const g = tiny(); g.nations[1].alive = false; g.armies.pop(); g.provinces[2].owner = g.provinces[3].owner = 0; expect(decideOrders(viewFor(g, 1))).toEqual([]); });
test('100 nations: setup plus 1000 steps with AI for everyone runs in under 10 seconds', () => {
  const t = performance.now(); const g = createGame({ seed: 1, nations: 100, provincesPerNation: 6, humanNation: null }); runWithAi(g, 1000);
  expect(performance.now() - t).toBeLessThan(10_000);
});
```

`runWithAi(g, steps)` i `tests/sim/helpers.ts`: var 36:e steg får varje levande nation `decideOrders`, order läggs med `applyOrder`, sedan `step`. Avbryter vid vinnare.

- [ ] **Step 2:** Kör `npx vitest run tests/ai`. Förväntat: FAIL.
- [ ] **Step 3:** Implementera `simpleAi.ts`. Om segertestet inte går igenom: justera AI-konstanterna, inte `balance.ts`.
- [ ] **Step 4:** Kör `npx vitest run`. Förväntat: alla PASS.
- [ ] **Step 5:** Commit: `"Add simple AI opponent"`.

---

### Task 10: Klocka och sparade spel

**Files:**
- Create: `src/app/loop.ts`, `src/app/save.ts`
- Test: `tests/app/loop.test.ts`, `tests/app/save.test.ts`

**Interfaces:**
- Produces (`loop.ts`):

```ts
export const SPEEDS = [0, 1, 10, 60, 600, 3600] as const; export type Speed = typeof SPEEDS[number];
export const MAX_STEPS_PER_ADVANCE = 60; export const AI_INTERVAL_STEPS = 36;
export class GameLoop {
  constructor(state: GameState, opts?: { onRejected?: (order: Order, reason: string) => void; onDay?: (state: GameState) => void });
  readonly state: GameState;
  speed: Speed;                         // startar på 0 (paus)
  submit(order: Order): void;           // läggs i kö, tillämpas före nästa steg
  advance(realMs: number): number;      // kör steg, returnerar antal
}
```

- `advance`: `stepsOwed += realMs * speed / 600_000`. Kör `min(floor(stepsOwed), MAX_STEPS_PER_ADVANCE)` steg. Om fler var skyldiga än taket kastas resten (`stepsOwed = 0`). Vid paus händer inget och `stepsOwed` nollställs.
- Före varje steg: tillämpa köade order i ordning (avvisade går till `onRejected`); sedan, för varje levande nation som inte är människa och där `(tick + id) % AI_INTERVAL_STEPS === 0`, tillämpa `decideOrders(viewFor(state, id))`.
- `onDay` anropas när `tick % STEPS_PER_DAY === 0` efter ett steg.
- Produces (`save.ts`): `serialize(state: GameState): string`; `deserialize(json: string): GameState` som kastar `Error` vid ogiltig JSON, `version !== 1` eller om `provinces`, `nations`, `armies` inte är listor eller `tick` inte är ett heltal; `SAVE_KEY = 'frontlinje.save.v1'`; `saveToBrowser(state): void`; `loadFromBrowser(): GameState | null` (returnerar `null` om inget finns eller om det sparade är trasigt, och tar då bort det); `clearSave(): void`. Bara de tre sista rör `localStorage`.

- [ ] **Step 1: Skriv fallerande test:**

```ts
// loop.test.ts
test('paused loop runs nothing', () => { const l = new GameLoop(createGame({ seed: 1, nations: 6 })); expect(l.advance(10_000)).toBe(0); });
test('600x runs one step per real second', () => { const l = new GameLoop(createGame({ seed: 1, nations: 6 })); l.speed = 600; expect(l.advance(1000)).toBe(1); expect(l.advance(500)).toBe(0); expect(l.advance(500)).toBe(1); });
test('a huge gap is capped and the backlog dropped', () => {
  const l = new GameLoop(createGame({ seed: 1, nations: 6 })); l.speed = 3600;
  expect(l.advance(3_600_000)).toBe(MAX_STEPS_PER_ADVANCE); expect(l.advance(0)).toBe(0);
});
test('submitted orders apply before the next step; rejected ones are reported', () => {
  const rejected: string[] = []; const g = createGame({ seed: 1, nations: 6 });
  const l = new GameLoop(g, { onRejected: (_o, r) => rejected.push(r) }); l.speed = 600;
  const mine = g.armies.find(a => a.owner === 0)!; const target = g.provinces[mine.at].neighbors[0].to;
  l.submit({ type: 'move', nation: 0, army: mine.id, to: target }); l.submit({ type: 'move', nation: 0, army: 999, to: target });
  l.advance(1000);
  expect(mine.path.length).toBeGreaterThan(0); expect(rejected.length).toBe(1);
});
test('AI nations act, the human nation does not', () => {
  const g = createGame({ seed: 1, nations: 6 }); const l = new GameLoop(g); l.speed = 3600;
  for (let i = 0; i < 100; i++) l.advance(1000);
  expect(g.armies.filter(a => a.owner === 0).every(a => a.path.length === 0)).toBe(true);
  expect(g.armies.some(a => a.owner !== 0 && (a.path.length > 0 || a.at !== g.nations[a.owner].capital))).toBe(true);
});
// save.test.ts
test('round trip keeps the state and the game continues identically', () => {
  const a = createGame({ seed: 4, nations: 6, humanNation: null }); runWithAi(a, 500);
  const b = deserialize(serialize(a)); expect(b).toEqual(a);
  runWithAi(a, 500); runWithAi(b, 500); expect(serialize(b)).toBe(serialize(a));
});
test.each(['', 'not json', '{}', '{"version":2}', '{"version":1,"provinces":"x"}', 'null', '[]'])('rejects %j', (s) => { expect(() => deserialize(s)).toThrow(); });
test('broken save in the browser is discarded, not thrown', () => {
  const store: Record<string, string> = { [SAVE_KEY]: '{oops' };
  vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
  expect(loadFromBrowser()).toBeNull(); expect(store[SAVE_KEY]).toBeUndefined();
});
```

Obs: `runWithAi` i hjälpfilen ska använda `(tick + id) % 36`-villkoret så att den stämmer med `GameLoop`; uppdatera den här.

- [ ] **Step 2:** Kör `npx vitest run tests/app`. Förväntat: FAIL.
- [ ] **Step 3:** Implementera `loop.ts` och `save.ts`.
- [ ] **Step 4:** Kör `npx vitest run`. Förväntat: alla PASS.
- [ ] **Step 5:** Commit: `"Add game loop with speed control and save/load"`.

---

### Task 11: Gränssnitt

**Files:**
- Create: `src/ui/main.ts`, `src/ui/mapView.ts`, `src/ui/panels.ts`, `src/ui/style.css`
- Modify: `index.html`

**Interfaces:**
- Consumes: `GameLoop`, `SPEEDS`, `viewFor`, `NationView`, `createGame`, `saveToBrowser`, `loadFromBrowser`, `clearSave`, `findPath`.
- Produces:

```ts
// mapView.ts
export interface Selection { army: ArmyId | null; province: ProvinceId | null }
export function createMapView(svg: SVGSVGElement, on: { provinceClick(id: ProvinceId): void; armyClick(id: ArmyId): void }): { render(view: NationView, sel: Selection): void; fit(): void };
// panels.ts
export function createPanels(root: HTMLElement, on: { speed(s: Speed): void; newGame(): void; split(army: ArmyId, units: number): void; merge(army: ArmyId, into: ArmyId): void; halt(army: ArmyId): void }): { render(view: NationView, sel: Selection, speed: Speed): void };
```

Bestämt:
- Layout enligt skissen i specen: toppfält (datum, fartknappar), karta, sidopanel till höger, händelselogg nederst.
- Datum visas som `Dag N, HH:MM` räknat från `tick` (dag 1 kl 00:00 vid tick 0).
- Fartknappar: `Paus`, `1×`, `10×`, `60×`, `600×`, `3600×`. Mellanslag växlar mellan paus och senaste fart.
- Karta: en `<path>` per provins fylld med ägarens färg; osynliga provinser ritas med 45 % opacitet. Huvudstäder markeras med en stjärna. Arméer är runda brickor i ägarens färg med antal enheter; en armé på marsch ritas på sin plats längs sträckan (`progressM / (km * 1000)` mellan mittpunkterna). Arméer i strid får röd kant. Vald armés hela väg ritas som streckad linje.
- Provinsformer byggs en gång per spel. Varje bildruta uppdateras bara fyllnad, opacitet och armébrickor.
- Zoom med mushjul kring pekaren, panorering med dra. Ett drag på mer än 4 px räknas inte som klick.
- Klick på egen armé väljer den. Klick på provins med vald armé skickar `move`. Klick på provins utan vald armé väljer provinsen. Escape avmarkerar.
- Sidopanel: vald provins (namn, ägare, terräng på svenska: Slätt, Skog, Berg, Kust; moral eller "okänd"), vald armé (antal, läge: "Står i X", "På väg till X, framme om N h", "I strid"), knappar `Stanna`, `Dela` (frågar efter antal) och `Slå ihop` (visas när en annan egen armé står i samma provins).
- Händelselogg: de 30 senaste händelserna i `view.events`, nyast överst, som svenska meningar med nationernas och provinsernas namn.
- Avvisade order visas i 3 sekunder som en rad ovanför loggen.
- Start: finns ett sparat spel laddas det, pausat. Annars visas dialogen Nytt spel: frö (text; tomt ger ett frö från klockan, vilket är tillåtet här eftersom det ligger i `ui`), antal nationer (2–100, förval 6). Spelaren är nation 0. Kartan zoomas in på spelarens huvudstad.
- Sparas vid varje speldygn (`onDay`), vid paus och när sidan lämnas (`visibilitychange`).
- `requestAnimationFrame` driver `loop.advance(ms sedan förra bildrutan)`.
- Vid vinnare: ruta "X har vunnit" med knappen Nytt spel. Om spelarens nation är utslagen: rad "Du är utslagen" i toppfältet; kartan och klockan fortsätter fungera, inga order går att ge.

- [ ] **Step 1:** Implementera `mapView.ts`, `panels.ts`, `main.ts`, `style.css` enligt ovan.
- [ ] **Step 2:** Kör `npx tsc --noEmit` och `npx vitest run`. Förväntat: inga fel, alla PASS.
- [ ] **Step 3: Prova i webbläsaren.** Starta `npm run dev` och gå igenom, med skärmbild på varje punkt:
  1. Nytt spel med 6 nationer: kartan visas, 42 provinser, egen huvudstad i mitten av bilden.
  2. Välj armén, klicka på en grannprovins, sätt 600×: brickan rör sig längs den streckade linjen och loggen säger att den kom fram.
  3. Gå in i en fientlig provins: provinsen byter färg, loggen säger att den erövrats.
  4. Möt en fientlig armé: röd kant, antalet sjunker, en sida försvinner.
  5. Ladda om sidan: spelet fortsätter från samma dag, pausat.
  6. Skriv `localStorage.setItem('frontlinje.save.v1', '{oops')` i konsolen och ladda om: dialogen Nytt spel visas, inga fel i konsolen.
  7. Nytt spel med 100 nationer på 3600×: kartan går att zooma och panorera utan att hacka.
  8. Låt datorn slå ut spelaren (stå still på 3600×): "Du är utslagen" visas och spelet går vidare till en vinnare.
- [ ] **Step 4:** Rätta det som inte stämde och gå igenom punkten igen.
- [ ] **Step 5:** Commit: `"Add map UI, panels, new game dialog and autosave"`.
