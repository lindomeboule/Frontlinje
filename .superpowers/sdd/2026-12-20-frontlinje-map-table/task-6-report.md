# Task 6 report: army pieces, goods, buildings and friend-or-foe on the map

Status: DONE_WITH_CONCERNS
Commit: 053f114 "Army pieces, goods and buildings on the map" (on top of 4db8eab)

## Tests
- `tests/game/mapMarks.test.ts`: 15 tests, written first and seen failing (modules missing), now passing.
- Full suite: 844 pass, 1 fails. The failure is `tests/ai/simpleAi.test.ts` "100 nations ... under 10 seconds" (5 s timeout). It failed the same way before my first edit (baseline run), so it is not from this task.
- `npx tsc --noEmit`: clean.

## What changed
- `src/game/map/relations.ts` (new): `MapMode`, `Side`, `sideOf`, `nationSides`, `SIDE_COLOR` (gold/blue/red/light grey `#d4d4d0`), `provinceFills`, `nationFillOpacity` (goods mode 0.42), `goodsPx`, `MAP_MODE_LABEL`.
- `src/game/map/marks.ts` (new): `leadType`, `hoursLeft` (nullable; each step at its own pace: track = half, own railway doubles road pace, minus progress), `etaLabel`, `armyMarker` (builds an `ArmyMarker` from a view), `markSlots`, `slotBoxes`, `ARMY_BOX`, `nameBox`, `closeBoost`, `provinceMarks`, `provinceMarksKey`.
- `src/game/map/ArmyPieces.tsx` (new): `<image>` sprites with no base, a soft shadow, a shield badge (fill = side colour, owner colour as the thin edge, S/M/L for far armies), the `unknown` sprite for far armies, the `battle` sprite over a piece in battle, a pencil arrow to the next province, a lit route for the selected army, a pencil route for own and allied marching armies (from middle zoom, dashed on tracks), a goal flag `Goal · 5 h`, an eta tag by the badge, and a split row `8 · 3 · 1 · 0` when `lodFor().split` and the make-up is known.
- `src/game/map/ProvinceMarks.tsx` (new): goods, building and `_build` sprites with a progress bar, `+50%` on an owned factory province, and a thick ring on fortresses when zoomed out.
- `src/game/map/RelationLayer.tsx` (new): enemy land gets red hatching and a red border, ally land a blue wash and border, own land a thin gold edge; in Friends & foes mode only the borders (the washes are the province fills).
- `src/game/map/TownLayer.tsx`: `vectorMarks` replaced by a sprite renderer (`capital`, larger for `nationCapital`, `town`, `quay`). Marks too small for a sprite become dots in one path. `towns.ts` geometry is untouched. Names now sit under the sprite's feet.
- `src/game/mapModel.ts`: `ArmyMarker` moved here (`side`, `lead`, `far`, `split`, `marching`, `goal`, `eta`, `legs`, `route`, `orderFrom`). `stance` is gone.
- `src/game/WorldMap.tsx`: old pills and `war-hatch` removed. New props `sides`, `marks`, `mapMode`, `onMapMode`; the `enemies` prop is gone. The mode switch `Nations / Friends & foes / Goods` sits next to the zoom buttons on desktop and bottom-left on touch. It shows only when `sides` is passed, so the lobby map has none.
- `App.tsx` and `MatchApp.tsx`: markers come from `armyMarker`; `sides` and `marks` are memoised by keys.

## Decisions to know about
- The brief's `markSlots(center, …)` returns slots in the same unit as `center`. The layers pass `[0,0]` and scale by screen px. All slot geometry is in screen px (the tests check boxes against `ARMY_BOX` and `nameBox`).
- Goods icons show in every mode from 3.4 km/px, and in Goods mode at every level that shows icons. Buildings show from 2.6 km/px. At 5 km/px a province is only about 28 px across, and 26 px sprites buried the neighbours. Marks shrink with the province on screen (to 0.4) and grow slightly up close (to 1.35).
- The split row shows only for the selected army or when it is alone on its spot (wide rows from stacked armies overlapped). Armies sharing a spot fan out sideways instead of stacking vertically.
- The goal flag text is `Goal · <eta>` as written in the brief (the spec text says "Paris · 5 h").
- Neutral side colour is light grey, not wood.

