import type { Building, MatchRules, Resource, Stock, Terrain, UnitType } from './types';

export const STEPS_PER_HOUR = 6;
export const STEPS_PER_DAY = 144;
export const UNIT_HP = 10;
/** 4, 8, 3 and 12 km/h */
export const SPEED_M_PER_STEP: Record<UnitType, number> = { infantry: 667, cavalry: 1333, artillery: 500, armored: 2000 };
/** hp damage per unit and combat round */
export const ATTACK_PER_UNIT: Record<UnitType, number> = { infantry: 2, cavalry: 3, artillery: 5, armored: 5 };
/** the same, for units fighting in a province their own nation owns */
export const DEFENSE_PER_UNIT: Record<UnitType, number> = { infantry: 2, cavalry: 1, artillery: 2, armored: 3 };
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
export const VICTORY_PERCENT = 60;
/** a nation winning together with allies must itself hold at least this percent */
export const VICTORY_OWN_PERCENT = 30;
export const MAX_EVENTS = 200;
/** a game of many nations keeps this many events per nation instead, if that is more */
export const EVENTS_PER_NATION = 8;
export const PROVINCE_SPACING_KM = 60;

// ---- economy ----
type Cost = Partial<Stock>;
export const START_STOCK: Stock = { food: 60, wood: 60, iron: 40, coal: 30, oil: 20, money: 200 };
/** per province and day at 100 % morale */
export const RESOURCE_PER_DAY = 10;
export const MONEY_PER_DAY = 10;
/** percent more of the province's resource with a factory */
export const FACTORY_BONUS = 50;
export const FOOD_PER_UNIT_PER_DAY = 1;
/** morale lost per day in every province of a nation that cannot feed its units */
export const STARVING_MORALE_LOSS = 10;
/** starvation alone never pushes morale below this */
export const STARVING_MORALE_FLOOR = 40;
/** percent of the units a nation cannot feed that desert each day (at least one) */
export const DESERTING_PERCENT = 50;
export const UPRISING_BELOW_MORALE = 20;
export const UPRISING_CHANCE = 25;
export const BUILDING_COST: Record<Building, Cost> = {
  barracks: { wood: 40, money: 60 },
  factory: { wood: 40, iron: 50, coal: 30, money: 150 },
  fortress: { wood: 60, iron: 40, money: 120 },
  railway: { wood: 30, iron: 60, coal: 40, money: 150 },
};
export const BUILDING_STEPS: Record<Building, number> = { barracks: 144, factory: 288, fortress: 288, railway: 288 };
export const UNIT_COST: Record<UnitType, Cost> = {
  infantry: { food: 10, money: 20 },
  cavalry: { food: 20, money: 40 },
  artillery: { iron: 30, coal: 10, money: 60 },
  armored: { iron: 30, oil: 30, money: 90 },
};
export const UNIT_STEPS: Record<UnitType, number> = { infantry: 144, cavalry: 216, artillery: 288, armored: 432 };
export const UNIT_NEEDS: Record<UnitType, Building> = { infantry: 'barracks', cavalry: 'barracks', artillery: 'factory', armored: 'factory' };
/** percent less damage taken by the owner of a province with a fortress */
export const FORTRESS_DEFENSE = 40;
/** armies leaving one of their own provinces with a railway move this many times faster */
export const RAILWAY_SPEED = 2;
/** chance in percent for each resource, by terrain; rows add up to 100 */
export const RESOURCE_ODDS: Record<Terrain, Record<Resource, number>> = {
  plain: { food: 70, wood: 15, iron: 0, coal: 0, oil: 15 },
  forest: { food: 20, wood: 60, iron: 0, coal: 20, oil: 0 },
  mountain: { food: 0, wood: 0, iron: 50, coal: 40, oil: 10 },
  coast: { food: 45, wood: 15, iron: 10, coal: 10, oil: 20 },
};

/** a proposal can be answered for this many days */
export const DAYS_PROPOSAL_LASTS = 2;
/** the most of one good a trade may move */
export const TRADE_MAX = 10000;
/** changes to what a nation thinks of another */
export const OPINION_WAR_DECLARED = -40;
export const OPINION_TREATY_BROKEN = -30;
export const OPINION_PROVINCE_TAKEN = -10;
export const OPINION_REJECTED = -2;
export const OPINION_TRADE = 5;
export const OPINION_COMMON_ENEMY_PER_DAY = 2;
export const OPINION_MAX = 100;

export const CONQUEST_RULES: MatchRules = { victory: 'conquest', lastDay: null, maxAllies: null };
export const SCORE_RULES: MatchRules = { victory: 'score', lastDay: 80, maxAllies: 3 };
/** single player: points like a match, no last day, and a computer nation can win too */
export const SOLO_RULES: MatchRules = { victory: 'score', lastDay: null, maxAllies: 3, aiCanWin: true };

/** daily score: every part is worth at most SCORE_PART_MAX */
export const SCORE_PART_MAX = 500;
/** percent of all provinces that counts as a full land score */
export const FULL_LAND_PERCENT = 10;
export const SCORE_BUILDINGS_PER_PROVINCE = 2;
export const SCORE_ARMY_UNITS = 400;
/** net money a day that gives the full economy score */
export const SCORE_INCOME = 500;
/** points a nation needs to win alone, and a group of allies together */
export const SOLO_WIN = 800;
export const ALLIANCE_WIN = 1500;
