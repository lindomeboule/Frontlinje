# Frontlinje Mobile Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** make Frontlinje fully playable on a portrait phone, in single player and in matches. The phone gets a map with tabs at the bottom and a card that slides up from below. Desktop stays as it is.

**Architecture:** a `useIsPhone()` hook chooses between the existing desktop layout and a new `MobileShell`.
- App (single player) and MatchApp (match) own all state and orders, as they do today, and pass them to whichever shell is active.
- The existing floating panels are split into content plus frame, so the sheet can host the same content.
- The pure rules (tap or pan, layout choice, sheet snapping, army target mode) live in small tested modules.

**Tech Stack:** TypeScript strict, React 18, Tailwind, lucide-react, d3-zoom, Vite, and Vitest (node environment, `tests/**/*.test.ts`).

**Spec:** `docs/superpowers/specs/2026-12-20-frontlinje-mobile-design.md`

## Global Constraints

- **Phone layout:** used when the width is under 768 px, or when the pointer is coarse and the height is under 500 px. Otherwise the desktop layout is used, unchanged.
- **No dependencies:** add no new runtime or test dependency. Sheet dragging uses pointer events. Tests stay pure functions in the node environment.
- **UI only:** `src/sim`, `src/match`, `server/` and game rules are untouched. Every order still goes through the existing `order(...)` callbacks.
- **Language:** player text is Swedish; code, comments and commit messages are English.
- **Sizes:** touch targets are at least 44×44 CSS px, body text is at least 15 px, and nothing needs hover.
- **Tap or pan:** a pointer that moves less than 8 px between down and up is a tap; more is a pan. A gesture that had two pointers down is never a tap.
- **Tabs:** Karta, Arméer, Rike, Tidning (match only) and Post. Post carries a badge with the waiting count.
- **Target mode copy:**
  - The hint is exactly 'Tryck på provinsen armén ska gå till'.
  - The refusal hint for sea or an impassable province is exactly 'Dit kan armén inte gå'.
  - The buttons are 'Välj mål', 'Marschera' and 'Avbryt'.
- **Fixed overlays:** the sheet never covers the tab bar. Hints, toasts, the pause ribbon and the tutorial box never cover the tab bar or the "my country" button.
- **Viewports:** everything fits 375×667 portrait, and also 667×375 landscape with a coarse pointer, with no horizontal scroll.
- **Desktop unchanged:** at 1280×800 with a fine pointer the game looks and works exactly as before.
- **Commits:** the trailer is exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push.

## Review Focus

1. **A pinch zoom where one finger lifts before the other.** It must not select a province or army. Owner: Task 1, test `twoFingerGestureIsNeverATap`.
2. **Rotating the phone or resizing the window mid-game switches shells.** The selection, the open province and the game state must survive, because state lives in App and MatchApp, not in the shell. Owner: Task 5, checked in step "rotate check".
3. **The army in target mode disappears, enters battle or changes owner in the next view.** Target mode ends with no order sent. Owner: Task 1, test `targetModeEndsWhenArmyGone`.
4. **The full sheet in landscape (about 360 px of height).** Content scrolls inside the sheet, and the close or drag handle stays reachable. Owner: Task 3, test `snapHeightsFitShortScreens`, plus the Task 7 screenshot.
5. **Desktop at 1280×800 with a fine pointer.** No visual or behavioural change. Owner: Task 7, desktop screenshot compared with master.

---

### Task 1: Pure mobile rules

**Files:**
- Create: `src/game/mobile/rules.ts`, `src/game/mobile/useIsPhone.ts`
- Test: `tests/game/mobileRules.test.ts`

**Interfaces:**
- Produces:
  - `isPhoneLayout(m: { width: number; height: number; coarse: boolean }): boolean`
  - `PHONE_QUERY: string`: the CSS media query equal to the rule, `'(max-width: 767px), (pointer: coarse) and (max-height: 499px)'`.
  - `useIsPhone(): boolean`: matchMedia on `PHONE_QUERY`, kept up to date on change.
  - `TapTracker`: a class with `down(id: number, x: number, y: number): void`, `move(id, x, y): void`, `up(id, x, y): boolean` (true = this release is a tap) and `cancel(): void`.
  - `type TargetMode = { kind: 'off' } | { kind: 'choosing'; army: ArmyId; hint: string } | { kind: 'confirm'; army: ArmyId; to: ProvinceId }`
  - `targetStep(mode: TargetMode, event: TargetEvent, view: NationView): { mode: TargetMode; select?: Selection; order?: Order }`
  - `TargetEvent` is one of:
    - `{ kind: 'start'; army }`
    - `{ kind: 'tapProvince'; province }`
    - `{ kind: 'tapArmy'; army }`
    - `{ kind: 'tapSea' }`
    - `{ kind: 'cancel' }`
    - `{ kind: 'march' }`
    - `{ kind: 'view' }`: a new view arrived.
  - `canEnter(view: NationView, army: ArmyId, to: ProvinceId): boolean`: the same rule the sim uses for a move order. Reuse or mirror it from `src/sim` without changing the sim. If the sim exports a validator, call it.