## `<image>` node counts (1280×800 desktop, my test game with 185 armies)
- World zoom (k=1, 26 km/px): 251 `<image>` = 236 nation-capital sprites + 15 army images; 0 goods or building images. Other capitals are one dot path of 1225 dots.
- After this count I lowered the nation-capital sprite scale from 1.9 to 1.7. Phone world zoom (≥40 km/px) now gets nation capitals as dots, so about 15 images (the pieces). I did not re-count the phone case after that change.
- Default fly-in view (about 5 km/px): about 880 images before I scaled marks by province size (482 towns + 379 goods/buildings). After the change the goods and building images are 0 until 3.4 km/px.

## Browser check (own Vite on 5188 with --bypass-lock; 5186 was taken by another worktree's Vite)
Test game: Sweden at war with Norway, allied with Finland, with armies of all kinds, a battle, all four buildings plus a construction in the capital, and two armies marching (one on a track).
Screenshots (jpg):
- `C:/Users/alla/AppData/Local/Temp/claude/s/451411302241/scratchpad/map-pieces.jpg`
- `C:/Users/alla/AppData/Local/Temp/claude/s/451411302241/scratchpad/map-goods.jpg`
- `C:/Users/alla/AppData/Local/Temp/claude/s/451411302241/scratchpad/map-friends-foes.jpg`
Vite stopped by PID 26500 (started by me); port 5188 is free.

## Concerns
1. I did not browser-check pan/zoom at 30 fps with 4× CPU throttle (nothing was measured for it). Phone world zoom was only looked at once (before the nation-capital sprite scale change); the mode switch on the phone sits at bottom-left and I did not check it against the bottom sheet.
2. The map surface is still the old dark one. The grey and white washes and white dots look harsh on it; the light-map restyle is not in this task. The relief multiply filter darkens the Friends & foes washes a little.
3. Town sprites are dense at the default fly-in zoom. That density comes from Task 5's mark layout, and I only reduced the sprite scale.
4. Mid-zoom badges, the eta tag and the stacked fan-out were judged from 1280-wide JPEG screenshots only; I could not magnify them.
5. The Armies list on the phone showing goal and time (spec) is not part of this task; `armyMarker` already gives `goal` and `eta`.
6. Old test `tests/game/art.test.ts` still covers the code-drawn kit; I left that kit alone.

## Fix round 1
- I1: ProvinceMarks gated goods behind the buildings threshold. Goods and buildings are now decided by the pure `marksVisible(kmPerPx, mode)` in marks.ts: goods sprites to 3.4 km/px in Nations mode; in Goods mode sprites to 12 km/px and one coloured dot per province out to 120 km/px (desktop and phone world views); buildings from 2.6 km/px. The fortress ring draws whenever buildings are off. Browser check: Goods mode at the default view now draws 501 goods sprites.
- I2: layout is one pure model in marks.ts. `markSlots(center, buildings, hasConstruction, armies)` puts goods and building slots outside a row of `armies` piece cells; `pieceBoxes` gives each piece's cell (figure, badge, eta tag, split row); `nameBox` unchanged. Box sizes come from constants the renderer imports (`PIECE_PX`, `BADGE_*`, `ETA_*`, `CELL_W`, `badgeWidth`, `pieceX`). The eta tag moved above the badge, so a cell is 60 px wide. `ArmyMarker.anchor` groups armies standing on (or not yet left) a province; WorldMap passes per-province counts to ProvinceMarks. Touch pieces now use the same size as desktop (the hit area stays larger).
- Tests: `markSlotsNeverOverlap` now runs 1–4 armies with four buildings, construction, goods and name (no two of the boxes overlap); added `marksVisibleThresholds`. Suite 845 pass, 1 fail (the same simpleAi timeout); tsc clean.
- Not done: I3 left for Task 7. Goods at small zoom still sit at the shrunken slot, so a piece on that province can cover it; the tests cover scale 1 only.
