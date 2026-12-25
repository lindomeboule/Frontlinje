import { UNIT_HP } from './balance';
import type { NationLook } from './looks';
import type { MapId } from '../world/scenarios';
import type { MarchStop } from './march';
import type { Route } from './tracks';
import type { UnitXp } from './veterans';
import type { BattleCause, BattleLog, BattlePlace, BattleSide } from './battles';

export type NationId = number;
export type ProvinceId = number;
export type ArmyId = number;
export type Terrain = 'plain' | 'forest' | 'mountain' | 'coast';
export type UnitType = 'infantry' | 'cavalry' | 'artillery' | 'armored' | 'engineer' | 'mountain' | 'machinegun' | 'tank' | 'storm' | 'train' | 'hero' | 'ship' | 'destroyer' | 'submarine' | 'battleship';
export type HeroId = 'falk' | 'orlov' | 'brandt' | 'moreau' | 'lindqvist' | 'hale' | 'stahl' | 'clara' | 'shadow' | 'varga' | 'finch' | 'okoye' | 'ruiz' | 'vega';
/** where a hero is: with an army or in a province from the tick `ready` on, or (neither) away until then */
export interface HeroPost {
  /** on its way to `province`, where it will stand as an army of its own */
  alone?: true;
  hero: HeroId;
  army?: ArmyId;
  province?: ProvinceId;
  ready: number;
}
export type PlaneType = 'scout' | 'fighter' | 'bomber';
export const PLANE_TYPES: PlaneType[] = ['scout', 'fighter', 'bomber'];
/** hit points in all of each kind of plane */
export type PlaneHp = Partial<Record<PlaneType, number>>;
/** what a province can be told to make: a unit, or a drone or plane, which join no army (see drones.ts, planes.ts) */
export type Recruit = UnitType | 'drone' | PlaneType;
export type Resource = 'food' | 'wood' | 'iron' | 'coal' | 'oil';
export type Building = 'barracks' | 'factory' | 'fortress' | 'railway' | 'harbour' | 'works' | 'trade' | 'hospital' | 'airdefence' | 'airfield';
/** what a nation keeps in store: the five resources and money */
export type Stock = Record<Resource | 'money', number>;

/** how two nations stand to each other; passage and alliance both open the border */
export type Relation = 'war' | 'peace' | 'passage' | 'alliance';
/** pact: a promise not to go to war for some days, whatever else is agreed */
export type ProposalKind = 'peace' | 'passage' | 'alliance' | 'trade' | 'pact';
export const RELATIONS: Relation[] = ['war', 'peace', 'passage', 'alliance'];
export const PROPOSAL_KINDS: ProposalKind[] = ['peace', 'passage', 'alliance', 'trade', 'pact'];

/** goods the proposer gives in exchange for goods it gets */
export interface Trade {
  give: Resource | 'money';
  giveAmount: number;
  get: Resource | 'money';
  getAmount: number;
}

export interface Proposal {
  id: number;
  from: NationId;
  to: NationId;
  kind: ProposalKind;
  /** only for kind 'trade' */
  trade: Trade | null;
  /** only for kind 'pact': for how many game days */
  days?: number;
  /** the tick it runs out; a turned-down proposal stays (rejected) until then, so it is not made again at once */
  expires: number;
  rejected: boolean;
}

export const UNIT_TYPES: UnitType[] = ['infantry', 'cavalry', 'artillery', 'armored', 'engineer', 'mountain', 'machinegun', 'tank', 'storm', 'train', 'hero', 'ship', 'destroyer', 'submarine', 'battleship'];
/** every kind that is recruited: a hero on its own is a unit too, but not one of these */
export const TROOP_TYPES: UnitType[] = UNIT_TYPES.filter((t) => t !== 'hero');
/** what can still be recruited: the engineer is no longer trained, but those in games from before go on */
export const RECRUIT_TYPES: UnitType[] = TROOP_TYPES.filter((t) => t !== 'engineer');
/** the ones that fight at sea; a transport ship (`ship`) only carries */
export const WARSHIPS: UnitType[] = ['destroyer', 'submarine', 'battleship'];
export const SEA_UNIT_TYPES: UnitType[] = ['ship', ...WARSHIPS];
/** every unit type that can march: ships only sail */
export const LAND_UNIT_TYPES: UnitType[] = UNIT_TYPES.filter((t) => !SEA_UNIT_TYPES.includes(t));
export const RESOURCES: Resource[] = ['food', 'wood', 'iron', 'coal', 'oil'];
export const BUILDINGS: Building[] = ['barracks', 'factory', 'fortress', 'railway', 'harbour', 'works', 'trade', 'hospital', 'airdefence', 'airfield'];
export const STOCK_KEYS: (Resource | 'money')[] = [...RESOURCES, 'money'];

