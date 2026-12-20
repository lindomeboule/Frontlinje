# Frontlinje – mobile layout (design)

## Intent

Players should be able to play Frontlinje well on a phone, both single player and invited matches. The typical phone moment is short. A notice arrives, the player opens the game, sees what happened, gives a few orders and puts the phone away. This stage comes first in the user's roadmap after multiplayer, ahead of play that fits a normal life, diplomacy and spies.

## Decisions by the user

- **Distribution:** the game runs in the browser and is added to the home screen; there is no App Store or Google Play app for now. The manifest and service worker already exist.
- **Layout:** option A of three sketches. The map fills the screen, tabs sit at the bottom, and a card slides up from below.
- **Accepted design:** the user approved the playback below with "ja, det stämmer, kör".

## What the player sees (phone, width < 768 px)

**Top bar:** one slim row with the date or clock, gold, stability, influence and a menu button. In single player it also has pause and speed. In a match it shows the clock instead, as on desktop. Daily deltas may be hidden to save room.

**Map:** fills everything between the top bar and the tab bar.
- One finger pans and two fingers pinch-zoom.
- A tap selects a province or an army. This must work reliably with touch; today a tap does not open the panel.
- An army pill has a touch target of at least 44×44 CSS px, even when the drawn pill is smaller.
- A round "my country" button re-centres on the player. The desktop zoom buttons are hidden on phones.
- There is no hover tooltip on touch; the tapped province's card replaces it.

**Which layout (my call):** the phone shell is used when the width is under 768 px, or when the pointer is coarse and the height is under 500 px. The second case catches phones held sideways, which the user wants on the same phone layout. A narrow desktop window under 768 px also gets the phone shell, which is acceptable because the desktop layout is cramped there anyway. The sheet and tab bar must therefore work at about 360 px of height: the peek card stays short and the full sheet scrolls.

**Bottom tabs:** one row, each tab at least 44 px high, with icon and label.
- **Karta** shows the map with no sheet open.
- **Arméer** lists the player's armies with size, place and what each is doing. Tapping one selects it and centres the map on it.
- **Rike** shows the player's own country: the same content as the country panel for the own nation (overview, economy, politics, diplomacy), plus the score panel in a match.
- **Tidning** shows today's newspaper and back issues. It appears only in a match.
- **Post** shows the inbox (proposals, answers) plus the away summary in a match. It carries a badge with the number of waiting items.
- In single player there are four tabs, because Tidning is absent, and Post shows only the inbox, with no away summary (my call).

**The card from below (bottom sheet):**
- **Peek height:** name, owner and the two or three most used actions.
- **Drag up:** full height, with all the panel content and its tabs (overview, economy, politics, diplomacy).
- **Drag down, or tap the map's empty sea:** closes it.
- The sheet sits above the tab bar and never covers it.
- The tab contents (Arméer, Rike, Tidning, Post) open in the same sheet at full height.

**Moving an army:**
1. Tap the army. The sheet shows the army card (units, place, split, merge, halt) and a **Välj mål** button.
2. Tap Välj mål. A short hint reads "Tryck på provinsen armén ska gå till".
3. Tap a province. The sheet shows the destination and the march time, with **Marschera** and **Avbryt**.
4. Only Marschera sends the order. The extra step guards against mis-taps.
- The desktop flow (click army, click target) stays unchanged.
- *(My call.)* Taps while in target mode work as follows:
  - **A province:** it becomes the pending destination. If the order would be refused, the refusal text is shown and the mode stays on.
  - **Another own army:** the mode ends and that army is selected.
  - **Sea, or a province the army cannot enter:** the hint 'Dit kan armén inte gå' appears and the mode stays on.
  - **A tab, or Avbryt:** the mode ends.
- *(My call.)* Merge and split stay as lists and buttons inside the army card, as on desktop today. Merge lists the own armies in the same province. Nothing extra is tapped on the map.

**Other screens:**
- The hint and tutorial box, the pause ribbon and the toasts sit above the sheet and tab bar. They never cover the tabs or the "my country" button.
- The end-of-game dialog fits a 375 px width.
- The start screen, the lobby screens (create, join, waiting room) and the eliminated banner fit 375 px with no horizontal scrolling.
- **iPhone home screen:** when the player turns on notices on iOS Safari outside the home screen, a short Swedish guide explains Dela → Lägg till på hemskärmen, because iOS only delivers web push to home-screen apps. This happens instead of a silent failure.
- **Touch targets and text:** every touch target is at least 44 px, body text is at least 15 px, and nothing needs hover to work.

## Goals, non-goals and anti-goals

**Goals:** the whole game can be played on a 375×667 portrait phone; the common actions (check, select, move, answer a proposal, read the paper) take few taps.

**Non-goals:**
- App store builds.
- A special landscape layout; landscape uses the same phone layout.
- A tablet layout; width of 768 px and over keeps the desktop layout.
- Offline play.
- Changes to game rules.

**Anti-goals:**
- The desktop experience must not change or regress.
- Phone and desktop must not drift into two different games; both use the same rules, views and orders.
- Panels must never trap the player with no way back to the map.

## Approach

Three ways were considered:

1. **One responsive layout.** Tailwind breakpoints inside the existing components. This is the least new code, but the desktop panels and the phone sheet behave differently, so it means conditionals everywhere and a high risk of desktop regressions.
2. **A separate phone shell around the shared game.** Chosen (my call, stated to the user):
   - A `useIsPhone()` hook (matchMedia `(max-width: 767px)`) picks the shell. A `MobileShell` owns the top bar, the map, the sheet and the tabs.
   - It reuses the existing pieces: WorldMap, the country-panel sections, ArmyCard content, Inbox, ScorePanel, Newspaper, AwaySummary, NoticeButton and EliminatedBanner. Where a piece is built as a floating desktop panel, its content is split from its frame, so the same content renders in the desktop frame or in the sheet.
   - App (single player) and MatchApp (match) both pass their state and order callbacks to whichever shell is active.
3. **A separate mobile site.** Rejected, because it would duplicate everything.

## Constraints

- **Stack:** the existing one (React 18, Tailwind, lucide-react, d3-zoom). Add no new dependency unless a gesture cannot be done well without one; the sheet drag can use pointer events.
- **Simulation:** `src/sim` is untouched. This is a UI-only stage.
- **Text and style:** Swedish player text, and the existing look (wood bar, parchment, nation colours).
- **Accessibility:** the sheet has a dialog or region role, a close button, and focus handling that works with a keyboard too.
- **Touch selection:** a tap must not be swallowed by d3-zoom. A pointer that moves less than about 8 px between down and up counts as a tap, and a larger movement is a pan.
- **Scope:** both single player and match views.

## Left to the builder

- Component and file names beyond those above.
- Exact sheet heights and animation, and sheet snapping (two or three stops).
- Icons, and the order of items in the army list.
- How to show march time when it is unknown before the order. If the view cannot give it, show the distance in provinces instead, or omit it.
- How to test. At minimum: unit tests for the tap-versus-pan rule and the sheet state machine; component tests where cheap; and a check in a 375×667 viewport of single player and a match, with screenshots.
