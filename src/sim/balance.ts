import type { Terrain, UnitType } from './types';

export const STEPS_PER_HOUR = 6;
export const STEPS_PER_DAY = 144;
export const UNIT_HP = 10;
/** 4 km/h */
export const SPEED_M_PER_STEP: Record<UnitType, number> = { infantry: 667 };
/** hp damage per unit and combat round */
export const ATTACK_PER_UNIT: Record<UnitType, number> = { infantry: 2 };
/** percent */
export const DAMAGE_ROLL_MIN = 80;
export const DAMAGE_ROLL_MAX = 120;
/** percent less damage taken by the owner of the province */
export const TERRAIN_DEFENSE: Record<Terrain, number> = { plain: 0, coast: 0, forest: 25, mountain: 50 };
export const START_UNITS = 5;
export const START_MORALE = 80;
export const CONQUERED_MORALE = 25;
export const MORALE_PER_DAY = 5;
export const MORALE_CAP = 80;
export const CAPITAL_UNITS_PER_DAY = 1;
export const VICTORY_PERCENT = 60;
export const MAX_EVENTS = 200;
export const PROVINCE_SPACING_KM = 60;
