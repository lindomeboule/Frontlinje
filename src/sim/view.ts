import { SCOUTED_KM, SAIL_SIGHT_KM, PATROL_KM, SUBMARINE_SEEN_KM, UNIT_HP } from './balance';
import type { MapId } from '../world/scenarios';
import { marketStep, pricesOf, type Prices } from './market';
import { countryMood, dailyYield } from './economy';
import { heroSlots } from './heroes';
import type { FlagDesign } from './looks';
import { isHolding } from './march';
import { regionBonuses } from './regions';
import { finaleOf } from './finale';
import type { Finale } from '../match/finale';
import { missionProgress } from './missions';
import { dayPercent } from './today';
import { countryBonuses } from './buildings';
import { dailyNeeds, dailyPay, type Needs } from './upkeep';
import { armySpeed, routeAt, stepM, trackSpeed } from './movement';
import { bridged, crossesRiver } from './rivers';
import { isPaved, type Route } from './tracks';
import { pactUntil, peaceMadeAt, relationOf } from './relations';
import { dailyProjection } from './score';
import { armyPosition, atSea, onPatrol, submerged, within } from './sea';
import { type ArmyWork } from './types';
import type { Projection } from './statecraft';
import { noUnits, STOCK_KEYS, UNIT_TYPES, unitCount, type Stock, type UnitType, type ArmyId, type Flight, type HeroId, type HeroPost, type Perks, type PlanItem, type Spy, type Building, type DayEvent, type Mission, type Recruit, type GameEvent, type GameState, type MatchRules, type NationId, type Proposal, type Province, type ProvinceId, type Relation, type Resource, type ScoreCard, type Team } from './types';
import type { UnitXp } from './veterans';
import { countedUnits } from './levy';
import { retreatTo } from './retreat';

export interface ProvinceView extends Omit<Province, 'morale'> {
  /** null when the province is out of sight */
  morale: number | null;
  visible: boolean;
}

/** how big a distant army looks: 1–5, 6–15, 16 and more units */
export type ArmySize = 'small' | 'medium' | 'large';

export function sizeBand(units: number): ArmySize {
  return units <= 5 ? 'small' : units <= 15 ? 'medium' : 'large';
}

/** the fewest units an army can have: its exact size, or the bottom of its band */
export function unitsAtLeast(a: Pick<ArmyView, 'units' | 'size'>): number {
  return a.units ?? (a.size === 'large' ? 16 : a.size === 'medium' ? 6 : a.size === 'small' ? 1 : 0);
}

export interface ArmyView {
  id: ArmyId;
  owner: NationId;
  /** exact size; absent for a distant army that is not the viewer's or an ally's (see `size`) */
  units?: number;
  /** rough size, only when `units` is absent */
  size?: ArmySize;
  /** units of each type; only for own and allied armies, and for others near one of them */
  composition?: Record<UnitType, number>;
  /** metres per step on an ordinary road; absent for a distant army (the pace would give its make-up away) */
  speedM?: number;
  /** metres per step on a track; with `speedM` only */
  trackSpeedM?: number;
  /** enough engineers to bridge a river; with `speedM` only */
  bridged?: boolean;
  /** metres the step it is on needs, a river counted (0 when standing) */
  stepM: number; // like `pontoon`, shown for any army we can see, far ones too: a step and a bridge are physical things, not make-up
  /** it is crossing a river on a pontoon bridge */
  pontoon: boolean;
  /** it is on the water: sailing, or crossing a sea */
  atSea: boolean;
  at: ProvinceId;
  /** the whole march for own and allied armies; only the next step for anyone else's */
  path: ProvinceId[];
  /** how each step of `path` is marched; own and allied armies only, missing = all by road */
  routes?: Route[];
  /** metres of the last step after which it stops on the road; own and allied armies only */
  stopM?: number;
  /** engineers at work where the army stands; own and allied armies only */
  work?: ArmyWork;
  /** experience (see veterans.ts), and whether it has dug itself in: where its make-up is known */
  xp?: UnitXp;
  dugIn?: true;
  /** marching by force; own and allied armies only */
  forced?: true;
  /** the coast the fleet is shelling; own and allied armies only */
  bombard?: ProvinceId;
  /** what its player calls it; own and allied armies only */
  name?: string;
  /** the hero with it, where its make-up is known */
  hero?: HeroId;
  /** an own army in battle: where it would go if it broke off; missing: it cannot */
  retreat?: ProvinceId;
  retreating?: true;
  /** new troops on their way to where they gather */
  rallying?: true;
  /** warships on patrol; own and allied armies only */
  patrol?: true;
  /** the step it is on goes by a track */
  onTrack: boolean;
  progressM: number;
  inBattle: boolean;
}

