// How strong a unit is, and what it is good against: the numbers shown to the player are the ones the battles use.
import { ATTACK_PER_UNIT, DEFENSE_PER_UNIT } from './balance';
import { LAND_UNIT_TYPES, UNIT_TYPES, type Terrain, type UnitType } from './types';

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
  ship: [],
};

/** percent of its strength a unit fights at against these foes (any measure of how many of each): 100 up to 150, by their share */
export function edgePercent(unit: UnitType, foes: Readonly<Record<UnitType, number>>, terrain: Terrain | null): number {
  if (unit === 'mountain' && terrain !== 'mountain') return 100;
  let all = 0, weak = 0;
  for (const t of LAND_UNIT_TYPES) all += foes[t];
  for (const t of STRONG_AGAINST[unit]) weak += foes[t];
  return all > 0 ? 100 + Math.floor((EDGE_PERCENT * weak) / all) : 100;
}

/** an army's strength as one number: what its units are worth in an attack, with no ground, morale or foe counted in */
export const armyPower = (units: Readonly<Record<UnitType, number>>): number => UNIT_TYPES.reduce((s, t) => s + units[t] * ATTACK_PER_UNIT[t], 0);

/** the same when it defends land of its own */
export const armyDefence = (units: Readonly<Record<UnitType, number>>): number => UNIT_TYPES.reduce((s, t) => s + units[t] * DEFENSE_PER_UNIT[t], 0);
