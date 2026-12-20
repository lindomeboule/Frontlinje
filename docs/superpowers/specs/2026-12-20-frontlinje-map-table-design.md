# Frontlinje: tracks, army figures and the map table — design

Date: 2026-12-20. Branch `karta` (worktree `frontlinje-karta`), built **after** the English translation is merged to master, because both change `WorldMap.tsx` and the phone shell.

## Why

The user finds the map "very flat and boring": roads are invisible, an army is "just a square", and nothing on the map shows what a province produces. They want clearer roads with several ways through the land that **armies can choose between**, army markers that show what an army is made of, visible province goods, and a map with depth — a look of its own, not a copy of any other game (a screenshot of another genre game was shown only as a hint of how busy and readable a map can be).

## Goals

1. **Tracks (gameplay).** Besides the main road between neighbouring provinces, some neighbours are also joined by a track (forest or mountain). An army chooses main road or track when ordered to march.
2. **Army figures.** Each army shows what it mostly consists of and how many units it has; zoomed in, how many of each type.
3a. **Buildings on the map.** A province's finished buildings show as small drawings by its capital; construction shows too.
3b. **An illustrated side panel.** The country panel, province card and army card get pictures in the same drawn style, so the side menu stops looking like a plain form.
3c. **Friend and foe at a glance.** You see at once which countries you are at war with and which are your allies, on the land and on every army.
3. **Goods on the map.** Each province's existing resource (food, wood, iron, coal or oil — five, unchanged) is shown on the map, with a map mode that highlights goods.
4. **The map table look.** A 1910 general-staff war table: watercolour countries with pen borders, ink roads and town dots with hand-lettered names, painted sea with little drawn waves, ink symbols for mountains and forest, tin/wood game pieces for armies, pencil-drawn march arrows, soft shadow giving depth.

## Non-goals

- Real 3D (WebGL, three.js). It would rebuild the map and weigh down phones. Depth is painted (shadows, light edge, figure shadows) in the existing SVG.
- More than five goods. The user chose to keep the five and make them visible; more goods can come later.
- Towns inside provinces as places armies stop, fight or capture. Towns are drawing only.
- Engineers, mountain troops and transport ships. They are the next stage; this design only leaves room for them (see Later).

## Anti-goals

- Looking like Supremacy 1914 or any other game: no photoreal soldier figures, no flag banners in its style, no uppercase town names with drop shadows, no copied colours or icons.
- A map that is busier than it is readable: at world zoom it must read as clearly as today.
- Phones that stutter: the map must pan and zoom as smoothly as now on a mid-range phone.

## Constraints

- `src/sim` stays pure and deterministic; old saved games and matches must still load (a missing field means "main road").
- The view rules stay: a nation sees its own land, its neighbours and where its armies are; allies share sight.
- Mobile shell (bottom sheet, target mode) keeps working; all new text English.
- Original art made in code (SVG shapes, filters); no downloaded image packs.

## Approaches considered

For "several roads that armies choose between" three ways were laid out:
1. **Several routes between neighbours** — a main road always, plus a track between some neighbours; tracks are slower but hidden. **Chosen by the user** ("kör 1"): real choices without rebuilding provinces, and it fits the planned engineers and mountain troops.
2. Towns inside provinces as waypoints where battles happen and provinces are taken — most depth, but it changes combat, conquest, score and the phone view. Not chosen.
3. Buildable road quality only — simple, but a choice of where to build rather than which way to march. Not chosen.

For the look: real 3D was ruled out (weight, rebuild); the user approved the map-table style ("kör på det").

## Design

### Tracks