export interface NationSummary {
  id: NationId;
  name: string;
  color: string;
  /** a flag of its player's own, instead of the country's */
  flag?: FlagDesign;
  capital: ProvinceId;
  alive: boolean;
  isHuman: boolean;
  /** in a game between teams: its player's team */
  team?: Team;
  provinces: number;
  /** how this nation stands to the viewer; null for the viewer itself */
  relation: Relation | null;
  /** what this nation thinks of the viewer, -100..100 (0 for the viewer itself) */
  opinionOfMe: number;
  /** what the viewer thinks of this nation, -100..100 (the viewer's own memory) */
  myOpinion: number;
  /** public knowledge: whom it is at war with and allied to */
  atWarWith: NationId[];
  alliedWith: NationId[];
  /** the tick this nation and the viewer last made peace, -1 if never */
  peaceMade: number;
  /** the tick until which they have promised the viewer peace, and the viewer them; missing: no promise */
  pactUntil?: number;
}

function zeroStock(): Stock {
  return { food: 0, wood: 0, iron: 0, coal: 0, oil: 0, money: 0 };
}

/** what a viewer sees of another nation's score */
export interface ScoreTotal {
  total: number;
}

/** what a spy reads in the books of another country */
export interface Book {
  nation: NationId;
  stock: Stock;
  /** as `NationView.income` is for one's own country */
  income: Stock;
  heroes: HeroPost[];
  /** what its provinces are building and recruiting */
  works: { province: ProvinceId; building?: Building; unit?: Recruit; done: number }[];
}

export interface NationView {
  tick: number;
  /** the map it is played on; missing: the whole world */
  map?: MapId;
  me: NationId;
  width: number;
  height: number;
  winner: NationId | null;
  /** what this nation has in store */
  stock: Stock;
  /** what its provinces yield per day at their present morale, before the units have eaten */
  income: Stock;
  /** money its armies are paid per day; `income.money` is what is left after it */
  pay: number;
  /** food its units eat per day */
  upkeep: number;
  /** what it uses of each good per day (food: `upkeep`) */
  needs: Needs;
  /** percent more goods its factories give the whole country */
  factoryBonus: number;
  /** how its people feel, tenths of a percent of the usual that every province gives (see countryMood) */
  mood: number;
  /** the viewer's own spies, and what those who read the books of other countries have found */
  spies: Spy[];
  books: Book[];
  /** the viewer may name armies */
  naming?: true;
  /** what the viewer's membership gives in this game; missing: the usual */
  perks?: Perks;
  /** the viewer's own production list, the first most of all (see plan.ts) */
  plan?: PlanItem[];
  /** its heroes that are out or away, and how many may be out */
  heroes: { posts: HeroPost[]; slots: number };
  /** its own drones in the air, and those on their way to its land */
  flights: Flight[];
  /** the world market: every price level (public), and how much one lot moves it (see market.ts) */
  market: Prices;
  marketStep: number;
  /** the prices of the last days, oldest first (none before anyone has traded) */
  marketDays: Record<Resource, number[]> | null;
  /** the viewer has asked for food to be bought when it runs low */
  autoFood: boolean;
  nations: NationSummary[];
  provinces: ProvinceView[];
  armies: ArmyView[];
  events: GameEvent[];
  /** tracks paved into roads (public: the road shows, and armies see it from a distance), lower id first */
  paved: [ProvinceId, ProvinceId][];
  /** proposals made to or by the viewer */
  proposals: Proposal[];
  /** how the viewer runs its nation, and what that brings per day; null for an unknown nation */
  projection: Projection | null;
  /** the match rules and every nation's total score are public */
  rules: MatchRules;
  /** per nation, only the total: the parts of other nations' scores are secret */
  scores: ScoreTotal[];
  /** what has happened today (public) */
  today?: DayEvent;
  /** when the game is over: what is told of it */
  finale?: Finale;
  /** the viewer's own secret mission: how far it has come, and whether it is done */
  mission?: { mission: Mission; has: number; needs: number; done: boolean };
  /** the viewer's own score with its parts; null before the first day is scored */
  myScore: ScoreCard | null;
}