export function noUnits(): Record<UnitType, number> {
  return { infantry: 0, cavalry: 0, artillery: 0, armored: 0, engineer: 0, mountain: 0, machinegun: 0, tank: 0, storm: 0, train: 0, hero: 0, ship: 0, destroyer: 0, submarine: 0, battleship: 0 };
}

export interface Edge {
  to: ProvinceId;
  km: number;
  /** a track runs beside the main road (never on a sea link) */
  track?: true;
  /** the road crosses a major river (set on both sides) */
  river?: true;
  /** a sea crossing between landmasses (set on both sides) */
  sea?: true;
}

export interface Province {
  id: ProvinceId;
  name: string;
  /** km, integers */
  center: [number, number];
  polygon: [number, number][];
  neighbors: Edge[];
  terrain: Terrain;
  owner: NationId;
  /** land outside this game's map: nobody enters, sees or owns it */
  out?: true;
  /** 0–100 */
  morale: number;
  /** what the province yields every day */
  resource: Resource;
  /** finished buildings, in the order of BUILDINGS */
  buildings: Building[];
  /** the level (2–4) of each building that has been upgraded; one that is not listed is at level 1 (see buildings.ts) */
  levels?: Partial<Record<Building, number>>;
  /** the building under construction and the tick it is finished */
  construction: { building: Building; done: number } | null;
  /** the unit being recruited and the tick it is ready */
  recruiting: { unit: Recruit; done: number } | null;
  /** ordered and paid for, waiting for the one before (see queue.ts); a building with the level that was paid for */
  buildQueue?: { building: Building; level: number }[];
  recruitQueue?: Recruit[];
  /** drones ready to be sent from here (its owner sees them) */
  drones?: number;
  /** planes that stand here (its owner sees them), and whether the fighters among them patrol (see planes.ts) */
  planes?: PlaneHp;
  airPatrol?: true;
  /** the hero who is here (see heroes.ts) */
  hero?: HeroId;
  /** coastal provinces only: the other coastal provinces a fleet from here can reach, ascending */
  sails?: ProvinceId[];
  /** the province has been dug in by engineers */
  fieldworks?: true;
  /** where the troops recruited here go by themselves (its owner sees it; see rally.ts) */
  rally?: ProvinceId;
  /** a place worth more than others (see places.ts); everyone knows of it */
  place?: PlaceKind;
  /** percent of the usual yield, when it is not 100: nations of 8 and 10 provinces start with as much in all as those of 12 */
  rich?: number;
  /** the region it belongs to (world map games only; its number in world/regions.ts): see regions.ts */
  region?: number;
}

export type PlaceKind = 'riches' | 'stronghold' | 'port' | 'warriors' | 'seat';

export type SpyMission = 'watch' | 'books' | 'sabotage' | 'unrest';
/** a spy: in another country with a mission, or at home as a guard (the mission does not count then); at work from the tick `ready` */
export interface Spy {
  id: number;
  at: NationId;
  mission: SpyMission;
  ready: number;
}

/** what a secret mission asks for */
export type Mission =
  | { kind: 'region'; region: number }
  | { kind: 'capital'; province: ProvinceId }
  | { kind: 'build'; building: Building; count: number }
  | { kind: 'land'; count: number }
  | { kind: 'army'; count: number };

export type DayEventKind = 'poorHarvest' | 'richHarvest' | 'oilFind' | 'strike';
/** what has happened today, in one region (see today.ts) */
export interface DayEvent {
  kind: DayEventKind;
  region: number;
}

export interface Perks {
  queue: number;
  faster: number;
}

/** the side a player is on, in a game between teams */
export type Team = 1 | 2;