- [ ] **Step 1: Write the failing tests** in `tests/game/mobileRules.test.ts`:

```ts
test('phone when narrow', () => expect(isPhoneLayout({ width: 375, height: 667, coarse: true })).toBe(true));
test('phone when landscape touch', () => expect(isPhoneLayout({ width: 740, height: 360, coarse: true })).toBe(true));
test('desktop when wide landscape touch tablet', () => expect(isPhoneLayout({ width: 1024, height: 768, coarse: true })).toBe(false));
test('desktop when fine pointer and short', () => expect(isPhoneLayout({ width: 1280, height: 480, coarse: false })).toBe(false));
test('narrow desktop window is phone', () => expect(isPhoneLayout({ width: 700, height: 900, coarse: false })).toBe(true));
test('tapUnderEightPx', () => { const t = new TapTracker(); t.down(1, 10, 10); expect(t.up(1, 17, 10)).toBe(true); });
test('panIsNotATap', () => { const t = new TapTracker(); t.down(1, 10, 10); t.move(1, 30, 10); expect(t.up(1, 11, 10)).toBe(false); });
test('twoFingerGestureIsNeverATap', () => { const t = new TapTracker(); t.down(1, 10, 10); t.down(2, 50, 50); expect(t.up(2, 50, 50)).toBe(false); expect(t.up(1, 10, 10)).toBe(false); });
```

- [ ] **Step 2: Add the target-mode tests**, using a small fixture view built with the existing helpers in `tests/` (look at `tests/game/input.test.ts` for how a NationView is made):
  - `startChoosing`: start with an own army gives `choosing` with the hint 'Tryck på provinsen armén ska gå till'.
  - `tapReachableProvinceAsksToConfirm`: gives `confirm` with that `to`, and no order yet.
  - `tapUnreachableKeepsChoosing`: gives `choosing` with the hint 'Dit kan armén inte gå'. `tapSea` behaves the same.
  - `tapOwnArmySwitches`: gives `off`, with `select` set to `{ army: other, province: null }`.
  - `marchSendsMoveOnce`: from `confirm`, `march` gives `off` and the order `{ type: 'move', nation: me, army, to }`.
  - `cancelEnds`: gives `off` with no order.
  - `targetModeEndsWhenArmyGone`: in `choosing` or `confirm`, a `view` event where the army is missing, `inBattle`, or not owned by `me` gives `off` with no order.

- [ ] **Step 3: Run and see them fail.**
  - Run: `npx vitest run tests/game/mobileRules.test.ts`
  - Expected: FAIL, the module is not found.

- [ ] **Step 4: Implement `rules.ts` and `useIsPhone.ts`.**
  - `useIsPhone` reads `window.matchMedia(PHONE_QUERY)`, listens with `addEventListener('change')` and returns false when matchMedia is missing.

- [ ] **Step 5: Run the tests.**
  - Run: `npx vitest run tests/game/mobileRules.test.ts`
  - Expected: PASS.

- [ ] **Step 6: Commit** "Mobile rules: layout choice, tap or pan, army target mode".

### Task 2: Touch on the map

**Files:**
- Modify: `src/game/WorldMap.tsx`
- Test: `tests/game/mobileRules.test.ts` (only if a new pure helper is added)

**Interfaces:**
- Consumes: `TapTracker` (Task 1).
- Produces new optional `WorldMapProps`:
  - `touch?: boolean`. When true:
    - Province and army selection go through `TapTracker` on pointerdown, pointermove and pointerup, not `onClick`.
    - The hover tooltip is off.
    - The zoom buttons are hidden.
    - Every army pill gets an invisible hit circle of at least 22 px screen radius (scaled by `1/k`, like the pills).
  - `onTapEmpty?(): void`: a tap on sea or outside land.
  - When `touch` is false or absent, behaviour is exactly as today.