/** a nation sees its own land, the land next to it and where its armies are; allies share what they see */
function seersOf(state: GameState, nation: NationId): boolean[] {
  const seers = new Array<boolean>(state.nations.length).fill(false);
  if (state.nations[nation]) {
    seers[nation] = true;
    for (const n of state.nations) if (n.alive && relationOf(state, nation, n.id) === 'alliance') seers[n.id] = true;
  }
  return seers;
}

/** the provinces that scouts of ours or our allies have lately shown us */
function scouted(state: GameState, seers: boolean[]): ProvinceId[] {
  const seen = (state.sighted ?? []).filter((s) => seers[s.nation] && s.until > state.tick).map((s) => state.provinces[s.province].center);
  return seen.length ? state.provinces.filter((p) => seen.some((c) => within(c, p.center, SCOUTED_KM))).map((p) => p.id) : [];
}

function visibleProvinces(state: GameState, nation: NationId, seers = seersOf(state, nation)): boolean[] {
  const visible = new Array<boolean>(state.provinces.length).fill(false);
  for (const p of state.provinces)
    if (seers[p.owner]) {
      visible[p.id] = true;
      for (const e of p.neighbors) visible[e.to] = true;
    }
  for (const a of state.armies)
    if (seers[a.owner]) {
      visible[a.at] = true;
      if (a.path.length) visible[a.path[0]] = true;
    }
  for (const p of scouted(state, seers)) visible[p] = true;
  for (const p of state.provinces) if (p.out) visible[p.id] = false;
  return visible;
}

/**
 * Provinces from which an own or allied army is close: where one stands, next to where one stands, or at
 * either end of a link one is marching on. A foreign army near any of them is seen in detail.
 */
function nearSets(state: GameState, seers: boolean[]): { standing: boolean[]; marching: boolean[] } {
  const standing = new Array<boolean>(state.provinces.length).fill(false);
  const marching = new Array<boolean>(state.provinces.length).fill(false);
  for (const f of state.armies) {
    if (!seers[f.owner]) continue;
    standing[f.at] = true;
    for (const e of state.provinces[f.at].neighbors) standing[e.to] = true;
    if (f.path.length) marching[f.at] = marching[f.path[0]] = true;
  }
  for (const p of scouted(state, seers)) standing[p] = true;
  return { standing, marching };
}

function eventSeer(nation: NationId, visible: boolean[]): (e: GameEvent) => boolean {
  return (e) => {
    if (e.type === 'eliminated' || e.type === 'region' || e.type === 'today' || e.type === 'mission' || e.type === 'capital' || e.type === 'victory' || e.type === 'warDeclared' || e.type === 'treatyBroken' || e.type === 'pactBroken') return true;
    if (e.type === 'treaty') return e.kind !== 'trade' || e.nation === nation || e.target === nation;
    if (e.type === 'proposed' || e.type === 'rejected') return e.nation === nation || e.target === nation;
    if (e.type === 'report') return e.sides.some((s) => s.nation === nation);
    if (e.type === 'battle') return e.nations.includes(nation) || visible[e.province];
    if (e.type === 'drone') return e.nation === nation || e.target === nation;
    if (e.type === 'spy') return e.nation === nation || (e.what === 'caught' && e.target === nation);
    if (e.type === 'plot') return e.nation === nation;
    if (e.type === 'hero') return e.nation === nation;
    if (e.type === 'air') return e.nation === nation || e.foes.includes(nation);
    if (e.type === 'starving' || e.type === 'shortage' || e.type === 'unpaid') return e.nation === nation;
    if (e.type === 'built' || e.type === 'recruited') return e.nation === nation;
    if (e.nation === nation || visible[e.province]) return true;
    return e.type === 'conquered' && e.from === nation;
  };
}