export interface Nation {
  id: NationId;
  name: string;
  color: string;
  capital: ProvinceId;
  isHuman: boolean;
  alive: boolean;
  stock: Stock;
  /** what has come in so far of the day's change (see `trickle`); gone when the day is settled */
  today?: { /** what a day changes, as it stood at the last full hour */ rate: Stock; /** the same of every step so far, added up */ sum: Stock; /** what was put in the stores, or taken out of them */ given: Stock };
  /** what runs low is bought on the market (see `feedFromMarket`) */
  autoFood?: true;
  /** its heroes that are out or away; the others are at home */
  heroes?: HeroPost[];
  /** how many may be out at once; missing: 1 */
  heroSlots?: number;
  spies?: Spy[];
  /** a colour and a flag of its player's own; there (perhaps empty) also means the player may name armies */
  look?: NationLook;
  /** what its player's membership gives here: places in the queues, and percent less time for buildings */
  perks?: Perks;
  /** what its player means to build and recruit, the first most of all (see plan.ts), and how many lines the list has ever had */
  plan?: PlanItem[];
  planned?: number;
  /** its player's secret mission (see missions.ts), and the tick it was done */
  mission?: Mission;
  missionDone?: number;
  /** in a game between teams: the player's team */
  team?: Team;
  /** points for land taken from the leader (see bounty.ts) */
  bounty?: number;
  /** points for the seats of power it has held, a day at a time (see places.ts) */
  seats?: number;
  /** the capital it has lost and not taken back; it is ruled from another town meanwhile */
  lostCapital?: ProvinceId;
}

/** a line of a country's production list: a building or a unit in one of its provinces */
export interface PlanItem {
  id: number;
  province: ProvinceId;
  building?: Building;
  unit?: Recruit;
  /** a unit that is recruited again and again: the line stays when one starts */
  again?: true;
}

/** a standing work order of engineers: dig in where they stand, or pave the track to a neighbour; `done` is the tick it is finished */
export type ArmyWork = { kind: 'dig'; done: number } | { kind: 'entrench'; done: number } | { kind: 'pave'; to: ProvinceId; done: number };

export interface Army {
  id: ArmyId;
  owner: NationId;
  /** total hit points per unit type */
  hp: Record<UnitType, number>;
  /** province it stands in, or last left */
  at: ProvinceId;
  /** remaining provinces to visit; empty = standing still in `at` */
  path: ProvinceId[];
  /** metres covered towards path[0] */
  progressM: number;
  inBattle: boolean;
  /** how each remaining step is marched, same length as `path`; missing = all by road */
  routes?: Route[];
  /** arrived by track and stopped: +25 % attack in its first battle round; ends with that round or when it moves on */
  surprise?: true;
  /** crossed a river unbridged and stopped: attack at 75 % for this many battle rounds (1–3); gone when it moves on or finds no battle */
  riverRounds?: number;
  /** metres of the last step after which it stands and holds the road; missing = it goes all the way */
  stopM?: number;
  /** countries at peace it means to attack without a declaration: the war begins when it enters their land */
  sneak?: NationId[];
  /** turned back on the march: never gets surprise */
  returning?: true;
  /** engineers at work where the army stands; ends when it moves */
  work?: ArmyWork;
  /** a coast this fleet shells once per game hour while the order holds */
  bombard?: ProvinceId;
  /** warships on watch from the port they lie in: they meet every enemy at sea within reach (see sea.ts) */
  patrol?: true;
  /** it has dug itself in where it stands (any army can); gone when it moves */
  dugIn?: true;
  /** ordered to march by force: faster, but it wears the army down */
  forced?: true;
  /** steps of forced marching since it last lost anything by it */
  forcedSteps?: number;
  /** experience of each kind of unit, in hundredths of a won battle (see veterans.ts); missing: none */
  xp?: UnitXp;
  /** what its player calls it; only allies are told */
  name?: string;
  /** the hero who is with it (see heroes.ts) */
  hero?: HeroId;
  /** it has left a battle and takes no orders until it is there (see retreat.ts) */
  retreating?: true;
  /** new troops on their way to the gathering place, where they join the army that stands there */
  rallying?: true;
  /** parted from another army on purpose: it does not go together with those who stand there until it has marched */
  apart?: true;
  /** the most enemy units met in the battle it is in */
  met?: number;
}

