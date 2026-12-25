import type { Building, MatchRules, PlaneType, Resource, SpyMission, Stock, Terrain, UnitType } from './types';

export const STEPS_PER_HOUR = 6;
export const STEPS_PER_DAY = 144;
/** hit points of one unit of each kind */
export const UNIT_HP: Record<UnitType, number> = { infantry: 10, cavalry: 12, artillery: 8, armored: 16, engineer: 8, mountain: 10, machinegun: 8, tank: 25, storm: 12, train: 30, hero: 60, ship: 10, destroyer: 14, submarine: 10, battleship: 40 };
/** metres a step: 63, 126, 48 and 180 km/h in game time. Far beyond real marches, on purpose: in the usual pace a country like Sweden is crossed in about two and a half real hours */
export const SPEED_M_PER_STEP: Record<UnitType, number> = { infantry: 10500, cavalry: 21000, artillery: 8000, armored: 30000, engineer: 10500, mountain: 10500, machinegun: 8000, tank: 8000, storm: 10500, train: 21000, hero: 21000, ship: 10500, destroyer: 21000, submarine: 10500, battleship: 10500 };
/** hp damage per unit and combat round */
export const ATTACK_PER_UNIT: Record<UnitType, number> = { infantry: 2, cavalry: 3, artillery: 5, armored: 6, engineer: 1, mountain: 2, machinegun: 2, tank: 9, storm: 5, train: 7, hero: 10, ship: 0, destroyer: 4, submarine: 7, battleship: 9 };
/** the same, for units fighting in a province their own nation owns; for warships: on patrol */
export const DEFENSE_PER_UNIT: Record<UnitType, number> = { infantry: 2, cavalry: 1, artillery: 2, armored: 3, engineer: 1, mountain: 2, machinegun: 5, tank: 6, storm: 2, train: 8, hero: 10, ship: 0, destroyer: 4, submarine: 1, battleship: 10 };
/** percent */
export const DAMAGE_ROLL_MIN = 80;
export const DAMAGE_ROLL_MAX = 120;
/** percent less damage taken by the owner of the province */
export const TERRAIN_DEFENSE: Record<Terrain, number> = { plain: 0, coast: 0, forest: 25, mountain: 50 };
export const START_UNITS = 5;
/** in a game with a levy: the infantry in every province at the start */
export const LEVY_START = 8;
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
export const START_STOCK: Stock = { food: 600, wood: 600, iron: 400, coal: 300, oil: 200, money: 2000 };
/** per province and day at 100 % morale */
export const RESOURCE_PER_DAY = 100;
export const MONEY_PER_DAY = 100;
/** morale lost per day in every province of a nation, for each good that did not last the day (see upkeep.ts) */
export const SHORTAGE_MORALE_LOSS = 5;
/** shortages alone never push morale below this */
export const SHORTAGE_MORALE_FLOOR = 40;
/** percent of the units a nation cannot feed that desert each day (at least one) */
export const DESERTING_PERCENT = 50;
export const UPRISING_BELOW_MORALE = 20;
export const UPRISING_CHANCE = 25;
/** price and time of the first level; the higher ones follow in buildings.ts */
export const BUILDING_COST: Record<Building, Cost> = {
  barracks: { wood: 400, money: 600 },
  factory: { wood: 400, iron: 500, coal: 300, money: 1500 },
  fortress: { wood: 600, iron: 400, money: 1200 },
  railway: { wood: 300, iron: 600, coal: 400, money: 1500 },
  harbour: { wood: 500, iron: 200, money: 1000 },
  works: { wood: 300, money: 800 },
  trade: { wood: 400, money: 1200 },
  hospital: { wood: 400, iron: 100, money: 1000 },
  airdefence: { wood: 200, iron: 400, money: 1200 },
  airfield: { wood: 400, iron: 200, money: 1200 },
};
export const BUILDING_STEPS: Record<Building, number> = { barracks: 144, factory: 288, fortress: 288, railway: 288, harbour: 288, works: 144, trade: 216, hospital: 216, airdefence: 216, airfield: 216 };
export const UNIT_COST: Record<UnitType, Cost> = {
  infantry: { food: 100, money: 200 },
  cavalry: { food: 200, money: 400 },
  artillery: { iron: 300, coal: 100, money: 600 },
  armored: { iron: 300, oil: 300, money: 900 },
  engineer: { wood: 200, iron: 100, money: 400 },
  mountain: { food: 150, money: 350 },
  machinegun: { iron: 200, coal: 50, money: 450 },
  tank: { iron: 600, coal: 200, oil: 400, money: 2000 },
  storm: { food: 200, iron: 200, money: 900 },
  train: { iron: 700, coal: 400, money: 2200 },
  hero: {},
  ship: { wood: 400, iron: 200, coal: 100, money: 800 },
  destroyer: { iron: 300, coal: 200, money: 1200 },
  submarine: { iron: 300, oil: 200, money: 1400 },
  battleship: { iron: 900, coal: 500, money: 3500 },
};
export const UNIT_STEPS: Record<UnitType, number> = { infantry: 144, cavalry: 216, artillery: 288, armored: 432, engineer: 216, mountain: 216, machinegun: 216, tank: 576, storm: 288, train: 576, hero: 0, ship: 288, destroyer: 288, submarine: 360, battleship: 720 };
/** a drone, built like a unit */
export const DRONE_COST: Cost = { wood: 200, iron: 300, oil: 300, money: 1200 };
export const DRONE_STEPS = 288;
/** the planes: strength, hit points, reach, pace, price, time to build, level of the airfield, and what each takes a day */
export const PLANES: Record<PlaneType, { attack: number; defence: number; hp: number; km: number; speedM: number; cost: Cost; steps: number; level: number; oil: number; pay: number }> = {
  scout: { attack: 0, defence: 1, hp: 6, km: 1000, speedM: 100000, cost: { wood: 200, oil: 100, money: 600 }, steps: 144, level: 1, oil: 10, pay: 20 },
  fighter: { attack: 5, defence: 5, hp: 10, km: 400, speedM: 120000, cost: { wood: 200, iron: 200, oil: 200, money: 1100 }, steps: 216, level: 2, oil: 10, pay: 40 },
  bomber: { attack: 8, defence: 1, hp: 12, km: 600, speedM: 80000, cost: { wood: 300, iron: 300, oil: 400, money: 1800 }, steps: 288, level: 3, oil: 20, pay: 70 },
};
/** planes an airfield keeps for each of its levels */
export const AIRFIELD_PLANES = 4;
/** percent chance for each bomber to damage a building, and the morale each takes */
export const BOMBER_BUILDING_CHANCE = 25;
export const BOMBER_MORALE = 2;
/** percent of drones that patrolling fighters catch: for each fighter in reach, and at most */
export const DRONE_CAUGHT_PERCENT = { each: 40, most: 90 };
/** how long and how far round the target scouts show the land */
export const SCOUTED_HOURS = 24;
export const SCOUTED_KM = 200;
/** heroes: the most a nation has out at once, how long one travels, and how many days it is away after a defeat */
export const HEROES_MOST = 3;
export const HERO_TRAVEL_STEPS = STEPS_PER_DAY;
export const DAYS_HERO_AWAY = 5;
/** what each gives, in percent of the usual (work and recruiting: of the usual time) */
export const HERO_PERCENT = { falk: 130, orlov: 140, brandt: 140, moreau: 125, lindqvistRoads: 50, haleSpeed: 150, hale: 125, stahl: 140, varga: 160, finch: 200, okoye: 50, ruiz: 50, vega: 140 } as const;
/** how many buildings, and how many units, may wait in a province while one is being made */
export const QUEUE_PLACES = 2;
/** spies: the most a nation has, the price, the pay a day, and the first day they may be sent abroad */
export const SPIES_MOST = 3;
export const SPY_COST = 1500;
export const SPY_PAY = 50;
export const SPIES_FROM_DAY = 3;
export const SPY_TRAVEL_STEPS = 12 * STEPS_PER_HOUR;
/** percent risk a day of being caught, by mission, and what each guard adds */
export const SPY_RISK: Record<SpyMission, number> = { watch: 10, books: 10, sabotage: 25, unrest: 20 };
export const GUARD_RISK = 15;
/** percent chance a day that sabotage succeeds, and the morale unrest costs a province */
export const SABOTAGE_PERCENT = 50;
export const SPY_MORALE = 5;
/** what a country thinks of one whose spy it has caught */
export const OPINION_SPY = -20;
/** the level a unit's building must have; 1 where it is not listed */
export const UNIT_LEVEL: Partial<Record<UnitType, number>> = { machinegun: 2, armored: 2, tank: 3, storm: 3, train: 3, destroyer: 2, submarine: 3, battleship: 4 };
export const DRONE_LEVEL = 4;
export const UNIT_NEEDS: Record<UnitType, Building> = { infantry: 'barracks', cavalry: 'barracks', artillery: 'factory', armored: 'factory', engineer: 'barracks', mountain: 'barracks', machinegun: 'barracks', tank: 'factory', storm: 'barracks', train: 'railway', hero: 'barracks', ship: 'harbour', destroyer: 'harbour', submarine: 'harbour', battleship: 'harbour' };