/**
 * Whether the viewer sees an army: its own and its allies' always; otherwise by the land it stands in
 * or is leaving. An army on a track is hidden from everyone else until it has covered three quarters
 * of it, and after that is seen only by whoever sees the province it is heading for. A paved track is a road: no hiding.
 */
function armySeen(state: GameState, a: GameState['armies'][number], seers: boolean[], visible: boolean[], watched: ReadonlySet<NationId>): boolean {
  if (seers[a.owner] || watched.has(a.owner)) return true;
  // led by the Shadow it is not seen on its way, only where it stops or fights
  if (a.hero === 'shadow' && a.path.length > 0 && !isHolding(a) && !a.inBattle) return false;
  if (a.path.length > 0 && routeAt(a, 0) === 'sail') {
    const fleetWithin = (km: number, destroyers: boolean) =>
      state.armies.some((f) => seers[f.owner] && (!destroyers || f.hp.destroyer > 0) && (atSea(state, f) || onPatrol(state, f)) && within(armyPosition(state, f), armyPosition(state, a), km));
    // who is fighting it sees it; submarines are seen by nobody else until they are close to a fleet, or a destroyer is near
    if (a.inBattle && fleetWithin(PATROL_KM, false)) return true;
    if (submerged(a)) return fleetWithin(SUBMARINE_SEEN_KM, false) || fleetWithin(SAIL_SIGHT_KM, true);
    // a fleet is seen from either port, and from any coast the viewer sees within sight of it
    if (visible[a.at] || visible[a.path[0]]) return true;
    const at = armyPosition(state, a);
    return state.provinces.some((p) => visible[p.id] && p.terrain === 'coast' && within(p.center, at, SAIL_SIGHT_KM));
  }
  if (a.path.length > 0 && routeAt(a, 0) === 'track' && !isPaved(state.paved, a.at, a.path[0])) {
    const length = stepM(state, a, a.at, a.path[0], 'track');
    return a.progressM * 4 >= length * 3 && visible[a.path[0]];
  }
  return visible[a.at] || (a.path.length > 0 && visible[a.path[0]]);
}

/** Whether `viewFor(state, nation)` would show this event (that list is capped; this is not). Builds the sight map on every call. */
export function eventVisibleTo(state: GameState, nation: NationId, event: GameEvent): boolean {
  return eventSeer(nation, visibleProvinces(state, nation))(event);
}

/** The same test for many events: builds the sight map once. */
export function eventFilterFor(state: GameState, nation: NationId): (event: GameEvent) => boolean {
  return eventSeer(nation, visibleProvinces(state, nation));
}

function missionView(state: GameState, mission: Mission, nation: NationId): NonNullable<NationView['mission']> {
  const units = Math.floor(state.armies.reduce((n, a) => n + (a.owner === nation ? countedUnits(state, a) : 0), 0));
  const [has, needs] = missionProgress(state.provinces, nation, units, mission);
  return { mission: { ...mission }, has, needs, done: state.nations[nation].missionDone !== undefined };
}

/** what comes in a day: goods before they are used, money after pay */
function incomeOf(state: GameState, nation: NationId): Stock {
  const income = zeroStock();
  const regions = regionBonuses(state.provinces), country = countryBonuses(state.provinces, state.nations.length)[nation] ?? 0, mood = countryMood(state.provinces, nation);
  for (const p of state.provinces) {
    if (p.owner !== nation) continue;
    const [amount, money] = dailyYield(p, regions[p.id], country, dayPercent(state.today, p), mood);
    income[p.resource] += amount;
    income.money += money;
  }
  const projection = dailyProjection(state, nation);
  if (projection) income.money = projection.net - (dailyPay(state, nation)[nation] ?? 0);
  return income;
}