export type GameEvent =
  | { tick: number; type: 'arrived'; nation: NationId; army: ArmyId; province: ProvinceId }
  | { tick: number; type: 'battle'; nations: NationId[]; province: ProvinceId }
  /** a battle is over: what each side brought and lost, and what counted; only those who fought it are told */
  | { tick: number; type: 'report'; province: ProvinceId; place: BattlePlace; hours: number; sides: BattleSide[]; causes: BattleCause[]; won: NationId[] }
  | { tick: number; type: 'armyDestroyed'; nation: NationId; province: ProvinceId }
  | { tick: number; type: 'conquered'; nation: NationId; from: NationId; province: ProvinceId; /** points, when it was the leader's */ bounty?: number }
  | { tick: number; type: 'built'; nation: NationId; province: ProvinceId; building: Building; level?: number }
  | { tick: number; type: 'recruited'; nation: NationId; province: ProvinceId; unit: Recruit }
  | { tick: number; type: 'starving'; nation: NationId; deserted: number }
  /** goods other than food that did not last the day: morale falls */
  | { tick: number; type: 'shortage'; nation: NationId; goods: Resource[] }
  /** the treasury could not pay the armies */
  | { tick: number; type: 'unpaid'; nation: NationId }
  /** a drone reached a province: shot down, or a hit on a building (without one: on morale) */
  | { tick: number; type: 'drone'; nation: NationId; target: NationId; province: ProvinceId; result: 'shot' | 'hit'; building?: Building }
  /** planes over a province: how many came and were lost, planes and units they destroyed, buildings they damaged; `foes` were attacked or met them */
  | { tick: number; type: 'air'; nation: NationId; foes: NationId[]; province: ProvinceId; planes: number; lost: number; downed: number; killed: number; wrecked: Building[]; scouted?: true }
  /** a hero has arrived, or was lost with its army or province; or one more may be sent out */
  | { tick: number; type: 'hero'; nation: NationId; hero?: HeroId; what: 'arrived' | 'lost' | 'slot' }
  /** a spy of `nation` in `target` was caught (both are told), or did some harm (only its own country is told) */
  | { tick: number; type: 'spy'; nation: NationId; target: NationId; mission: SpyMission; what: 'caught' | 'done'; province?: ProvinceId; building?: Building }
  /** somebody's spy has damaged a building here, or stirred up unrest: only `nation` is told */
  | { tick: number; type: 'plot'; nation: NationId; province: ProvinceId; building?: Building }
  | { tick: number; type: 'uprising'; nation: NationId; province: ProvinceId }
  | { tick: number; type: 'eliminated'; nation: NationId }
  /** a nation now holds every province of a region, or no longer does */
  | { tick: number; type: 'region'; nation: NationId; region: number; held: boolean }
  /** the event of the day that begins; and a secret mission somebody has done */
  | { tick: number; type: 'today'; kind: DayEventKind; region: number }
  | { tick: number; type: 'mission'; nation: NationId; mission: Mission }
  | { tick: number; type: 'victory'; nation: NationId; allies: NationId[] }
  /** `surprise`: no declaration, the army just came */
  | { tick: number; type: 'warDeclared'; nation: NationId; target: NationId; surprise?: true }
  /** a nation has lost its capital, or taken it back: the whole country hears of it */
  | { tick: number; type: 'capital'; nation: NationId; by: NationId; province: ProvinceId; what: 'lost' | 'back' }
  | { tick: number; type: 'treatyBroken'; nation: NationId; target: NationId; kind: 'passage' | 'alliance' }
  | { tick: number; type: 'proposed'; nation: NationId; target: NationId; kind: ProposalKind }
  | { tick: number; type: 'rejected'; nation: NationId; target: NationId; kind: ProposalKind }
  /** `nation` accepted what `target` proposed */
  | { tick: number; type: 'treaty'; nation: NationId; target: NationId; kind: ProposalKind; days?: number }
  /** `nation` went to war with `target` though it had promised peace */
  | { tick: number; type: 'pactBroken'; nation: NationId; target: NationId };

/** How a match is won and how long it lasts; single player and a multiplayer match both use score. */
export interface MatchRules {
  victory: 'conquest' | 'score';
  /** the game day the match ends on, null = no limit */
  lastDay: number | null;
  /** most allies a nation may have at once, null = no limit */
  maxAllies: number | null;
  /** a computer nation (or an alliance of them) can win; single player only, absent in matches */
  aiCanWin?: boolean;
  /** for so many game days from the start nobody can go to war with a player's country; absent: no such time */
  peaceDays?: number;
  /** players have secret missions and something happens every day; absent in games from before that */
  cards?: true;
  /** the game days (the first is 1) from which buildings can be raised to level 2, 3 and 4; absent: at any time */
  levelDays?: [number, number, number];
  /** single player: the computer does its best and may attack the player; absent: it only fills the map */
  challenge?: true;
  /** two teams of so many players, who win together; absent: everyone for themselves */
  teams?: 2 | 3;
  /** land taken from the leader gives points */
  bounty?: true;
  /** an army can leave a battle; absent in games from before that */
  retreat?: true;
  /** every country has a special place (see places.ts); absent in games from before that */
  places?: true;
  /** every province has a garrison from the start and raises an infantry a day (see levy.ts) */
  levy?: true;
}