// ---- special troops, rivers and the sea ----
/** percent more of the same: mountain troops fight at this strength anywhere */
export const MOUNTAIN_STRENGTH_PERCENT = 110;
/** percent of their strength mountain troops keep, by the terrain of the province they fight in */
export const MOUNTAIN_TERRAIN_PERCENT: Record<Terrain, number> = { plain: 75, forest: 180, mountain: 180, coast: 100 };
/** percent of the length a step takes across a river without engineers */
export const RIVER_STEP_PERCENT = 150;
/** percent of its attack an army keeps in a battle while it crosses a river without a bridge */
export const RIVER_ATTACK_PERCENT = 75;
/** combat rounds the crossing penalty lasts */
export const RIVER_ROUNDS = 3;
/** one engineer unit bridges a river for this many units of the army */
export const UNITS_PER_ENGINEER = 10;
/** percent less damage taken by the owner of a province with field works (the larger of this and the fortress's cut applies) */
export const FIELDWORKS_DEFENSE = 25;
/** steps of work for engineers to dig in, and to pave a track into a road */
/** percent of the cover of a fortress, field works or a dug-in army that storm troops get past, when the attack is theirs alone */
export const STORM_PERCENT = 50;
/** any army can dig itself in where it stands: how long it takes, and the percent less damage it then takes */
export const ENTRENCH_STEPS = 72;
/** percent of its hit points an army loses when it breaks off a battle */
export const RETREAT_LOSS_PERCENT = 10;
export const ENTRENCH_PERCENT = 15;
/** a forced march: percent of the usual pace, and the percent of its hit points an army loses for every quarter of a day of it */
export const FORCED_PACE_PERCENT = 150;
export const FORCED_LOSS_PERCENT = 5;
export const FORCED_LOSS_STEPS = STEPS_PER_DAY / 4;
export const DIG_STEPS = 144;
export const PAVE_STEPS = 432;
/** units one ship carries */
export const SHIP_CAPACITY = 10;
/** the farthest a fleet sails, and the nearest two fleets at sea fight, in km */
export const SAIL_MAX_KM = 1500;
export const SEA_FIGHT_KM = 150;
/** how far warships on patrol reach from their port, how near a submarine must come to be seen, and how many of them one destroyer finds */
export const PATROL_KM = 300;
export const SUBMARINE_SEEN_KM = 100;
export const SUBMARINES_FOUND = 2;
/** percent of their strength land troops fight at on the water: aboard ships, and crossing a strait without any */
export const SHIP_SEA_PERCENT = 10;
export const NO_SHIP_SEA_PERCENT = 25;
/** how far a fleet sees, and how far its ships can bombard, in km */
export const SAIL_SIGHT_KM = 300;
export const BOMBARD_KM = 300;
/** morale a bombarded province loses a day, and the percent chance a day that a building is lost */
export const BOMBARD_MORALE = 2;
export const BOMBARD_BUILDING_CHANCE = 10;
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
export const TRADE_MAX = 100000;
/** changes to what a nation thinks of another */
export const OPINION_WAR_DECLARED = -40;
export const OPINION_TREATY_BROKEN = -30;
/** what every country thinks of one that attacks without a declaration */
export const OPINION_SURPRISE = -15;
/** a promise of peace: for how many game days, and what breaking it costs: morale in the whole country, and the trust of every other */
export const PACT_DAYS = [3, 5, 10] as const;
export const PACT_BROKEN_MORALE = 15;
export const OPINION_PACT_BROKEN = -20;
export const OPINION_PROVINCE_TAKEN = -10;
export const OPINION_REJECTED = -2;
export const OPINION_TRADE = 5;
export const OPINION_COMMON_ENEMY_PER_DAY = 2;
export const OPINION_MAX = 100;

