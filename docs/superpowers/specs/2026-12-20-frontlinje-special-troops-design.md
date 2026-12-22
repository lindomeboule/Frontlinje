# Frontlinje: special troops, rivers and harbours — design

Date: 2026-12-20. Builds on the map-table stage (tracks, routes, turning back, war-table look), so it is built after that stage is merged. Branch to be made from master then.

## Why

The user wants battles to depend on more than numbers: terrain, roads, rivers and the sea should matter, and the three new troop types each give a way to use them. They chose engineers, mountain troops and transport ships earlier; in this design round they added rivers drawn on the map ("rita in floder och låt ingenjörerna ha en fördel"), ships that are "betydligt bättre på strider om man möts i vattnet" as an extra option rather than a requirement, and coastal capitals that ships can attack ("Varje provins skall ha en huvudstad som syns tydligt och som även fartyg kan attackera").

## Goals

1. **Engineers:** cross rivers without loss, build field works, turn tracks into roads.
2. **Mountain troops:** strong in mountains and forest, weak on plains, fast on tracks.
3. **Transport ships:** carry armies, far stronger in fights at sea, sail to coastal provinces that are not neighbours, bombard coastal capitals.
4. **Rivers:** the large rivers drawn on the map; crossing one is slower and attacking across one is harder — except with engineers.
5. **Harbour:** a new building, coastal provinces only, where ships are built.

## Non-goals

- Warships, submarines, naval blockades, air units. Later, if wanted.
- Ships taking provinces: only land troops take provinces.
- Making the sea impassable without ships: sea crossings stay open to any army (the user chose ships as an extra option).
- Small rivers and lakes as obstacles.

## Anti-goals

- A unit that is best everywhere: each new type must be clearly worse somewhere.
- Rivers that make the map unreadable or slow phones.
- Copying another game's unit art or stats.

## Constraints

- `src/sim` stays pure and deterministic; old saves and running matches load (new unit types start at 0; new link flags come from the world data on load, as tracks do via `refreshFromWorld`).
- Same scoring, upkeep and food rules as other units unless stated.
- Player text English, British spelling; art as in the map-table spec's revised art direction (rendered 3D sprites).
- Rivers come from Natural Earth's public-domain rivers and lake centrelines at **1:50 million** scale (the 1:110 million set is too sparse to matter for ~60 km provinces); lake centrelines are ignored. Downloading it needs the user's yes (filename, source, size) before planning starts.

## Approaches considered

- **Sea:** (a) ships required to cross the sea; (b) sea crossings stay open, ships are an extra option and dominate fights at sea. **User chose (b).**
- **Engineers' edge:** (a) no rivers, edge on tracks and mountains; (b) draw rivers and give engineers the river edge. **User chose (b), plus tracks and field works.**

## Design

### Troops

| | Built in | Cost | Train time | Attack / defence | Speed | Special |
|---|---|---|---|---|---|---|
| Engineers | barracks | wood 20, iron 10, money 40 | as cavalry | weak (half infantry) | infantry | rivers, field works, track → road |
| Mountain troops | barracks | food 15, money 35 | as cavalry | infantry +10 % | infantry | +50 % in mountain and forest, −25 % on plain; tracks at road speed |
| Transport ship | harbour (new) | wood 40, iron 20, coal 10, money 80 | as artillery | none on land | sails faster than an army marches a sea crossing | carries 10 units; sea combat; bombard |

*(my calls on all numbers — to be tuned in play)*