/** A nation's daily score: five parts of 0–500 each and what a mission and the leader's land gave; `total` is their sum. */
export interface ScoreCard {
  land: number;
  building: number;
  army: number;
  morale: number;
  economy: number;
  /** for a secret mission that is done; absent otherwise */
  mission?: number;
  /** for land taken from the leader; absent when there is none */
  bounty?: number;
  /** for seats of power; absent when there is none */
  seats?: number;
  total: number;
}

/** a drone in the air, or a flight of planes */
export interface Flight {
  owner: NationId;
  from: ProvinceId;
  target: ProvinceId;
  /** the ticks it took off and arrives */
  left: number;
  done: number;
  /** planes; missing: a drone */
  planes?: PlaneHp;
  /** on its way back to the airfield it came from */
  home?: true;
  /** moving to another airfield of its own country */
  rebase?: true;
  /** from an airfield where the flying ace is: they strike harder */
  ace?: true;
}

/** what scouts have seen, and the tick until which it is known */
export interface Sighting {
  nation: NationId;
  province: ProvinceId;
  until: number;
}

export interface GameState {
  /** drones in the air; missing when there are none */
  flights?: Flight[];
  /** missing when there is none */
  sighted?: Sighting[];
  version: 7;
  /** the world map this game was made on (WORLD_MAP_VERSION); missing in games from before it was stored */
  mapVersion?: number;
  /** which map it is played on; missing: the whole world */
  map?: MapId;
  seed: number;
  rng: number;
  tick: number;
  /** km */
  width: number;
  height: number;
  provinces: Province[];
  nations: Nation[];
  armies: Army[];
  nextArmyId: number;
  events: GameEvent[];
  winner: NationId | null;
  /** every change of owner, for the end of the game: tick, province, new owner, … (see finale.ts); missing until the first */
  changes?: number[];
  /** armies destroyed at each province */
  fallen?: Record<number, number>;
  /** the battles going on that a player fights in (see battles.ts) */
  battles?: BattleLog[];
  /** the event of the day, if any */
  today?: DayEvent;
  /** one entry per pair of nations a < b, in the order (0,1), (0,2) … (1,2) …; see relations.ts */
  relations: Relation[];
  /** per pair as in relations: the tick the pair last made peace, -1 if never */
  peaceMade: number[];
  /** promises of peace that still hold: the pair (lower id first) and the tick they end */
  pacts?: [NationId, NationId, number][];
  proposals: Proposal[];
  nextProposalId: number;
  /** opinion[a][b]: what nation a thinks of nation b, -100..100 */
  opinion: number[][];
  rules: MatchRules;
  /** one card per nation; empty until the first score day, and always empty in conquest games */
  scores: ScoreCard[];
  /** provinces that have given points for being taken from the leader */
  bounties?: ProvinceId[];
  /** tracks paved into roads, as pairs of province ids with the lower first; the list is sorted */
  paved?: [ProvinceId, ProvinceId][];
  /** price level of each good on the world market, in thousandths of normal; missing until someone trades (then every price is normal) */
  market?: Record<Resource, number>;
  /** the price levels at the end of the last days, oldest first; missing as long as `market` is */
  marketDays?: Record<Resource, number[]>;
}

