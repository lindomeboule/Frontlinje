# WebGL map prototype (throwaway)

A spike that answers one question: how does the world map look and move when it is drawn with WebGL2 instead of SVG and canvas?
It is not part of the game: `npm run build` does not include it and nothing in `src/` imports it. Desktop first (mouse, wheel, keyboard).

Run `npm run dev` and open `/prototype/webgl/`. `?map=current` shows today's `WorldMap` with the same world and armies.
No new dependencies: raw WebGL2.

- `scene.ts`: the world, terrain, armies and nation labels both maps are given
- `geom.ts`: triangles, line segments, curves
- `glMap.ts`: the renderer, camera and input; `shaders.ts`: its shaders
- `main.tsx`: the page, the switch and the measurement (the same synthetic wheel and drag events for both maps)

Not covered: fog, map modes, buildings, sailing, touch, conquests, a fallback for browsers without WebGL2.