function bookOf(state: GameState, nation: NationId): Book {
  const n = state.nations[nation], works: Book['works'] = [];
  for (const p of state.provinces) {
    if (p.owner !== nation) continue;
    if (p.construction) works.push({ province: p.id, ...p.construction });
    if (p.recruiting) works.push({ province: p.id, ...p.recruiting });
  }
  return { nation, stock: { ...n.stock }, income: incomeOf(state, nation), heroes: (n.heroes ?? []).map((h) => ({ ...h })), works };
}

/**
 * A province as a computer player sees it: the same as below, but nothing is copied and every field is always there. The computers look
 * at the whole map many times a day, and objects of one shape are several times quicker to make and read.
 */
function quickView(p: Province, seen: boolean, own: boolean, spied: boolean): ProvinceView {
  return {
    id: p.id, name: p.name, center: p.center, polygon: p.polygon, neighbors: p.neighbors, terrain: p.terrain, owner: p.owner, out: p.out, resource: p.resource,
    sails: p.sails, rich: p.rich, region: p.region, place: p.place,
    morale: seen ? p.morale : null,
    buildings: seen ? p.buildings : NOTHING_BUILT,
    levels: seen ? p.levels : undefined,
    fieldworks: seen ? p.fieldworks : undefined,
    hero: seen ? p.hero : undefined,
    construction: own ? p.construction : null,
    recruiting: own ? p.recruiting : null,
    buildQueue: own ? p.buildQueue : undefined,
    recruitQueue: own ? p.recruitQueue : undefined,
    rally: own ? p.rally : undefined,
    drones: own ? p.drones : undefined,
    airPatrol: own ? p.airPatrol : undefined,
    planes: own || spied ? p.planes : undefined,
    visible: seen,
  };
}
const NOTHING_BUILT: Province['buildings'] = [];

/**
 * What one nation is allowed to know. The interface and the AI read only this, never the
 * full state; on a server this is what gets sent to that player.
 * `readOnly`: whoever asks reads it at once and changes nothing (the computer players), so the map's shapes and roads are not copied.
 */