/** morale every province loses when the capital falls (not below the floor), and gets back when it is retaken */
export const CAPITAL_LOST_MORALE = 20;
export const CAPITAL_BACK_MORALE = 10;
export const CAPITAL_MORALE_FLOOR = 15;

export const CONQUEST_RULES: MatchRules = { victory: 'conquest', lastDay: null, maxAllies: null };
export const SCORE_RULES: MatchRules = { victory: 'score', lastDay: 80, maxAllies: 3 };
/** the war grows step by step: level 2 of every building opens on this day, then 3, then 4 */
export const LEVEL_DAYS: [number, number, number] = [5, 12, 22];
/** a new match between players: the same, with secret missions and the event of the day */
export const MATCH_RULES: MatchRules = { ...SCORE_RULES, cards: true, levelDays: LEVEL_DAYS, bounty: true, retreat: true, levy: true, places: true };
/** single player: points like a match, and no last day */
export const SOLO_RULES: MatchRules = { victory: 'score', lastDay: null, maxAllies: 3, cards: true, levelDays: LEVEL_DAYS, retreat: true, levy: true, places: true };

/** in a challenge a computer nation can win from this day */
export const COMPUTER_WINS_FROM_DAY = 80;
/** the same with a computer that builds up, attacks when it sees a chance and can win */
export const CHALLENGE_RULES: MatchRules = { ...SOLO_RULES, challenge: true, aiCanWin: true, bounty: true };

/** daily score: every part is worth at most SCORE_PART_MAX */
export const SCORE_PART_MAX = 500;
/** percent of all provinces that counts as a full land score */
export const FULL_LAND_PERCENT = 10;
export const SCORE_BUILDINGS_PER_PROVINCE = 2;
export const SCORE_ARMY_UNITS = 400;
/** net money a day that gives the full economy score */
export const SCORE_INCOME = 5000;
/** points a nation needs to win alone, and a group of allies together */
export const SOLO_WIN = 650;
export const ALLIANCE_WIN = 1250;
/** in a game between teams: what the team needs together, for each of its players */
export const TEAM_WIN_EACH = 625;
/** points for a secret mission, once it is done */
export const MISSION_POINTS = 75;
/** points for a province taken from the leader, the most a player can get for that, and the day from which somebody is the leader */
export const BOUNTY_POINTS = 5;
export const BOUNTY_MOST = 75;
export const BOUNTY_FROM_DAY = 10;
