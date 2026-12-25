import { clearColor } from '../sim/worldSetup';
import { HEROES_MOST } from '../sim/balance';
import { HERO_IDS } from '../sim/heroes';
import { cleanArmyName, COUNTRY_COLORS, readFlag } from '../sim/looks';
import { UNIT_HP } from '../sim/balance';
import type { UnitType } from '../sim/types';
import { isMapId } from '../world/scenarios';
import { PLACE_KINDS, SEAT_MOST } from '../sim/places';
import { refreshFromWorld } from '../sim/worldSetup';
import { MARKET_DAYS, MARKET_HIGHEST, MARKET_LOWEST, SOLO_RULES, STEPS_PER_DAY, type GameState } from '../sim';

export const SAVE_KEY = 'frontlinje.save.v7';
/** keys of older versions, removed when a game is saved */
const OLD_KEYS = ['frontlinje.save.v1', 'frontlinje.save.v2', 'frontlinje.save.v3', 'frontlinje.save.v4', 'frontlinje.save.v5', 'frontlinje.save.v6'];
/** set while the start screen still has to tell the player that a game on an older map was closed */
const OLD_MAP_NOTICE_KEY = 'frontlinje.notice.oldmap';

/** 1 (or none): every unit had 10 hit points; 2: each kind has its own (UNIT_HP) */
const UNIT_HP_VERSION = 2;

/** goods and money were counted in tenths of what they are now before a save said so */
const AMOUNTS_VERSION = 10;

export function serialize(state: GameState): string {
  return JSON.stringify({ ...state, unitHp: UNIT_HP_VERSION, amounts: AMOUNTS_VERSION });
}

const TERRAINS = ['plain', 'forest', 'mountain', 'coast'];
const EVENT_TYPES = ['arrived', 'battle', 'report', 'armyDestroyed', 'conquered', 'eliminated', 'region', 'today', 'mission', 'capital', 'victory', 'built', 'recruited', 'starving', 'shortage', 'unpaid', 'drone', 'air', 'hero', 'spy', 'plot', 'uprising', 'warDeclared', 'treatyBroken', 'pactBroken', 'proposed', 'rejected', 'treaty'];
const RELATIONS = ['war', 'peace', 'passage', 'alliance'];
const KINDS = ['peace', 'passage', 'alliance', 'trade', 'pact'];
const RESOURCES = ['food', 'wood', 'iron', 'coal', 'oil'];
const STOCK = [...RESOURCES, 'money'];
const BUILDINGS = ['barracks', 'factory', 'fortress', 'railway', 'harbour', 'works', 'trade', 'hospital', 'airdefence', 'airfield'];
const MISSIONS = ['watch', 'books', 'sabotage', 'unrest'];
const PLANES = ['scout', 'fighter', 'bomber'];
const SCORE_PARTS = ['land', 'building', 'army', 'morale', 'economy'] as const;
const UNITS = ['infantry', 'cavalry', 'artillery', 'armored', 'engineer', 'mountain', 'machinegun', 'tank', 'storm', 'train', 'hero', 'ship', 'destroyer', 'submarine', 'battleship'];
/** unit types added after the first saves: an army without them has none */
const NEW_UNITS = UNITS.slice(4);

const DAY_EVENTS = ['poorHarvest', 'richHarvest', 'oilFind', 'strike'];

function check(ok: boolean, what: string): asserts ok {
  if (!ok) throw new Error(`saved game is damaged: ${what}`);
}
const isObj = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isNat = (v: unknown): v is number => isInt(v) && v >= 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPlanes = (v: unknown) => isObj(v) && Object.entries(v).every(([t, hp]) => PLANES.includes(t) && isNat(hp));
/** a hero's name, or none */
const isHero = (v: unknown) => v === undefined || (HERO_IDS as readonly unknown[]).includes(v);
const isDayEvent = (v: Record<string, any>) => DAY_EVENTS.includes(v.kind) && isNat(v.region);
const isPoint = (v: unknown) => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]);

/**
 * Throws when the text is not a saved game this version can read. Everything the game later
 * relies on is checked here, so a damaged save is refused at the door instead of crashing mid-game.
 */
export function deserialize(json: string): GameState {
  return read(json, [7]);
}