export function viewFor(state: GameState, nation: NationId, readOnly = false): NationView {
  const seers = seersOf(state, nation);
  const near = nearSets(state, seers);
  const visible = visibleProvinces(state, nation, seers);
  const count = state.nations.length;
  const atWarWith: NationId[][] = state.nations.map(() => []);
  const alliedWith: NationId[][] = state.nations.map(() => []);
  for (let a = 0; a < count; a++)
    for (let b = a + 1; b < count; b++) {
      if (!state.nations[a].alive || !state.nations[b].alive) continue;
      const r = relationOf(state, a, b);
      if (r === 'war') atWarWith[a].push(b), atWarWith[b].push(a);
      else if (r === 'alliance') alliedWith[a].push(b), alliedWith[b].push(a);
    }

  const owned = new Array<number>(state.nations.length).fill(0);
  for (const p of state.provinces) if (owned[p.owner] !== undefined) owned[p.owner]++;

  const sees = eventSeer(nation, visible);
  const spied = new Set(scouted(state, seers));

  const self = state.nations[nation];
  const atWork = (self?.spies ?? []).filter((s) => s.at !== nation && s.ready <= state.tick);
  // whose armies a spy of ours counts: seen wherever they are, to the last man
  const watched = new Set(atWork.filter((s) => s.mission === 'watch').map((s) => s.at));
  const stock = zeroStock();
  if (self) for (const k of STOCK_KEYS) stock[k] = self.stock[k];
  const income = zeroStock();
  const needs = dailyNeeds(state, nation)[nation] ?? { food: 0, wood: 0, iron: 0, coal: 0, oil: 0 }, upkeep = needs.food;
  const regions = regionBonuses(state.provinces), factoryBonus = countryBonuses(state.provinces, state.nations.length)[nation] ?? 0, mood = countryMood(state.provinces, nation);
  for (const p of state.provinces)
    if (p.owner === nation) {
      const [amount, money] = dailyYield(p, regions[p.id], factoryBonus, dayPercent(state.today, p), mood);
      income[p.resource] += amount;
      income.money += money;
    }
  const armyPay = dailyPay(state, nation)[nation] ?? 0;
  let projection: Projection | null = null;
  if (self) {
    projection = dailyProjection(state, nation);
    if (projection) income.money = projection.net - armyPay;
  }
  const composition = (hp: Record<UnitType, number>) => {
    const c = noUnits();
    for (const t of UNIT_TYPES) c[t] = Math.ceil(hp[t] / UNIT_HP[t]);
    return c;
  };

  return {
    tick: state.tick,
    stock,
    income,
    pay: armyPay,
    upkeep,
    needs,
    factoryBonus,
    mood,
    spies: (self?.spies ?? []).map((s) => ({ ...s })),
    books: [...new Set(atWork.filter((s) => s.mission === 'books').map((s) => s.at))].map((n) => bookOf(state, n)),
    ...(self?.look ? { naming: true as const } : {}),
    ...(self?.perks ? { perks: { ...self.perks } } : {}),
    ...(self?.plan ? { plan: self.plan.map((i) => ({ ...i })) } : {}),
    heroes: { posts: (self?.heroes ?? []).map((p) => ({ ...p })), slots: self ? heroSlots(self) : 1 },
    // its own drones, and those on their way to its land
    flights: (state.flights ?? []).filter((f) => f.owner === nation || (state.provinces[f.target].owner === nation && relationOf(state, f.owner, nation) === 'war')).map((f) => ({ ...f, ...(f.planes ? { planes: { ...f.planes } } : {}) })),
    market: { ...pricesOf(state) },
    marketStep: marketStep(state.nations.filter((n) => n.alive).length),
    marketDays: state.marketDays ? structuredClone(state.marketDays) : null,
    autoFood: self?.autoFood === true,
    ...(state.map ? { map: state.map } : {}),
    me: nation,
    width: state.width,
    height: state.height,
    winner: state.winner,
    nations: state.nations.map((n) => ({
      id: n.id,
      name: n.name,
      color: n.look?.color ?? n.color,
      ...(n.look?.flag ? { flag: n.look.flag } : {}),
      capital: n.capital,
      alive: n.alive,
      isHuman: n.isHuman,
      ...(n.team ? { team: n.team } : {}),
      provinces: owned[n.id],
      relation: relationOf(state, nation, n.id),
      opinionOfMe: n.id === nation ? 0 : (state.opinion[n.id]?.[nation] ?? 0),
      myOpinion: n.id === nation ? 0 : (state.opinion[nation]?.[n.id] ?? 0),
      atWarWith: atWarWith[n.id],
      alliedWith: alliedWith[n.id],
      peaceMade: peaceMadeAt(state, nation, n.id),
      ...(pactUntil(state, nation, n.id) >= 0 ? { pactUntil: pactUntil(state, nation, n.id) } : {}),
    })),
    provinces: state.provinces.map((p) => {
      if (readOnly) return quickView(p, visible[p.id], p.owner === nation, spied.has(p.id));
      const view: ProvinceView = {
        ...p,
        center: [p.center[0], p.center[1]],
        polygon: p.polygon.map(([x, y]) => [x, y] as [number, number]),
        neighbors: p.neighbors.map((e) => ({ ...e })),
        ...(p.sails ? { sails: [...p.sails] } : {}),
        morale: visible[p.id] ? p.morale : null,
        buildings: visible[p.id] ? [...p.buildings] : [],
        construction: p.owner === nation && p.construction ? { ...p.construction } : null,
        recruiting: p.owner === nation && p.recruiting ? { ...p.recruiting } : null,
        visible: visible[p.id],
      };
      // field works and a building's level are seen only where the viewer sees (the spread above copies whatever the province carries)
      if (!visible[p.id]) {
        if (view.fieldworks !== undefined) delete view.fieldworks;
        if (view.levels !== undefined) delete view.levels;
        if (view.hero !== undefined) delete view.hero;
      } else if (p.levels) view.levels = { ...p.levels };
      if (p.owner !== nation) {
        if (view.drones !== undefined) delete view.drones;
        if (view.airPatrol !== undefined) delete view.airPatrol;
        if (view.buildQueue) delete view.buildQueue;
        if (view.recruitQueue) delete view.recruitQueue;
        if (view.rally !== undefined) delete view.rally;
        if (view.planes && !spied.has(p.id)) delete view.planes; // only scouts see what stands on an airfield
      }
      if (view.planes) view.planes = { ...view.planes };
      if (view.buildQueue) view.buildQueue = view.buildQueue.map((q) => ({ ...q }));
      if (view.recruitQueue) view.recruitQueue = [...view.recruitQueue];
      return view;
    }),
    armies: state.armies.filter((a) => armySeen(state, a, seers, visible, watched)).map((a) => {
      const friend = seers[a.owner];
      const next = a.path.length ? a.path[0] : -1;
      const close = friend || watched.has(a.owner) || near.standing[a.at] || near.marching[a.at] || (next >= 0 && near.marching[next]);
      const army: ArmyView = {
        id: a.id,
        owner: a.owner,
        at: a.at,
        path: friend ? [...a.path] : a.path.slice(0, 1),
        onTrack: a.path.length > 0 && routeAt(a, 0) === 'track',
        progressM: a.progressM,
        stepM: a.path.length ? stepM(state, a, a.at, a.path[0], routeAt(a, 0)) : 0,
        // deliberate reveal: visible to anyone who sees the army, FAR included, because a bridge is a physical thing
        pontoon: a.path.length > 0 && routeAt(a, 0) !== 'sail' && crossesRiver(state, a.at, a.path[0]) && bridged(a),
        atSea: atSea(state, a),
        inBattle: a.inBattle,
      };
      // far from every army of ours (and our allies') only a size band shows; near, the exact make-up
      if (close) {
        army.units = unitCount(a);
        army.speedM = armySpeed(a);
        army.trackSpeedM = trackSpeed(a);
        army.bridged = bridged(a);
        army.composition = composition(a.hp);
        if (a.xp) army.xp = { ...a.xp };
        if (a.hero) army.hero = a.hero;
        if (a.dugIn) army.dugIn = true;
      } else army.size = sizeBand(unitCount(a));
      // an enemy or neutral army never shows where it means to go
      if (friend && a.routes) army.routes = [...a.routes];
      if (friend && a.stopM !== undefined && a.path.length) army.stopM = a.stopM;
      if (friend && a.forced) army.forced = true;
      if (friend && a.name) army.name = a.name;
      if (friend && a.patrol) army.patrol = true;
      if (friend && a.retreating) army.retreating = true;
      if (friend && a.rallying) army.rallying = true;
      const out = a.owner === nation && a.inBattle && !readOnly ? retreatTo(state, a) : null;
      if (out !== null) army.retreat = out;
      if (friend && a.work) army.work = { ...a.work };
      if (friend && a.bombard !== undefined) army.bombard = a.bombard;
      return army;
    }),
    paved: (state.paved ?? []).map(([a, b]) => [a, b] as [ProvinceId, ProvinceId]),
    events: state.events
      .filter(sees)
      .map((e) => (e.type === 'report' ? structuredClone(e) : e.type === 'battle' ? { ...e, nations: [...e.nations] } : e.type === 'victory' ? { ...e, allies: [...e.allies] } : e.type === 'air' ? { ...e, foes: [...e.foes], wrecked: [...e.wrecked] } : { ...e })),
    proposals: state.proposals
      .filter((p) => p.from === nation || p.to === nation)
      .filter((p) => !p.rejected || p.from === nation)
      .map((p) => ({ ...p, trade: p.trade ? { ...p.trade } : null })),
    projection,
    rules: { ...state.rules },
    scores: state.scores.map((c) => ({ total: c.total })),
    myScore: state.scores[nation] ? { ...state.scores[nation] } : null,
    ...(state.winner !== null ? { finale: finaleOf(state)! } : {}),
    ...(state.today ? { today: { ...state.today } } : {}),
    ...(self?.mission ? { mission: missionView(state, self.mission, nation) } : {}),
  };
}