export type Order =
  | { type: 'move'; nation: NationId; army: ArmyId; to: ProvinceId; tracks?: boolean; stop?: MarchStop; ahead?: boolean; surprise?: NationId[] }
  | { type: 'route'; nation: NationId; army: ArmyId; step: number; route: Route }
  | { type: 'turnBack'; nation: NationId; army: ArmyId }
  | { type: 'halt'; nation: NationId; army: ArmyId }
  /** out of the battle it is in, to the province the view names */
  | { type: 'retreat'; nation: NationId; army: ArmyId }
  /** where new troops of a province gather (null: they stay); `all`: the same for every province of the country */
  | { type: 'rally'; nation: NationId; province: ProvinceId; to: ProvinceId | null; all?: true }
  | { type: 'merge'; nation: NationId; army: ArmyId; into: ArmyId }
  /** `units`: how many of each kind go to the new army, or only how many (the first kinds are taken first) */
  | { type: 'split'; nation: NationId; army: ArmyId; units: number | Partial<Record<UnitType, number>> }
  | { type: 'sail'; nation: NationId; army: ArmyId; to: ProvinceId; surprise?: NationId[] }
  | { type: 'bombard'; nation: NationId; army: ArmyId; target: ProvinceId | null }
  | { type: 'patrol'; nation: NationId; army: ArmyId; on: boolean }
  | { type: 'dig'; nation: NationId; army: ArmyId }
  /** the army digs itself in where it stands */
  | { type: 'entrench'; nation: NationId; army: ArmyId }
  /** marches by force from now on, or at the usual pace again */
  | { type: 'pace'; nation: NationId; army: ArmyId; forced: boolean }
  | { type: 'pave'; nation: NationId; army: ArmyId; to: ProvinceId }
  /** `buyMissing`: goods that are lacking are bought on the market in the same order */
  | { type: 'build'; nation: NationId; province: ProvinceId; building: Building; buyMissing?: boolean }
  | { type: 'recruit'; nation: NationId; province: ProvinceId; unit: Recruit; buyMissing?: boolean }
  /** takes a waiting building or unit off its list, and pays it back */
  | { type: 'unqueue'; nation: NationId; province: ProvinceId; list: 'build' | 'recruit'; index: number }
  /** puts a building or a unit at the end of the country's production list; it is paid for when it starts */
  | { type: 'plan'; nation: NationId; province: ProvinceId; building?: Building; unit?: Recruit }
  /** a unit on that list is recruited over and over, or once */
  | { type: 'planRepeat'; nation: NationId; id: number; on: boolean }
  /** moves a line of that list to a place in it (0: the top), or strikes it (null) */
  | { type: 'planChange'; nation: NationId; id: number; to: number | null }
  | { type: 'launchDrone'; nation: NationId; province: ProvinceId; target: ProvinceId }
  | { type: 'fly'; nation: NationId; province: ProvinceId; target: ProvinceId; planes: Partial<Record<PlaneType, number>> }
  /** the fighters of an airfield meet enemy planes and drones in reach, or rest */
  | { type: 'airPatrol'; nation: NationId; province: ProvinceId; on: boolean }
  /** sends a hero to an army or a province; with neither, it is called home */
  | { type: 'hero'; nation: NationId; hero: HeroId; army?: ArmyId; province?: ProvinceId; alone?: true }
  /** hires a spy, or gives the one named another country or mission; sent to one's own country it stands guard */
  | { type: 'spy'; nation: NationId; spy?: number; target: NationId; mission: SpyMission }
  | { type: 'dismissSpy'; nation: NationId; spy: number }
  | { type: 'nameArmy'; nation: NationId; army: ArmyId; name: string }
  | { type: 'declareWar'; nation: NationId; target: NationId }
  | { type: 'propose'; nation: NationId; target: NationId; kind: ProposalKind; trade?: Trade; days?: number }
  | { type: 'respond'; nation: NationId; proposal: number; accept: boolean }
  | { type: 'cancelTreaty'; nation: NationId; target: NationId }
  /** trade with the world market: units bought, or sold when below 0, in whole lots */
  | { type: 'market'; nation: NationId; good: Resource; amount: number }
  | { type: 'autoFood'; nation: NationId; on: boolean };

export type OrderResult = { ok: true } | { ok: false; reason: string };

/** Number of units in an army: each started block of its hit points is one unit. */
export function unitCount(army: Pick<Army, 'hp'>): number {
  let n = 0;
  for (const t of UNIT_TYPES) n += Math.ceil(army.hp[t] / UNIT_HP[t]);
  return n;
}

/** Units that can march: every type but ships. */
export function landUnits(army: Pick<Army, 'hp'>): number {
  let n = 0;
  for (const t of LAND_UNIT_TYPES) n += Math.ceil(army.hp[t] / UNIT_HP[t]);
  return n;
}

/** Warships in an army. */
export function warshipCount(army: Pick<Army, 'hp'>): number {
  let n = 0;
  for (const t of WARSHIPS) n += Math.ceil(army.hp[t] / UNIT_HP[t]);
  return n;
}

/** Transport ships in an army. */
export function shipCount(army: Pick<Army, 'hp'>): number {
  return Math.ceil(army.hp.ship / UNIT_HP.ship);
}
