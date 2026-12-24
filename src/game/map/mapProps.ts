// The map props of a running game, built in one place: the single-player app and the match app both use it,
// so a prop added for one (terrain decoration, say) cannot be forgotten in the other.
import type { NationView } from '../../sim';
import { dragPlan } from './dragMarch';
import { flightMarks } from './marks';
import type { World } from '../../world/world';
import type { Selection } from '../input';
import type { ArmyMarker, WorldMapProps } from '../WorldMap';

export interface GameMapParts {
  world: World;
  owners: number[];
  colors: string[];
  sides: WorldMapProps['sides'];
  marks: WorldMapProps['marks'];
  terrain: WorldMapProps['terrain'];
  fogged: ReadonlySet<number>;
  /** provinces with a harbour the viewer can see (see `harbourProvinces`) */
  harbours?: ReadonlySet<number>;
  /** provinces the order being aimed can end on */
  candidates?: ReadonlySet<number>;
  selection: Selection;
  focus: number;
  place?: WorldMapProps['place'];
  markers: ArmyMarker[];
  /** what allies have marked for each other */
  signs?: WorldMapProps['signs'];
  describe?: WorldMapProps['describe'];
  onSelect: WorldMapProps['onSelect'];
  onArmyClick: NonNullable<WorldMapProps['onArmyClick']>;
  onOrder: NonNullable<WorldMapProps['onOrder']>;
  onArmyDrop: NonNullable<WorldMapProps['onArmyDrop']>;
  onBox?: WorldMapProps['onBox'];
  preferTracks: boolean;
  guide?: WorldMapProps['guide'];
}

/** `view` is null before the match has a first view: the map then shows the land alone */
export function gameMapProps(view: NationView | null, p: GameMapParts): WorldMapProps {
  return {
    map: view?.map,
    world: p.world,
    owners: p.owners,
    colors: p.colors,
    player: view?.me ?? null,
    sides: p.sides,
    marks: p.marks,
    flights: view ? flightMarks(view) : undefined,
    signs: p.signs,
    terrain: p.terrain,
    fogged: p.fogged,
    paved: view?.paved,
    harbours: p.harbours,
    candidates: p.candidates,
    selectedNation: p.selection.province === null ? null : p.owners[p.selection.province],
    selectedProvince: p.selection.province,
    onSelect: p.onSelect,
    focusPlayer: p.focus,
    place: p.place,
    describe: p.describe,
    nationNames: view?.nations.map((n) => n.name),
    banners: view?.nations.map((n) => n.flag),
    armies: p.markers,
    selectedArmy: p.selection.army,
    onArmyClick: p.onArmyClick,
    nationCapitals: view?.nations.map((n) => n.capital),
    onOrder: p.onOrder,
    onArmyDrag: (id, at, kmPerPx, province) => {
      const army = view?.armies.find((a) => a.id === id);
      return view && army ? dragPlan(view, army, at, kmPerPx, province, p.preferTracks) : null;
    },
    onArmyDrop: p.onArmyDrop,
    onBox: p.onBox,
    guide: p.guide,
  };
}

/** the provinces whose harbour the viewer can see (the view leaves out the buildings of provinces out of sight) */
export function harbourProvinces(view: NationView): Set<number> {
  const out = new Set<number>();
  for (const p of view.provinces) if (p.buildings.includes('harbour')) out.add(p.id);
  return out;
}
