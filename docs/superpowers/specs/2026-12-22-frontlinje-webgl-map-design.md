# Frontlinje: the world map in WebGL

**Why.** The map is SVG over canvas. On a desktop (RTX 2060, 1600 × 900) a zoom and drag runs at 21 frames a second with stalls of
half a second, and the building stage will add more to it. A prototype in WebGL2 ran the same movements at the screen's own rate and
looked better. The user approved the look and asked for it in the game, desktop first, with the phone still working.

**Goals.** Everything today's map shows and answers to, drawn by the GPU: nation colours and the three map modes, friend and foe,
fog, roads, tracks, paved tracks, sea links, rivers, towns, harbours, names, goods, buildings, construction, field works, armies with
badge, time left, split, arrow, route and goal, battles, pontoons, digging, selections, candidates, track clicks. Relief, living sea,
armies that glide between steps. Wheel, drag, WASD and arrows; pan and pinch on touch.

**Not now.** New rules or orders, right-click orders, a tilted 3D view, day and night.

**Approaches.** (1) WebGL for the land only, SVG pieces on top: least work, but the pieces are what makes the SVG slow. (2) A library
such as PixiJS: a new dependency for sprites, while lines, land and sea would still be our own shaders. (3) Raw WebGL2 for all of the
map, as in the prototype: chosen.

## Shape

- `WorldMap` keeps its props. It picks `GlWorldMap`, or `SvgWorldMap` (today's map, untouched) when WebGL2 is missing, runs on the
  processor only, or fails to start.
- `src/game/glmap/`: `geom` (triangles, border edges), `camera` (pure), `layout` (pure: what stands where on screen, from the same
  rules as the SVG layers), `atlas` (pictures and text on one texture), `shaders`, `gpu`, `renderer`, `GlWorldMap`.
- One renderer is kept and handed from screen to screen (start screen, lobby, game): it is built once per page.
- Province state (owner, colour, friend or foe rim, fog, candidate) is a small data texture: a conquest or a change of fog rewrites
  a few bytes. Borders and roads look it up in the vertex shader. The soft rim along a border is a baked distance map, redone only
  round a province that changed hands.
- It draws when something moves; at rest the sea moves at 20 frames a second on a desktop and stands still on a phone and with
  reduced motion.

## Rules of the picture

- Neutral armies show from 10 km a pixel and closer (always when fighting or selected); own, allied and hostile ones always.
- Towns are left out when more than 16 km fit in a pixel. Nation names fade as they grow past 46 px.
- A lost graphics context rebuilds the renderer (once the page is in view); the third loss within two minutes brings the SVG map.

## Tests

Pure parts by unit test (triangle areas, border sides, camera limits and anchor, layout: what shows at which zoom, room for pieces).
The rest in a real browser: both apps, all modes, desktop and phone sizes, and the frame rate against today's map.