- **Terrain bonus** of mountain troops applies only to the mountain troops' share of an army's strength, in battles inside a province of that terrain (attacking or defending). On roads between provinces: no bonus.
- **Ships are part of an army** like any unit type. An army can **sail** only if it has ships for all its other units (10 per ship); otherwise it marches as today. Ships in an army on land move with it (carried along the coast — they add nothing on land and are lost if the army is destroyed).
- **Sailing:** an army with enough ships in a coastal province can be ordered to any coastal province **on the same sea** within 1,500 km, measured centre to centre. "Same sea" comes from the world data: each coastal province records which sea basin(s) it touches (computed once in `gen-world` by flood-filling the ocean), so ships cannot sail across land, isthmuses or between two coasts of a country that face different seas. The destination must be enterable as for a march (war, alliance or passage). Sailing is a third route kind besides road and track, with its own length. It is drawn as a wooden boat. *(my calls after the builder check)*
- **Who sees a sailing army:** its owner, allies, and anyone who sees the port it left or the port it is heading to, or any coastal province within 300 km of where it is now.
- **Fights at sea:** every hour, armies at sea (on a sea crossing or sailing) belonging to nations at war fight if they are within 150 km of each other — positions are interpolated along their lines — not only when they share a route. This is what makes ships matter at sea. An army with ships gets +50 % strength at sea; an army without ships gets −75 % at sea. On land, ships give nothing.
- **Bombarding:** a standing order on an army with ships. The player picks one enemy coastal province on the same sea within 300 km of the army (the army may be in a coastal province or at sea). While that holds, once per hour it bombards that province's capital town: damage to enemy armies in that province (as one artillery round per ship, halved by a fortress), −2 morale per hour, and a 10 % chance per hour to damage one building (it goes back to "under construction" at half progress). Cannot take the province. Every coastal province can be bombarded; inland provinces cannot. The order ends when the army moves out of range, the war ends or the player cancels it.

### Rivers

- **Which:** the major rivers from the dataset (roughly the 1:110 million scale set — Danube, Rhine, Volga, Nile, Mississippi, Yangtze and their peers), drawn as blue ink lines in the war-table style, visible from world zoom.
- **Crossing:** a link between neighbours "crosses a river" when the river line cuts the line between the two province centres. Fixed in the world data like tracks (`river: true` on both directions), so the same in every match; generated maps draw a few rivers of their own.
- **Effect:** a step across a river takes 50 % longer. An army that crosses a river straight into a defended province fights at −25 % in its first three battle rounds.
- **Engineers:** an army with at least one engineer per 10 units crosses without delay and without the attack penalty (a pontoon bridge is drawn while it crosses).

### Engineers' other work

- **Field works:** an engineer army standing in its own (or an ally's) province can dig in: after 1 day the province has field works (+25 % defence for the owner; stacks with terrain but not with a fortress — the stronger applies). Field works vanish if the province changes owner.
- **Track → road:** an engineer army standing at one end of a track can improve it: after 3 days the track is **paved**: it stays a separate second route between the two provinces, so players still choose between two ways, but it now has road speed (railway still does not help) and no longer hides armies. Paved tracks are stored in the match state (not the world data), so they survive the world refresh on load. *(my calls: it stays paved for the rest of the match.)*

### Harbour

- New building, coastal provinces only: wood 50, iron 20, money 100, 2 days. Needed to build ships. Shown on the map as the quay at the capital, with a small jetty and boat.

### On the map and in the panel

- New figures in the tin-soldier style: sapper with spade, mountain trooper with alpenstock, wooden transport boat; boats used for any army at sea.
- River lines, pontoon bridge while engineers cross, digging marks for field works, a road drawn over a converted track.
- Recruit grid gets three tiles (locked ones show "Build barracks" / "Build a harbour"); build grid gets the harbour tile on coastal provinces.
- Army card buttons: "Sail to…", "Bombard", "Dig in", "Build road" — shown only when they apply.

## Done when

- The three troop types, the harbour and rivers exist in the sim with tests for every rule above, old saves load, and the AI recruits and uses them at least simply (engineers with river crossings, mountain troops in mountain countries, ships when its capital is coastal and an enemy is overseas).
- Rivers and the new figures show on the map at 1280×800 and 375×667 without slowing phones below the map-table stage's bar.

## Left to the builder

- Data format for rivers in `worldData.json`, river simplification level, how generated maps draw rivers.
- AI heuristics beyond the minimum above.
- Exact drawings.

## Revision note (2026-12-22)

- Art direction changed after this spec was approved: figures, buildings and field works are rendered 3D sprites (see the map-table spec, "Art direction (revised after style samples)"). New sprites: engineer, mountain, harbour, harbour_build, fieldworks, pontoon; the transport ship and boats at sea use the existing ship sprite. River lines, the pontoon bridge and the paved road stay drawn in code as lines.
- Same sea: the world data lists, for each coastal province, the coastal provinces reachable by water within 2,000 km of sailing and within 1,500 km centre to centre (`sails`), instead of named basins. Straits narrower than 10 km in the 1:110m outline count as closed.
