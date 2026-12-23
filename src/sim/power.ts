// How strong a unit is, and what it is good against: the numbers shown to the player are the ones the battles use.
import { ATTACK_PER_UNIT, DEFENSE_PER_UNIT } from './balance';
import { LAND_UNIT_TYPES, SEA_UNIT_TYPES, UNIT_TYPES, type Terrain, type UnitType } from './types';

/** percent more damage to a kind of unit it is good against */
export const EDGE_PERCENT = 50;
export const STRONG_AGAINST: Record<UnitType, readonly UnitType[]> = {
  infantry: ['cavalry'],
  cavalry: ['artillery'],
  artillery: ['infantry', 'armored', 'tank'],
  armored: ['cavalry', 'infantry'],
  mountain: ['infantry'], // in mountains only
  machinegun: ['infantry', 'cavalry'],
  tank: ['infantry', 'machinegun'],
  storm: [],
  train: [],
  engineer: [],
  hero: [],
  ship: [],
  destroyer: ['submarine'],
  submarine: ['ship', 'battleship'],
  battleship: ['destroyer'],
};

/** percent of its strength a unit fights at against these foes (any measure of how many of each): 100 up to 150, by their share */
export function edgePercent(unit: UnitType, foes: Readonly<Record<UnitType, number>>, terrain: Terrain | null): number {
  if (unit === 'mountain' && terrain !== 'mountain') return 100;
  let all = 0, weak = 0;
  for (const t of UNIT_TYPES) all += foes[t];
  for (const t of STRONG_AGAINST[unit]) weak += foes[t];
  return all > 0 ? 100 + Math.floor((EDGE_PERCENT * weak) / all) : 100;
}

type Units = Readonly<Record<UnitType, number>>;
/** land units and warships never fight side by side: an army with troops counts those, a fleet its ships */
const worth = (units: Units, each: Record<UnitType, number>): number =>
  (LAND_UNIT_TYPES.some((t) => units[t] > 0) ? LAND_UNIT_TYPES : SEA_UNIT_TYPES).reduce((s, t) => s + units[t] * each[t], 0);
/** an army's strength as one number: what its units are worth in an attack, with no ground, morale or foe counted in */
export const armyPower = (units: Units): number => worth(units, ATTACK_PER_UNIT);

/** the same when it defends land of its own */
export const armyDefence = (units: Units): number => worth(units, DEFENSE_PER_UNIT);