- **Where.** About half of all land links between neighbours get one track. Which links have one is fixed by the world data (chosen once from geometry and a fixed seed), so every match on the world map has the same tracks and the client can rebuild them like it rebuilds neighbours today. Terrain stays rolled per match, so a track's kind — forest or mountain — is derived at runtime from the match's terrain at its two ends (mountain if either end is mountain, else forest). Generated maps (mapgen) choose tracks from their own seed. Sea links never get tracks. *(my call, after the builder check: terrain is not in the world data)*
- **Speed.** Half the speed of the main road for every unit type. A railway does not speed up a track. *(my call)*
- **Hidden (a sneak route).** An army on a track is seen only by its owner and its allies until it has covered three quarters of the track; for the last quarter it is also seen by whoever sees the province it is heading to. Everyone else — including the target and neighbours who would see an army on the main road — does not see it before then. An army standing still in a province is seen as today. *(user chose: hidden even from the target)*
- **Surprise.** An army arriving by track that starts a battle in the target province gets **+25 % attack** in that battle's first round. *(my call; tune in play)*
- **Battles on the way.** Two armies only meet on the way if they use the same route (same road or same track).
- **Orders.** The march order gets an optional `route: 'road' | 'track'` per step; missing means road. Pathfinding still picks the provinces; the player can switch each step that has a track. A whole-path toggle "Prefer tracks" picks the track wherever one exists. *(my call)*
- **On the map.** Main roads always drawn as brown ink lines centre to centre (gently curved), tracks as thin dashed lines bent away from the road so both are visible. The selected army's route lights up; a track step shows dashed.
- **Choosing, desktop.** When an army is selected and you hover a neighbour that has a track, both routes highlight; click the line you want, or click the province for the road. **Phone.** In target mode, a target with a track shows two buttons in the sheet: "Main road" and "Track" (with travel time each).
- **Later, with special troops.** Engineers can turn a track into a road; mountain troops move on tracks at road speed. The data keeps track type (forest/mountain) so these rules slot in.

### Where an army is going and when it arrives

The user: "Jag vill även att vi visar vart en trupp är på väg och hur lång tid det är kvar på marchen". The army card already says "Marching to X, arriving in N h"; the map does not. *(my calls)*
- **On the map, your own and your allies' marching armies:** the whole route to the goal is drawn as a pencil line (dashed on tracks), always — not only when selected — and ends in a small flag at the goal with the time left, e.g. "Paris · 5 h". Next to the piece a small tag shows the time left too. At world zoom only the flag and time show; the line appears from middle zoom so the map stays readable.
- **Enemy and neutral armies:** only an arrow toward the next province, as far as you can see it — never their goal or time (you cannot know their orders).
- **Time left** counts every step on its route (road or track, railway where it applies) and updates every refresh; under one hour it reads "under 1 h". Battles on the way are not predicted.
- **Phone:** the Armies list shows goal and time left for each marching army; in the sheet the army card shows them as today.

### Turning back

The user: "Man måste kunna avbryta en march och gå tillbaka också." Today "Halt" lets the army finish the step it is on and stop in the next province. New order **Turn back** *(my calls on how)*:
- The army turns round where it stands on the road or track and marches back to the province it came from, by the same route, covering only the distance it has already gone (at the speed of that route). The rest of its planned path is dropped.
- It works at any point of a step, also on a track; a hidden track army stays hidden on the way back on the same rule (by distance covered on the track).
- Not while the army is in battle ("The army is in battle."), and not for an army standing in a province (nothing to turn back from; "The army is not marching.").
- An army that turns back gets no surprise bonus.
- Buttons: "Turn back" next to "Halt" on the army card and in the phone sheet; on the map the route line points back to the start.

### Army figures

- Each army is a small painted game piece standing on the map: the figure of its **largest unit type** — infantryman, horseman, field gun or armoured car — in the owner's colour, with a little pennant showing the **total units**.
- Zoomed in past a set level, a row under the piece shows units per type with tiny symbols, e.g. `8 · 3 · 1 · 0`.
- **Fog of war by distance** (user: "se fiendens armeer när man är tillräckligt nära … när båda är tillräckligt nära så skall man kunna se vilka trupper man möter"). Enemy and neutral armies you can see at all come in two kinds *(my calls on the distances)*:
  - **Far:** a plain grey figure with a size band on the pennant — small (1–5 units), medium (6–15), large (16+). No split, no exact number.
  - **Near** — one of your or your allies' armies is in the same province, a neighbouring province, or marching on a link that touches it: the right figure, the exact total and, zoomed in, the split per type; the army card shows the split too (no orders).
  - Neither is sent more than it shows: the view leaves out the split and exact number for far armies. Allies always see everything.
- In battle: two small crossed swords over the piece. Marching: a pencil arrow toward the next step.
- Pieces keep a fixed screen size at any zoom, like today's pills, and keep big touch targets on phones.

### Friend and foe at a glance