- [ ] **Step 1:** Wire the pointer handlers on the `<svg>`, with the province resolved by the same `data-p` lookup. d3-zoom keeps handling pan and pinch; the tracker only decides whether a release was a tap.
- [ ] **Step 2:** Add the army hit circle in `ArmyLayer`, with `pointerEvents` on, `fill="transparent"`, and the same `onClick` path routed through the tracker when `touch` is on.
- [ ] **Step 3:** Run `npx vitest run` and `npx tsc --noEmit`.
  - Expected: all pass, and tsc is clean.
- [ ] **Step 4: Manual check.**
  - Start `npx vite --port 5181 --strictPort` in the background.
  - In the browser pane, call `resize_window` with 375×667 (the mobile preset, which emulates touch) and temporarily pass `touch` from App.
  - Expected: a tap on a province calls `onSelect`, a drag pans without selecting, and a tap on an army pill selects it.
  - Stop the server.
- [ ] **Step 5: Commit** "Map: taps work on touch screens".

### Task 3: The bottom sheet

**Files:**
- Create: `src/game/mobile/sheet.ts` (pure), `src/game/mobile/BottomSheet.tsx`
- Test: `tests/game/mobileSheet.test.ts`

**Interfaces:**
- Produces:
  - `type SheetStop = 'closed' | 'peek' | 'full'`
  - `sheetHeights(viewportH: number, topBarH: number, tabBarH: number): { peek: number; full: number }`
    - Peek is `min(220, 40% of the room between the bars)`.
    - Full is all the room between the bars.
  - `snapSheet(heightPx: number, velocityPxPerMs: number, h: { peek: number; full: number }): SheetStop`
    - A fast flick (over 0.5 px/ms) goes in its direction.
    - Otherwise the sheet snaps to the nearest stop, where 0 means closed.
  - `BottomSheet` props: `{ stop: SheetStop; onStop(s: SheetStop): void; title: string; children: ReactNode; bottomOffset: number }`
    - It renders a `role="dialog"` region with an `aria-label` equal to the title.
    - It has a drag handle (pointer events), a 44 px close button labelled 'Stäng', and `overflow-y: auto` content.
    - It sits `bottomOffset` px above the bottom, so the tab bar is never covered.
    - Escape closes it.

- [ ] **Step 1: Write the failing tests:**

```ts
test('snapHeightsFitShortScreens', () => { const h = sheetHeights(360, 40, 52); expect(h.full).toBe(268); expect(h.peek).toBeLessThanOrEqual(h.full); expect(h.peek).toBeLessThanOrEqual(220); });
test('slowDragSnapsNearest', () => { const h = { peek: 200, full: 500 }; expect(snapSheet(420, 0, h)).toBe('full'); expect(snapSheet(260, 0, h)).toBe('peek'); expect(snapSheet(60, 0, h)).toBe('closed'); });
test('flickDownCloses', () => expect(snapSheet(450, -0.9, { peek: 200, full: 500 })).toBe('peek'));
test('flickUpOpens', () => expect(snapSheet(210, 0.9, { peek: 200, full: 500 })).toBe('full'));
```

  Sign convention: positive velocity means growing, which is a drag upward.

- [ ] **Step 2:** Run the tests and see them fail.
- [ ] **Step 3:** Implement `sheet.ts`, then `BottomSheet.tsx`, styled with the existing parchment and wood classes.
- [ ] **Step 4:** Run `npx vitest run tests/game/mobileSheet.test.ts`, then the full suite and tsc.
  - Expected: all pass.
- [ ] **Step 5: Commit** "Bottom sheet with drag, snap and close".

### Task 4: Panel contents without their desktop frames

**Files:**
- Modify:
  - `src/game/ui/CountryPanel.tsx`
  - `src/game/ui/ArmyCard.tsx`
  - `src/game/ui/Inbox.tsx`
  - `src/game/ui/ScorePanel.tsx`
  - `src/game/ui/Newspaper.tsx`
  - `src/game/ui/AwaySummary.tsx`

**Interfaces:**
- Produces named exports, each rendering only the inner content (no absolute positioning, no backdrop, no own close button):
  - `CountryPanelBody(props: same as CountryPanel minus onClose)`
  - `ArmyCardBody(props: same as ArmyCard minus onClose, plus optional onChooseTarget?(): void)`. The latter renders a 'Välj mål' button when given and the army is own, not in battle, and orders are allowed.
  - `InboxList({ view, onRespond })`
  - `ScoreBody({ view })`
  - `NewspaperBody({ paper, nameOf, latestDay, loading, onDay })`
  - `AwaySummaryBody({ view, away })`