/**
 * A game as the server stored it: also version 6, from before the map had eight provinces per nation. Those are
 * read only so that the match can be closed with a notice (isOldMap); they are never played on.
 */
export function deserializeStored(json: string): GameState {
  return read(json, [6, 7]);
}

/** Everything a game keeps an amount of, as it is counted now: the stores, the day so far and the trades on offer. */
function enlarge(s: Record<string, any>): void {
  const all = (o: unknown) => {
    if (isObj(o)) for (const k of STOCK) if (isInt(o[k])) o[k] *= AMOUNTS_VERSION;
  };
  for (const n of s.nations as unknown[]) if (isObj(n)) {
    all(n.stock);
    if (isObj(n.today)) [n.today.rate, n.today.sum, n.today.given].forEach(all);
  }
  if (Array.isArray(s.proposals)) for (const p of s.proposals as unknown[])
    if (isObj(p) && isObj(p.trade)) for (const k of ['giveAmount', 'getAmount']) if (isInt(p.trade[k])) p.trade[k] *= AMOUNTS_VERSION;
}

function read(json: string, versions: number[]): GameState {
  const s: unknown = JSON.parse(json);
  check(isObj(s), 'not a saved game');
  check(versions.includes(s.version as number), 'unknown version');
  check(Array.isArray(s.provinces) && Array.isArray(s.nations) && Array.isArray(s.armies) && Array.isArray(s.events), 'lists');
  // older games know only the first four unit types: the rest are none (everything else stays a check below)
  for (const a of s.armies as unknown[])
    if (isObj(a) && isObj(a.hp)) for (const u of NEW_UNITS) if (!(u in a.hp)) a.hp[u] = 0;
  // units had 10 hit points each before every kind got its own: the same units, as whole or as hurt as they were
  if (s.unitHp === undefined) for (const a of s.armies as unknown[]) if (isObj(a) && isObj(a.hp)) for (const u of UNITS) if (isNat(a.hp[u])) a.hp[u] = Math.ceil((a.hp[u] * UNIT_HP[u as UnitType]) / 10);
  check(s.unitHp === undefined || s.unitHp === UNIT_HP_VERSION, 'hit points');
  delete s.unitHp;
  if (s.amounts === undefined) enlarge(s);
  check(s.amounts === undefined || s.amounts === AMOUNTS_VERSION, 'amounts');
  delete s.amounts;
  check(s.mapVersion === undefined || isNat(s.mapVersion), 'map version');
  check(s.map === undefined || isMapId(s.map), 'map');
  const provinceCount = Array.isArray(s.provinces) ? s.provinces.length : 0;
  check(
    s.paved === undefined ||
      (Array.isArray(s.paved) &&
        s.paved.every((p: unknown, i: number) => {
          if (!Array.isArray(p) || p.length !== 2 || !isNat(p[0]) || !isNat(p[1]) || p[0] >= p[1] || p[1] >= provinceCount) return false;
          // sorted, and each pair once
          const q = (s.paved as number[][])[i - 1];
          return i === 0 || q[0] < p[0] || (q[0] === p[0] && q[1] < p[1]);
        })),
    'paved tracks',
  );
  const market = s.market;
  check(
    market === undefined || (isObj(market) && RESOURCES.every((g) => isNat(market[g]) && (market[g] as number) >= MARKET_LOWEST && (market[g] as number) <= MARKET_HIGHEST)),
    'market',
  );
  const dayList = s.marketDays;
  check(
    dayList === undefined || (isObj(dayList) && RESOURCES.every((g) => Array.isArray(dayList[g]) && (dayList[g] as unknown[]).length <= MARKET_DAYS && (dayList[g] as unknown[]).every((v) => isNat(v) && v >= MARKET_LOWEST && v <= MARKET_HIGHEST))),
    'market days',
  );
  check(isNat(s.tick) && isNat(s.rng) && isNat(s.seed) && isNat(s.nextArmyId), 'counters');
  check(isNum(s.width) && isNum(s.height) && s.width > 0 && s.height > 0, 'map size');
  const provinces = s.provinces.length, nations = s.nations.length;
  check(provinces > 0 && nations >= 2, 'empty');
  const isProvince = (v: unknown) => isNat(v) && v < provinces;
  const isNation = (v: unknown) => isNat(v) && v < nations;
  check(s.winner === null || isNation(s.winner), 'winner');

  s.provinces.forEach((p: unknown, i: number) => {
    check(isObj(p) && p.id === i && typeof p.name === 'string', 'province');
    check(isPoint(p.center) && Array.isArray(p.polygon) && p.polygon.length >= 3 && p.polygon.every(isPoint), 'province shape');
    check(Array.isArray(p.neighbors) && p.neighbors.every((e: unknown) => isObj(e) && isProvince(e.to) && isInt(e.km) && e.km > 0 && (e.track === undefined || e.track === true) && (e.river === undefined || e.river === true) && (e.sea === undefined || e.sea === true)), 'roads');
    check(p.sails === undefined || (Array.isArray(p.sails) && p.sails.every(isProvince)), 'sailing reach');
    check(p.out === undefined || p.out === true, 'land outside');
    check(p.fieldworks === undefined || p.fieldworks === true, 'field works');
    check(p.region === undefined || isNat(p.region), 'region');
    check(p.rally === undefined || isProvince(p.rally), 'gathering place');
    check(p.place === undefined || PLACE_KINDS.includes(p.place as (typeof PLACE_KINDS)[number]), 'special place');
    check(p.rich === undefined || (isNat(p.rich) && p.rich <= 200), 'richness');
    check(TERRAINS.includes(p.terrain) && isNation(p.owner) && isInt(p.morale) && p.morale >= 0 && p.morale <= 100, 'province state');
    check(RESOURCES.includes(p.resource) && Array.isArray(p.buildings), 'province economy');
    check(p.buildings.every((b: unknown) => BUILDINGS.includes(b as string)) && new Set(p.buildings).size === p.buildings.length, 'buildings');
    check(p.levels === undefined || (isObj(p.levels) && Object.entries(p.levels).every(([b, l]) => (p.buildings as string[]).includes(b) && isNat(l) && l >= 2 && l <= 4)), 'building levels');
    check(p.construction === null || (isObj(p.construction) && BUILDINGS.includes(p.construction.building) && isNat(p.construction.done)), 'construction');
    check(p.drones === undefined || (isNat(p.drones) && p.drones >= 1 && p.drones <= 5), 'drones');
    check(p.planes === undefined || isPlanes(p.planes), 'planes');
    check(p.airPatrol === undefined || p.airPatrol === true, 'air patrol');
    check(isHero(p.hero), 'hero in a province');
    check(p.buildQueue === undefined || (Array.isArray(p.buildQueue) && p.buildQueue.length > 0 && p.buildQueue.every((q: unknown) => isObj(q) && BUILDINGS.includes(q.building) && isNat(q.level) && q.level >= 1 && q.level <= 4)), 'building queue');
    check(p.recruitQueue === undefined || (Array.isArray(p.recruitQueue) && p.recruitQueue.length > 0 && p.recruitQueue.every((u: unknown) => u === 'drone' || PLANES.includes(u as string) || UNITS.includes(u as string))), 'recruiting queue');
    check(p.recruiting === null || (isObj(p.recruiting) && (p.recruiting.unit === 'drone' || PLANES.includes(p.recruiting.unit) || UNITS.includes(p.recruiting.unit)) && isNat(p.recruiting.done)), 'recruiting');
  });
  s.nations.forEach((n: unknown, i: number) => {
    check(isObj(n) && n.id === i && typeof n.name === 'string' && typeof n.color === 'string', 'nation');
    n.color = clearColor(n.color as string);
    check(isProvince(n.capital) && typeof n.isHuman === 'boolean' && typeof n.alive === 'boolean' && (n.autoFood === undefined || n.autoFood === true), 'nation state');
    check(isObj(n.stock) && STOCK.every((k) => isNat(n.stock[k])), 'stock');
    check(n.today === undefined || (isObj(n.today) && [n.today.rate, n.today.sum, n.today.given].every((d: unknown) => isObj(d) && STOCK.every((k) => isInt(d[k])))), 'the day so far');
    check(n.heroSlots === undefined || (isNat(n.heroSlots) && n.heroSlots >= 1 && n.heroSlots <= HEROES_MOST), 'hero places');
    check(n.heroes === undefined || (Array.isArray(n.heroes) && n.heroes.every((h: unknown) => isObj(h) && h.hero !== undefined && isHero(h.hero) && isNat(h.ready) && (h.alone === undefined || h.alone === true) && (h.army === undefined || isNat(h.army)) && (h.province === undefined || isProvince(h.province)))), 'heroes');
    check(n.spies === undefined || (Array.isArray(n.spies) && n.spies.length > 0 && n.spies.every((v: unknown) => isObj(v) && isNat(v.id) && isNation(v.at) && MISSIONS.includes(v.mission) && isNat(v.ready))), 'spies');
    check(n.look === undefined || (isObj(n.look) && (n.look.color === undefined || (COUNTRY_COLORS as readonly unknown[]).includes(n.look.color)) && (n.look.flag === undefined || readFlag(n.look.flag) !== null)), 'look');
    check(n.planned === undefined || isNat(n.planned), 'production count');
    check(n.plan === undefined || (Array.isArray(n.plan) && n.plan.length > 0 && n.plan.length <= 50 && new Set(n.plan.map((i: unknown) => isObj(i) && i.id)).size === n.plan.length && n.plan.every((i: unknown) => isObj(i) && isNat(i.id) && i.id <= (n.planned ?? 0) && isProvince(i.province) && (i.building === undefined) !== (i.unit === undefined) && (i.again === undefined || (i.again === true && i.unit !== undefined)) && (i.building === undefined || BUILDINGS.includes(i.building)) && (i.unit === undefined || i.unit === 'drone' || PLANES.includes(i.unit as string) || UNITS.includes(i.unit as string)))), 'production list');
    check(n.perks === undefined || (isObj(n.perks) && isNat(n.perks.queue) && n.perks.queue <= 20 && isNat(n.perks.faster) && n.perks.faster <= 50), 'membership');
    delete n.statecraft; // games from before politics and taxes were dropped still carry them
  });
  const ids = new Set<number>();
  for (const a of s.armies as unknown[]) {
    check(isObj(a) && isNat(a.id) && a.id < s.nextArmyId && !ids.has(a.id), 'army id');
    ids.add(a.id);
    check(isNation(a.owner) && isObj(a.hp) && UNITS.every((u) => isNat(a.hp[u])), 'army strength');
    check(UNITS.some((u) => a.hp[u] > 0), 'empty army');
    check(isProvince(a.at) && Array.isArray(a.path) && a.path.every(isProvince), 'army position');
    check(isNum(a.progressM) && a.progressM >= 0 && typeof a.inBattle === 'boolean', 'army state');
    check(a.routes === undefined || (Array.isArray(a.routes) && a.routes.length === a.path.length && a.routes.every((r: unknown) => r === 'road' || r === 'track' || r === 'sail')), 'army routes');
    check(a.surprise === undefined || a.surprise === true, 'army surprise');
    check(a.riverRounds === undefined || (Number.isInteger(a.riverRounds) && a.riverRounds >= 1 && a.riverRounds <= 3), 'army river rounds');
    check((a.dugIn === undefined || a.dugIn === true) && (a.forced === undefined || a.forced === true) && (a.patrol === undefined || a.patrol === true) && isHero(a.hero) && (a.name === undefined || !!cleanArmyName(a.name)), 'army orders');
    // before each kind of unit had its own, an army had one experience for all of them
    if (isNat(a.xp)) a.xp = Object.fromEntries(UNITS.filter((u) => a.hp[u] > 0 && a.xp > 0).map((u) => [u, a.xp]));
    check(a.xp === undefined || (isObj(a.xp) && Object.entries(a.xp).every(([u, v]) => (UNITS as readonly string[]).includes(u) && isNat(v))), 'army experience');
    check([a.forcedSteps, a.met].every((v) => v === undefined || isNat(v)), 'army service');
    check(a.bombard === undefined || isProvince(a.bombard), 'army bombard');
    check(a.stopM === undefined || (isNat(a.stopM) && a.stopM > 0), 'army stop');
    check(a.sneak === undefined || (Array.isArray(a.sneak) && a.sneak.length > 0 && a.sneak.every(isNation)), 'army attacking');
    check([a.returning, a.retreating, a.rallying, a.apart].every((v) => v === undefined || v === true), 'army turning back');
    check(
      a.work === undefined ||
        (isObj(a.work) && isNat(a.work.done) && (a.work.kind === 'dig' || a.work.kind === 'entrench' || (a.work.kind === 'pave' && isProvince(a.work.to)))),
      'army work',
    );
  }
  check(s.flights === undefined || (Array.isArray(s.flights) && s.flights.every((f: unknown) => isObj(f) && isNation(f.owner) && isProvince(f.from) && isProvince(f.target) && isNat(f.left) && isNat(f.done) && (f.planes === undefined || isPlanes(f.planes)) && (f.home === undefined || f.home === true) && (f.rebase === undefined || f.rebase === true) && (f.ace === undefined || f.ace === true))), 'flights');
  check(s.sighted === undefined || (Array.isArray(s.sighted) && s.sighted.every((v: unknown) => isObj(v) && isNation(v.nation) && isProvince(v.province) && isNat(v.until))), 'sightings');
  const isMission = (m: unknown) =>
    isObj(m) && (m.kind === 'region' ? isNat(m.region) : m.kind === 'capital' ? isProvince(m.province) : ['build', 'land', 'army'].includes(m.kind) && isNat(m.count) && m.count >= 1 && (m.kind !== 'build' || BUILDINGS.includes(m.building)));
  for (const n of s.nations as Record<string, any>[]) check((n.lostCapital === undefined || isProvince(n.lostCapital)) && (n.team === undefined || ((n.team === 1 || n.team === 2) && isObj(s.rules) && s.rules.teams !== undefined)) && (n.bounty === undefined || (isNat(n.bounty) && n.bounty <= 500)) && (n.seats === undefined || (isNat(n.seats) && n.seats <= SEAT_MOST)) && (n.mission === undefined || isMission(n.mission)) && (n.missionDone === undefined || (n.mission !== undefined && isNat(n.missionDone))), 'mission');
  check(s.changes === undefined || (Array.isArray(s.changes) && s.changes.length % 3 === 0 && s.changes.every((v: unknown, i: number) => (i % 3 === 1 ? isProvince(v) : i % 3 === 2 ? isNation(v) : isNat(v)))), 'changes of owner');
  check(s.bounties === undefined || (Array.isArray(s.bounties) && s.bounties.every(isProvince)), 'land taken from the leader');
  check(s.fallen === undefined || (isObj(s.fallen) && Object.entries(s.fallen).every(([p, n]) => isProvince(Number(p)) && isNat(n))), 'fallen');
  const isCounts = (v: unknown) => isObj(v) && Object.entries(v).every(([t, n]) => UNITS.includes(t) && isNat(n));
  const PLACES = ['province', 'road', 'sea'], CAUSES = ['terrain', 'fortress', 'stronghold', 'works', 'dugIn', 'river', 'surprise', 'morale', 'stars', 'hero'];
  /** what a battle going on and one that is over have in common */
  const isBattle = (b: Record<string, any>) =>
    isProvince(b.province) && PLACES.includes(b.place) &&
    Array.isArray(b.sides) && b.sides.every((x: unknown) => isObj(x) && isNation(x.nation) && isCounts(x.brought) && isCounts(x.lost) && (x.away === undefined || isNat(x.away))) &&
    Array.isArray(b.causes) && b.causes.every((c: unknown) => isObj(c) && CAUSES.includes(c.what) && isNation(c.nation) && (c.value === undefined || isNat(c.value)) && isHero(c.hero));
  check(s.battles === undefined || (Array.isArray(s.battles) && s.battles.every((b: unknown) => isObj(b) && isBattle(b) && isNat(b.from) && Array.isArray(b.armies) && b.armies.every(isNat))), 'battles');
  check(s.today === undefined || (isObj(s.today) && isDayEvent(s.today)), 'event of the day');
  for (const e of s.events as unknown[]) {
    check(isObj(e) && isNat(e.tick) && EVENT_TYPES.includes(e.type), 'event');
    if (e.type === 'today') check(isDayEvent(e), 'event of the day');
    if (e.type === 'capital') check(isNation(e.nation) && isNation(e.by) && isProvince(e.province) && (e.what === 'lost' || e.what === 'back'), 'capital event');
    if (e.type === 'conquered') check(e.bounty === undefined || isNat(e.bounty), 'conquered event');
    if (e.type === 'mission') check(isNation(e.nation) && isMission(e.mission), 'mission event');
    if (e.type === 'report') check(isBattle(e) && isNat(e.hours) && Array.isArray(e.won) && e.won.every(isNation), 'battle report');
    if (e.type === 'battle') check(Array.isArray(e.nations) && e.nations.every(isNation), 'battle event');
    if (e.type === 'region') check(isNation(e.nation) && isNat(e.region) && typeof e.held === 'boolean', 'region event');
    if (e.type === 'built') check(BUILDINGS.includes(e.building), 'built event');
    if (e.type === 'starving') check(isNat(e.deserted), 'starving event');
    if (e.type === 'unpaid') check(isNation(e.nation), 'unpaid event');
    if (e.type === 'shortage') check(isNation(e.nation) && Array.isArray(e.goods) && e.goods.every((g: unknown) => RESOURCES.includes(g as string)), 'shortage event');
    if (e.type === 'recruited') check(e.unit === 'drone' || PLANES.includes(e.unit) || UNITS.includes(e.unit), 'recruited event');
    if (e.type === 'drone') check(isNation(e.nation) && isNation(e.target) && isProvince(e.province) && (e.result === 'shot' || e.result === 'hit') && (e.building === undefined || BUILDINGS.includes(e.building)), 'drone event');
    if (e.type === 'air') check(isNation(e.nation) && isProvince(e.province) && Array.isArray(e.foes) && e.foes.every(isNation) && [e.planes, e.lost, e.downed, e.killed].every(isNat) && Array.isArray(e.wrecked) && e.wrecked.every((b: unknown) => BUILDINGS.includes(b as string)), 'air event');
    if (e.type === 'hero') check(isNation(e.nation) && isHero(e.hero) && ['arrived', 'lost', 'slot'].includes(e.what), 'hero event');
    if (e.type === 'spy') check(isNation(e.nation) && isNation(e.target) && MISSIONS.includes(e.mission) && (e.what === 'caught' || e.what === 'done') && (e.province === undefined || isProvince(e.province)) && (e.building === undefined || BUILDINGS.includes(e.building)), 'spy event');
    if (e.type === 'plot') check(isNation(e.nation) && isProvince(e.province) && (e.building === undefined || BUILDINGS.includes(e.building)), 'plot event');
    if (e.type === 'victory') check(Array.isArray(e.allies) && e.allies.every(isNation), 'victory event');
    if (e.type === 'pactBroken') check(isNation(e.nation) && isNation(e.target), 'broken promise');
    if (['warDeclared', 'treatyBroken', 'proposed', 'rejected', 'treaty'].includes(e.type))
      check(
        isNation(e.nation) && isNation(e.target) &&
          (e.type === 'warDeclared' ? e.kind === undefined
            : e.type === 'treatyBroken' ? e.kind === 'passage' || e.kind === 'alliance'
            : KINDS.includes(e.kind)),
        'diplomacy event',
      );
  }

  check(Array.isArray(s.relations) && s.relations.length === (nations * (nations - 1)) / 2, 'relations');
  check(s.relations.every((r: unknown) => RELATIONS.includes(r as string)), 'relation');
  check(Array.isArray(s.peaceMade) && s.peaceMade.length === s.relations.length, 'peace days');
  check(s.peaceMade.every((t: unknown) => Number.isInteger(t) && (t as number) >= -1 && (t as number) <= s.tick), 'peace day');
  check(
    Array.isArray(s.opinion) && s.opinion.length === nations &&
      s.opinion.every((row: unknown) => Array.isArray(row) && row.length === nations && row.every((v) => isInt(v) && v >= -100 && v <= 100)),
    'opinions',
  );
  check(s.pacts === undefined || (Array.isArray(s.pacts) && s.pacts.every((q: unknown) => Array.isArray(q) && q.length === 3 && isNation(q[0]) && isNation(q[1]) && q[0] < q[1] && isNat(q[2]))), 'promises');
  check(isNat(s.nextProposalId) && Array.isArray(s.proposals), 'proposals');
  const proposalIds = new Set<number>();
  for (const p of s.proposals as unknown[]) {
    check(isObj(p) && isNat(p.id) && p.id < s.nextProposalId && !proposalIds.has(p.id), 'proposal id');
    proposalIds.add(p.id);
    check(isNation(p.from) && isNation(p.to) && p.from !== p.to && KINDS.includes(p.kind), 'proposal');
    check(isNat(p.expires) && typeof p.rejected === 'boolean', 'proposal state');
    if (p.kind === 'trade') {
      const t = p.trade;
      check(isObj(t) && STOCK.includes(t.give) && STOCK.includes(t.get) && t.give !== t.get, 'trade goods');
      check(isNat(t.giveAmount) && t.giveAmount > 0 && isNat(t.getAmount) && t.getAmount > 0, 'trade amounts');
    } else check(p.trade === null && (p.kind === 'pact' ? isNat(p.days) && p.days >= 1 && p.days <= 30 : p.days === undefined), 'proposal terms');
  }
  const r = s.rules;
  check(
    isObj(r) && (r.victory === 'conquest' || r.victory === 'score') &&
      (r.lastDay === null || (isInt(r.lastDay) && r.lastDay >= 1)) &&
      (r.maxAllies === null || (isInt(r.maxAllies) && r.maxAllies >= 1)) &&
      (r.aiCanWin === undefined || typeof r.aiCanWin === 'boolean') &&
      (r.peaceDays === undefined || (isInt(r.peaceDays) && r.peaceDays >= 1 && r.peaceDays <= 100)) &&
      (r.cards === undefined || r.cards === true) &&
      (r.challenge === undefined || r.challenge === true) &&
      (r.teams === undefined || r.teams === 2 || r.teams === 3) &&
      [r.bounty, r.retreat, r.levy, r.places].every((v) => v === undefined || v === true) &&
      (r.levelDays === undefined || (Array.isArray(r.levelDays) && r.levelDays.length === 3 && r.levelDays.every((d: unknown, i: number) => isInt(d) && d >= 1 && (i === 0 || d >= r.levelDays[i - 1])))),
    'rules',
  );
  check(Array.isArray(s.scores) && (s.scores.length === 0 || s.scores.length === nations), 'scores');
  for (const c of s.scores as unknown[]) {
    // the same games had a score part for how the country was run
    if (isObj(c) && isInt(c.rule) && isInt(c.total)) {
      c.total -= c.rule;
      delete c.rule;
    }
    const parts = isObj(c) ? SCORE_PARTS.map((k) => c[k]) : [];
    check(isObj(c) && parts.every((v) => isInt(v) && v >= 0 && v <= 500) && (c.mission === undefined || (isNat(c.mission) && c.mission <= 500)) && (c.bounty === undefined || (isNat(c.bounty) && c.bounty <= 500)) && (c.seats === undefined || (isNat(c.seats) && c.seats <= SEAT_MOST)) && c.total === parts.reduce((a, b) => a + b, 0) + (c.mission ?? 0) + (c.bounty ?? 0) + (c.seats ?? 0), 'scores');
  }
  return s as unknown as GameState;
}

