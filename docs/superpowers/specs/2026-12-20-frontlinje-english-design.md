# Frontlinje in English — design

Approved by the user 2026-12-20 ("ja, kör med engelska ordbitar i namnen").

## Intent
The game is translated to English so more people can play it ("annars blir vi väldigt
limiterade i vem eller vilka som kan spela det"). English only: Swedish is not kept as a
choice. Conversation with the user stays Swedish.

## Goals
- Every text a player can see is English: start screen, lobby, map tooltips, panels, army card,
  phone shell, top bar, newspaper, notices (in-game and push), inbox and chronicle, score board,
  away summary, refusal messages from the rules (`src/sim`), server error messages shown to
  players (`server/`), dates ("1 January 1910"), the page `<title>` and `lang="en"`.
- The played world map uses real countries (`src/world/worldData.json`, made by
  `scripts/gen-world.mjs`): country names become their English names ("Sweden", not
  "Sverige") and province names "Southwest Fiji II" instead of "Sydvästra Fiji II".
  Geometry, ids and links stay byte-identical: the names are rewritten in place, and
  gen-world.mjs is switched to English so a later regeneration gives the same names.
- Invented names for generated maps (`src/sim/names.ts`) are built from English word parts
  (decided by the user), e.g. Wolfmark, Oakholm, Stormhaven; at least 875 unique names.
- Text lives in a few text modules (the existing `src/game/text.ts` and `words.ts` pattern,
  plus modules where text is generated: sim refusals, newspaper, notices, server), not
  scattered inline, so it is easy to correct and another language could be added later.
- A test fails if any player-facing source or generated output contains å, ä or ö.
- Tone: light and period-flavoured (around 1910), especially the newspaper.

## Non-goals
- No language switch, no i18n library, no runtime locale detection.
- No new game name: the working name "Frontlinje" stays until the user decides one; the
  paper's masthead becomes "The Frontlinje Gazette" (my call).
- Code comments, docs and identifiers are not part of this (they are already English).
- Old matches in the dev database keep their stored Swedish names; no migration.

## Anti-goals
- Machine-stiff English, or mixed Swedish/English anywhere in the game.
- Changing game rules, balance or layout while translating. Layout may only change where
  longer English text would overflow (phone 375 px and desktop).

## Approaches considered
1. Translate in place, keep text where it is today (in components). Fast, but text stays scattered.
2. **Chosen:** translate and gather text into a few text modules per area, guarded by an
   å/ä/ö test. Slightly more work, easier to correct and extend.
3. An i18n library with keys and locale files. Overkill for one language.

## Left to the builder
- Exact English wording (period-flavoured, short enough for the phone shell).
- Name parts: two lists of English parts that combine into readable names; avoid offensive
  or real-country names.
- Tests that assert Swedish copy are updated to the English copy; the mobile plan's fixed
  strings become 'Tap the province the army should go to', "The army can't go there",
  'Choose target', 'March', 'Cancel' (exact English chosen by the builder, then fixed).
- Check every screen at 375×667, 667×375 and 1280×800 for overflow after translation.