- The existing desktop components keep their names and props, and now render their frame around the new body. Desktop output is unchanged.
- Produces `inboxCount(view: NationView): number`: the number of items the Post badge shows, the same items `Inbox` renders. Put it in `src/game/ui/Inbox.tsx` or a pure helper with a test in `tests/game/mobileRules.test.ts`.

- [ ] **Step 1:** Write a test for `inboxCount`, with a view with two open proposals to me and one from me, expecting the count the Inbox actually shows. Run it and see it fail.
- [ ] **Step 2:** Split each component. Move the inner JSX into the Body and keep the frame in the old component.
- [ ] **Step 3:** Run `npx vitest run`, `npx tsc --noEmit` and `npm run build`.
  - Expected: all pass.
- [ ] **Step 4: Desktop check.**
  - Use the browser pane at 1280×800 against `npx vite --port 5181`.
  - Open a country panel, an army card and the inbox in single player.
  - Expected: they look as on master. Save `mobile-t4-desktop.jpg` to the scratchpad.
  - Stop the server.
- [ ] **Step 5: Commit** "Split panel contents from their desktop frames".

### Task 5: MobileShell in single player

**Files:**
- Create:
  - `src/game/mobile/MobileShell.tsx`
  - `src/game/mobile/TabBar.tsx`
  - `src/game/mobile/MobileTopBar.tsx`
  - `src/game/mobile/ArmyList.tsx`
- Modify: `src/game/App.tsx`

**Interfaces:**
- Consumes:
  - Task 1: `useIsPhone`, `targetStep`, `TargetMode`.
  - Task 2: `WorldMap` with `touch` and `onTapEmpty`.
  - Task 3: `BottomSheet`, `SheetStop`.
  - Task 4: the Bodies and `inboxCount`.
- Produces:
  - `type MobileTab = 'map' | 'armies' | 'realm' | 'paper' | 'post'`
  - `MobileShell` props:
    - `view`, `world`, `mapProps` (the `WorldMapProps` App already builds), `selection`, `onSelection`.
    - `order(o: Order): boolean`, `canOrder`, `countryInfo`, `onDiplomacy`, `onPolicy`, `onReform`.
    - `topBar: MobileTopBarProps` (date, dayProgress, gold, stability, influence, the optional speed and onSpeed, the optional clock, onMenu and onFocusHome).
    - `tabs: MobileTab[]`.
    - `extraTabs?: { paper?: ReactNode; realmExtra?: ReactNode; postExtra?: ReactNode }`: the hooks Task 6 fills for a match.
    - `overlay?: ReactNode`: the hint, ribbon, toasts and end dialog, placed by the shell above the sheet and tab bar.
  - `ArmyList({ view, onPick(id: ArmyId): void })` lists own armies with units, place name and status ('Marscherar', 'I strid', 'Står still'), and has 44 px rows.

**Behaviour:**
- **Map tap:**
  - A tap on a province opens the sheet at peek with that province's `CountryPanelBody`.
  - A tap on an army opens `ArmyCardBody` with `onChooseTarget`.
  - A tap on empty sea closes the sheet, or sends `tapSea` while target mode is on.
- **Tabs:**
  - A tab opens its content in the sheet at full; Karta closes the sheet.
  - Rike shows `CountryPanelBody` for the own nation (`countryInfo(view, capital or any own province, …)` exactly as App builds it today).
  - Post shows `InboxList` with the `inboxCount` badge.
- **Target mode:** every relevant tap and button goes through `targetStep`. In `confirm` the sheet shows the destination name, 'Marschera' and 'Avbryt'.
- **My country button:** a round 44 px button labelled 'Mitt land' sits at the right edge, just above the sheet or tab bar, and moves up with the peek card. It calls onFocusHome.
- **Arméer:** picking an army in the list selects it and bumps the map focus to it.
  - Add an optional `focusArmy?: number` counter prop to WorldMap that flies to `armies.find(id)`, mirroring `focusPlayer`.
- **App.tsx:** when `useIsPhone()` is true, render `<MobileShell …>` in place of the desktop `<header>`/`<main>` children, using the same state, callbacks and keyboard handling.
  - The start screen and save logic are untouched here (Task 7).

- [ ] **Step 1:** Build TabBar, MobileTopBar and ArmyList. The top bar is one row of at most 48 px; deltas are hidden; speed buttons are 44 px.
- [ ] **Step 2:** Build MobileShell and wire it into App.
- [ ] **Step 3:** Run `npx vitest run`, `npx tsc --noEmit` and `npm run build`.
  - Expected: all pass.
