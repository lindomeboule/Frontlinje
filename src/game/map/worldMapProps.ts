// What the game tells its map, whichever way the map is drawn.
import type { MapGuide } from '../guide';
import type { Aim } from '../input';
import type { Terrain } from '../../sim/types';
import type { World } from '../../world/world';
import type { Order } from '../../sim';
import type { FlagDesign } from '../../sim/looks';
import type { DragPlan } from './dragMarch';
import type { MapId } from '../../world/scenarios';
import type { ArmyMarker } from '../mapModel';
import type { MapPlace } from '../mapSearch';
import type { FlightMark, ProvinceMark } from './marks';
import type { MapSign } from '../ui/Signs';
import type { MapMode, Side } from './relations';

export interface WorldMapProps {
  /** which map is played: what of the world it shows, the names, flags and regions on it */
  map?: MapId;
  world: World;
  /** owner nation of each province */
  owners: number[];
  /** colour of each nation */
  colors: string[];
  player: number | null;
  /** how each nation stands to the player (friend or foe): hatching, washes and borders; the map modes need it */
  sides?: Side[];
  /** what every province shows by its capital: goods, buildings, construction */
  marks?: ProvinceMark[];
  /** drones in the air */
  flights?: FlightMark[];
  /** what allies have marked for each other: a small flag with words by the town */
  signs?: readonly MapSign[];
  /** the map mode, when the parent keeps it (otherwise the map does) */
  mapMode?: MapMode;
  onMapMode?(mode: MapMode): void;
  selectedNation: number | null;
  selectedProvince: number | null;
  /** flags of players' own, by nation */
  banners?: (FlagDesign | undefined)[];
  /** names to show for each nation (defaults to the world's names) */
  nationNames?: string[];
  onSelect(province: number | null): void;
  /** extra text for the hover tooltip, under the names */
  describe?(province: number): string | undefined;
  /** a counter: when it changes the map flies to the player's land */
  focusPlayer?: number;
  /** a counter: when it changes the map flies to the selected army */
  focusArmy?: number;
  /** the first steps: a spot to point at */
  guide?: MapGuide;
  /** px at the bottom that something lies over */
  covered?: number;
  /** a place that was searched for: the map flies there, to the whole country or to the town */
  place?: MapPlace | null;
  /** armies to draw, in map km */
  armies?: ArmyMarker[];
  selectedArmy?: number | null;
  onArmyClick?(id: number): void;
  /** an own army is being dragged over this point (map km): what letting go there would do */
  onArmyDrag?(id: number, at: [number, number], kmPerPx: number, province: number | null): DragPlan | null;
  onArmyDrop?(order: Order): void;
  /** a box was drawn, with the button or with Shift: the own armies in it */
  onBox?(ids: number[]): void;
  /** the next drag draws a box instead of moving the map; without it the map keeps count itself */
  boxing?: boolean;
  onBoxing?(on: boolean): void;
  /** touch screen: taps go through a TapTracker (pan and pinch stay with d3-zoom), no hover tooltip, no zoom buttons, bigger army hit areas */
  touch?: boolean;
  /** touch only: a tap on sea or outside land */
  onTapEmpty?(): void;
  /** provinces hidden from the player: drawn under a veil of fog */
  fogged?: ReadonlySet<number>;
  /** terrain of every province in this match (light and shade over hills and mountains) */
  terrain?: Terrain[];
  /** the capital province of each nation (defaults to the start capitals) */
  nationCapitals?: number[];
  /** tracks paved into roads (they are drawn as roads), lower id first */
  paved?: readonly (readonly [number, number])[];
  /** provinces with a harbour the player can see: it stands by the capital in the quay's place */
  harbours?: ReadonlySet<number>;
  /** provinces an order being aimed (sail, bombard, build road) can end on: lit with a gold wash and edge */
  candidates?: ReadonlySet<number>;
  /** desktop: a click on a track line leaving the selected army's province, with the province it leads to */
  /** the right mouse button (or a finger, on a screen without one, with an army chosen): where the chosen army is to go */
  onOrder?(aim: Aim): void;
}
