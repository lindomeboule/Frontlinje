// The map props of a running game, built in one place: the single-player app and the match app both use it,
// so a prop added for one (terrain decoration, say) cannot be forgotten in the other.
import type { NationView } from '../../sim';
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
  selection: Selection;
  focus: number;
  markers: ArmyMarker[];
  describe?: WorldMapProps['describe'];
  onSelect: WorldMapProps['onSelect'];
  onArmyClick: NonNullable<WorldMapProps['onArmyClick']>;
  onTrackClick: NonNullable<WorldMapProps['onTrackClick']>;
}

/** `view` is null before the match has a first view: the map then shows the land alone */
export function gameMapProps(view: NationView | null, p: GameMapParts): WorldMapProps {
  return {
    world: p.world,
    owners: p.owners,
    colors: p.colors,
    player: view?.me ?? null,
    sides: p.sides,
    marks: p.marks,
    terrain: p.terrain,
    fogged: p.fogged,
    selectedNation: p.selection.province === null ? null : p.owners[p.selection.province],
    selectedProvince: p.selection.province,
    onSelect: p.onSelect,
    focusPlayer: p.focus,
    describe: p.describe,
    nationNames: view?.nations.map((n) => n.name),
    armies: p.markers,
    selectedArmy: p.selection.army,
    onArmyClick: p.onArmyClick,
    nationCapitals: view?.nations.map((n) => n.capital),
    onTrackClick: p.onTrackClick,
  };
}