- [ ] **Step 4: Phone check in the browser pane at 375×667 (mobile preset).**
  - Start a game as Sweden.
  - Tap a province and see the peek card, then drag it to full and close it.
  - Open each tab.
  - Move an army with Välj mål, tap a province, then Marschera, and see it march.
  - Tap sea while choosing and see 'Dit kan armén inte gå'.
  - Save `mobile-t5-map.jpg`, `mobile-t5-sheet.jpg` and `mobile-t5-target.jpg`.
- [ ] **Step 5: Rotate check.**
  - With a province open, resize to 667×375 (coarse pointer kept) and then to 1280×800.
  - Expected: the selection and game survive the switch; desktop shows the same province in its panel.
- [ ] **Step 6: Commit** "Mobile shell for single player".

### Task 6: MobileShell in a match

**Files:**
- Modify: `src/game/MatchApp.tsx`

**Interfaces:**
- Consumes: `MobileShell` and `extraTabs` (Task 5), and the Bodies (Task 4).

**Behaviour:**
- With `useIsPhone()` true, MatchApp renders MobileShell with:
  - tabs `['map','armies','realm','paper','post']`;
  - the `MatchClock` as `topBar.clock`;
  - `paper` as `NewspaperBody` with day navigation;
  - `realmExtra` as `ScoreBody`;
  - `postExtra` as `AwaySummaryBody` when an away summary is pending (it counts as one badge item);
  - the NoticeButton inside the Rike tab;
  - EliminatedBanner, the connection notice and the end dialog through `overlay`.
- The desktop path is unchanged.

- [ ] **Step 1:** Wire it up, then run `npx vitest run`, `npx tsc --noEmit` and `npm run build`.
  - Expected: all pass.
- [ ] **Step 2: Match check.**
  - Start the server on 8799 with `FRONTLINJE_STEP_MS=500` and a temp DB, plus Vite on 5181.
  - Create a match and join a second player in a second tab.
  - The phone viewport is 375×667. Open Tidning, Rike (with score) and Post.
  - Save `mobile-t6-paper.jpg` and `mobile-t6-realm.jpg`.
  - Stop both servers and remove the temp DB.
- [ ] **Step 3: Commit** "Mobile shell in matches".

### Task 7: Small screens everywhere and final checks

**Files:**
- Modify:
  - `src/game/StartScreen.tsx`
  - `src/game/lobby/*.tsx`
  - `src/game/ui/NoticeButton.tsx`
  - `src/game/App.tsx` and `src/game/MatchApp.tsx` (hint, tutorial and end-dialog placement only)
- Test: `tests/game/pushSupport.test.ts` (only if `needsHomeScreen` changes)

**Behaviour:**
- **Start screen, lobby screens, eliminated banner and end dialog:** fit 375×667 and 667×375 with no horizontal scroll, and have 44 px targets.
- **Home-screen guide:** when `needsHomeScreen` is true, the NoticeButton no longer only states 'Lägg till spelet på hemskärmen för att få notiser.' A tap opens a short guide in the sheet, or a small dialog on desktop, with three numbered Swedish steps:
  1. 'Tryck på Dela-knappen i Safari.'
  2. 'Välj Lägg till på hemskärmen.'
  3. 'Öppna spelet från hemskärmen och slå på notiser.'
- **Hint and tutorial box:** on a phone it sits directly under the top bar, never over the tab bar or the "my country" button.

- [ ] **Step 1:** Make the changes, then run `npx vitest run`, `npx tsc --noEmit` and `npm run build`.
  - Expected: all pass.
- [ ] **Step 2: Screenshot sweep in the browser pane.** Save each to the scratchpad:
  - Start screen at 375×667: `mobile-start.jpg`
  - Lobby create and waiting room at 375×667: `mobile-lobby.jpg`
  - Single player at 667×375 landscape, with the sheet full and scrolled: `mobile-landscape.jpg`
  - Desktop single player at 1280×800 next to master's look (start master's build on another port, or compare with `mobile-t4-desktop.jpg`): `desktop-after.jpg`
  - Expected: no horizontal scroll (check `document.documentElement.scrollWidth <= innerWidth` with the JS tool), the tab bar is always visible, and desktop is unchanged.
- [ ] **Step 3:** Reset the browser pane viewport to the desktop preset and stop every server you started.
- [ ] **Step 4: Commit** "Small screens: start, lobby, home-screen guide, hint placement".