The user showed a desktop screenshot of another genre game where allies are blue and enemies red, and wants the same clarity. Ours, in the war-table style *(my calls on the drawing)*:
- **Always on, over the nation colours:** land of nations you are at war with gets red pencil hatching and a red ink border; allies' land a light blue wash with a blue border; your own land a thin gold edge. Neutral (peace, passage) land is unchanged.
- **Armies:** each piece stands on a small round base — red for enemies, blue for allies, gold for your own, plain wood for neutrals — so a piece reads as friend or foe even where the land around it belongs to someone else. The pennant keeps the owner's colour.
- **Map mode "Friends & foes"** (next to "Nations" and "Goods"): nation colours give way to four flat washes — gold (you), blue (allies), red (at war), pale parchment (everyone else) — for a quick look at the front.
- Relations come from what the view already sends (`relation` per nation); when a relation changes, the map updates within the same refresh.

### Sea links

Sea crossings (links over water, already in the world data) are drawn as thin dashed blue lines; an army crossing follows that line. No tracks at sea. *(my call)*

### Goods on the map

- A small ink icon by each province's capital dot: wheat sheaf (food), log (wood), iron bar (iron), coal heap (coal), oil barrel (oil).
- Provinces you own that have a factory show a small "×2"-style mark (whatever the factory multiplier is).
- **Map mode "Goods"** (a toggle next to the zoom buttons; in the phone's Map tab menu): country colours fade, goods icons grow and glow, so you see at once where oil or iron is.

### Buildings on the map

Drawn by the province's capital dot in the same ink-and-watercolour style, small at middle zoom and clearer close up *(my call on the drawings)*:
- **Barracks:** a low hut with a pennant in the owner's colour.
- **Factory:** a brick hall with a chimney and a thin curl of smoke.
- **Fortress:** a star-shaped earthwork drawn around the capital dot.
- **Railway:** railway lines (ink line with cross-ties) along the roads leaving the province.
- **Under construction:** the outline in pencil with a little scaffold, filling in as it nears completion.
- Visible to whoever sees the province (a fortress you can see is information about defence). At world zoom only fortresses show, as a thickened ring.

### The illustrated side panel

The side panel (desktop) and the bottom sheet (phone) get pictures drawn in code in the same style as the map, so panel and map look like one game *(my call)*:
- **Country panel:** a header vignette per tab — overview: the nation's capital with its flag; economy: a market and warehouse; politics: a council hall; diplomacy: a desk with sealed letters. The nation colour tints each vignette.
- **Goods and money:** each figure gets its goods icon (the same as on the map), larger, with the day's change beside it.
- **Province card:** a small landscape picture by terrain (plain, forest, mountain, coast) with its goods icon and its buildings drawn in, like a view of that province; buildable buildings shown as cards with their drawing, cost and time.
- **Army card:** the unit figures (the same as on the map) in a row with their counts, larger, instead of a text list; recruiting shows the figure being trained.
- **Paper:** keeps its newspaper look; headlines may get a small engraving-style picture by event type (battle, treaty, conquest).
- **Overview tab, concretely** (the user's example of a dull panel: a province with a text line, four grey "Build" rows saying "You can't afford it" and four grey "Recruit" rows saying "Needs barracks"):
  - Province header: a landscape strip of the province (terrain, its buildings, goods icon), with place, terrain, food per day and morale as icon chips over it.
  - **Build:** a 2×2 grid of picture tiles — each building's drawing, its name, its cost as goods icons with numbers, build time. What you lack is shown on the tile: the missing goods in red ("needs 20 more iron"), not a bare "You can't afford it". Built ones show a check; one under way shows progress.
  - **Recruit:** a 2×2 grid of unit tiles with the unit figure, attack / defence / speed as three short bars, cost and time. Locked units show the figure greyed with a small padlock and what unlocks it ("Build barracks").
  - Provinces and armies at the bottom as tiles with a small picture (a map fragment, a group of figures).
- **Phone top bar:** today it shows only money. It gets money plus the five goods, each as its goods icon with a short amount (e.g. 8.4k), red when running low; tapping it opens the economy tab. (The user showed a phone screenshot of another genre game with a resource row on top; the row is a genre convention, the look stays ours.) *(my call)*
- Panels keep today's tabs and phone sizes; pictures must not push key numbers below the fold on a 375×667 phone.

### Art direction (revised after style samples)

The user rejected the code-drawn kit ("bättre grafik än så"), then a painted look that was too detailed, then a simple cartoon look ("jättefula"). They picked rendered 3D miniatures with muted colours, in the same genre style as screenshots they showed of another game ("inga kopior, men ändå i stil med detta"), and asked to fit the map to them ("anpassa kartan därefter"). This section overrides the ink, watercolour, parchment and wood-table descriptions elsewhere in this spec where they conflict.

- **Sprites:** units, buildings, construction stages, towns, quay, goods, terrain decoration, battle smoke and a troop ship are rendered images made for this game in Magnific, committed under `public/art/256/` and `public/art/128/` (PNG, transparent, object standing on the bottom edge). Phones and small pieces use 128, desktop close zoom 256. Our own uniform (grey-green coat, round helmet), our own buildings; no other game's assets, flags or emblems.
- **Unit sprites:** infantry, cavalry, artillery (cannon), armoured car; `unknown` (dark grey figure) for far armies under fog of war. Pieces stand directly on the map with a soft shadow, no base or disc. Friend or foe is shown by the number badge colour (gold own, blue ally, red enemy, light grey neutral) and the land colours, not by a base.
- **Number badge:** a small shield-shaped tag above the piece with the total (or the size band for far armies).
- **Buildings:** barracks, factory, fortress, railway station sprites by the province capital; each has a "_build" sprite used while under construction, with a thin progress bar.
- **Towns:** province capital = the capital sprite (larger for a nation's capital); small towns = the town sprite; coastal capitals add the quay sprite.
- **Map surface:** calm, light, flat land colours per nation (today's colours, lightened and desaturated), white thin lines between provinces, a darker line between nations, light blue-grey sea. No paper grain, no wood table.
- **Roads and tracks:** roads as grey lines with short cross-ties (railway-like, as in the approved sample); tracks thin grey dashed; sea links dashed blue-grey.
- **Terrain decoration:** forest, mountains and hills sprites scattered by terrain at closer zooms, drawn once on the static canvas layer.
- **Panels:** the side panel and phone sheet use the same sprites (unit tiles, building tiles, goods icons, province header with its capital and terrain sprites); goods icons in the top bar are the goods sprites at 128.
- **Speed:** sprites are decoded once into image bitmaps; the static layer (land, sea, decoration) is drawn once to a canvas and redrawn only on conquest; the phone 30 fps rule stands.

### The map table look

- **Table:** the map sits on a dark wood table; the land and sea sheet casts a soft shadow onto it at the edges.
- **Countries:** watercolour fills (today's nation colours, softened, with a paper grain), strong pen line between nations, thin line between provinces.
- **Land relief:** the existing relief layer stays, plus small ink mountain and tree symbols scattered by terrain.
- **Sea:** painted blue-green paper with small hand-drawn wave marks, darker band along coasts.
- **Province capitals (user: "Varje provins skall ha en huvudstad som syns tydligt"):** every province's capital is drawn as a clear little town symbol (walls and roofs in ink, larger for a nation's capital) at every zoom level, including world zoom; its name shows from middle zoom. Coastal capitals get a small quay, since ships will be able to attack them (special-troops stage).
- **Towns:** besides its capital, each province has and two small town dots placed inside it (seeded); roads pass through them. Names in a hand-lettered serif, small, with a light paper halo — capitals only at closer zooms, towns only very close. Capital names are the province names; small town names are generated English names (names.ts) — drawing only.
- **Light:** one light from the upper left: pieces and the map sheet cast short shadows to the lower right.
- **Level of detail:** at world zoom only borders, country names, roads and pieces; symbols, towns and goods appear as you zoom in, so the world view stays as readable as today.

## Done when

- Tracks exist in the world data and mapgen, change speed, sight and first-round attack as above, can be chosen on desktop and phone, and old saves load.
- Every army shows its figure and total; own armies show the split when zoomed in; enemies never do.
- Goods icons and the Goods map mode work.
- The map has the table look in a side-by-side before/after screenshot at 1280×800 and 375×667, and pans/zooms at 30 fps or more with Chrome's 4× CPU throttle at 375×667. To get there, static layers (table, sea, land fills, relief, symbols) may be drawn once in code onto a canvas or image at load and reused; only borders, roads, pieces and overlays stay live SVG. That still counts as art made in code. *(my call)*
- All tests pass, including new sim tests for track speed, sight, surprise and route choice.

## Base and rollout

Plan against master after the English translation is merged. Server and client are one Railway service built from the same commit, so the new order field and army data roll out together; old matches load with "missing means road".

## Left to the builder

- Exact curves of roads and tracks, icon drawings, colours within the style, zoom thresholds.
- Data format for tracks in `worldData.json` (new links field or a separate list), as long as geometry and ids stay unchanged.
- Whether figures are SVG paths or a small sprite sheet drawn in code.