/** Saving is best effort: a full or blocked browser store must never stop the game. */
export function saveToBrowser(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
    for (const key of OLD_KEYS) localStorage.removeItem(key);
  } catch {
    // nothing to do: the game goes on unsaved
  }
}

/** The saved game, or null when there is none. A damaged save is thrown away. */
export function loadFromBrowser(): GameState | null {
  let text: string | null;
  try {
    text = localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (text === null) return null;
  try {
    const state = deserialize(text);
    // a game saved under the old conquest rules goes on by points
    if (state.rules.victory === 'conquest') state.rules = { ...SOLO_RULES };
    if (!state.rules.challenge) delete state.rules.aiCanWin; // it could once; the computer only fills the map now
    refreshFromWorld(state);
    return state;
  } catch {
    clearSave();
    return null;
  }
}

/**
 * Whether the start screen should say that a game on an older map was closed. A save found under a key of an older
 * version is removed here and the notice is left to be shown; asking again gives the same answer until it is cleared.
 */
export function readOldMapNotice(): boolean {
  try {
    let found = false;
    for (const key of OLD_KEYS) {
      if (localStorage.getItem(key) === null) continue;
      found = true;
      localStorage.removeItem(key);
    }
    if (found) localStorage.setItem(OLD_MAP_NOTICE_KEY, '1');
    return localStorage.getItem(OLD_MAP_NOTICE_KEY) !== null;
  } catch {
    return false;
  }
}

/** the notice has been shown: it is not shown again */
export function clearOldMapNotice(): void {
  try {
    localStorage.removeItem(OLD_MAP_NOTICE_KEY);
  } catch {
    // ignore
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
