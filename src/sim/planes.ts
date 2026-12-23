// Planes: they belong to an airfield, fly out from it on one mission at a time and come back. A flight may mix the three kinds:
// scouts lift the fog, bombers hit troops and buildings, and fighters escort them, or meet what comes when they patrol from home.
import { levelOf } from './buildings';
import {
  HERO_PERCENT, AIRFIELD_PLANES, BOMBER_BUILDING_CHANCE, BOMBER_MORALE, DAMAGE_ROLL_MAX, DAMAGE_ROLL_MIN, DRONE_CAUGHT_PERCENT, PLANES, SCOUTED_HOURS, STEPS_PER_HOUR,
} from './balance';
import { flightKm, shotDownPercent, wreck } from './drones';
import { pushEvent } from './movement';
import { EDGE_PERCENT } from './power';
import { areAtWar } from './relations';
import { randInt } from './rng';
import { strikeTroops } from './sea';
import { PLANE_TYPES, type Building, type Flight, type GameState, type NationId, type PlaneHp, type PlaneType, type Province, type ProvinceId, type Recruit } from './types';

export const isPlane = (u: Recruit): u is PlaneType => (PLANE_TYPES as readonly string[]).includes(u);
export const planeCount = (planes: PlaneHp | undefined, t: PlaneType): number => Math.ceil((planes?.[t] ?? 0) / PLANES[t].hp);
export const planesIn = (planes: PlaneHp | undefined): number => PLANE_TYPES.reduce((n, t) => n + planeCount(planes, t), 0);

/** how far a mixed flight reaches, km, and how many steps it takes: both as the weakest kind in it */
export const flightRange = (kinds: readonly PlaneType[]): number => Math.min(...kinds.map((t) => PLANES[t].km));
export const planeSteps = (a: Pick<Province, 'center'>, b: Pick<Province, 'center'>, kinds: readonly PlaneType[]): number =>
  Math.max(1, Math.ceil((flightKm(a, b) * 1000) / Math.min(...kinds.map((t) => PLANES[t].speedM))));
/** the most planes an airfield keeps */
export const airfieldRoom = (p: Pick<Province, 'buildings' | 'levels'>): number => levelOf(p, 'airfield') * AIRFIELD_PLANES;

/** the kinds there are any of */
const kindsOf = (planes: PlaneHp | undefined): PlaneType[] => PLANE_TYPES.filter((t) => (planes?.[t] ?? 0) > 0);

/** planes that live at an airfield: those that stand there, are out from it or on their way to it, or are being built or waited for */
export function planesOf(state: Pick<GameState, 'flights'>, p: Pick<Province, 'id' | 'planes' | 'recruiting' | 'recruitQueue'>): number {
  let n = planesIn(p.planes) + (p.recruiting && isPlane(p.recruiting.unit) ? 1 : 0) + (p.recruitQueue ?? []).filter(isPlane).length;
  for (const f of state.flights ?? []) if (f.planes && (f.home || f.rebase ? f.target : f.from) === p.id) n += planesIn(f.planes);
  return n;
}

function setPlanes(p: Province, planes: PlaneHp): void {
  const left = kindsOf(planes);
  if (left.length) p.planes = Object.fromEntries(left.map((t) => [t, planes[t]!]));
  else delete p.planes;
  if (!p.planes?.fighter) delete p.airPatrol;
}
export function addPlanes(p: Province, planes: PlaneHp): void {
  const all = { ...p.planes };
  for (const t of kindsOf(planes)) all[t] = (all[t] ?? 0) + planes[t]!;
  setPlanes(p, all);
}

const takeOff = (state: GameState, f: Flight): void => {
  state.flights = [...(state.flights ?? []), f];
};
export function sendPlanes(state: GameState, owner: NationId, from: ProvinceId, target: ProvinceId, count: Partial<Record<PlaneType, number>>): void {
  const base = state.provinces[from], rest = { ...base.planes }, planes: PlaneHp = {};
  for (const t of PLANE_TYPES) {
    if (!count[t]) continue;
    planes[t] = Math.min(count[t]! * PLANES[t].hp, rest[t] ?? 0);
    rest[t] = (rest[t] ?? 0) - planes[t]!;
  }
  setPlanes(base, rest);
  const rebase = state.provinces[target].owner === owner;
  takeOff(state, { owner, from, target, left: state.tick, done: state.tick + planeSteps(base, state.provinces[target], kindsOf(planes)), planes, ...(rebase ? { rebase: true as const } : {}), ...(base.hero === 'vega' ? { ace: true as const } : {}) });
}

/** the airfields whose fighters on patrol meet what `owner` flies at `target`, by id */
function patrolsNear(state: GameState, owner: NationId, target: Province): Province[] {
  return state.provinces.filter((p) => p.airPatrol && p.planes?.fighter && p.buildings.includes('airfield') && areAtWar(state, owner, p.owner) && flightKm(p, target) <= PLANES.fighter.km);
}

/** True when a fighter on patrol shoots a drone down before it gets there. */
export function droneCaught(state: GameState, owner: NationId, target: Province): boolean {
  const fighters = patrolsNear(state, owner, target).reduce((n, p) => n + planeCount(p.planes, 'fighter'), 0);
  return fighters > 0 && randInt(state, 1, 100) <= Math.min(DRONE_CAUGHT_PERCENT.most, fighters * DRONE_CAUGHT_PERCENT.each);
}

/** planes that fight together, and the percent of their strength they fight at */
interface Pool {
  hp: PlaneHp;
  percent: number;
}
const led = (hp: PlaneHp, ace: boolean): Pool => ({ hp, percent: ace ? HERO_PERCENT.vega : 100 });

/** what these planes are worth in the air, in hundredths: fighters attack (harder against what is no fighter), the others only defend themselves */
function airPower(planes: readonly Pool[], foes: readonly Pool[]): number {
  let all = 0, weak = 0;
  for (const { hp: f } of foes)
    for (const t of kindsOf(f)) {
      all += f[t]!;
      if (t !== 'fighter') weak += f[t]!;
    }
  const edge = all > 0 ? 100 + Math.floor((EDGE_PERCENT * weak) / all) : 100;
  let sum = 0;
  for (const p of planes) for (const t of kindsOf(p.hp)) sum += planeCount(p.hp, t) * (t === 'fighter' ? PLANES.fighter.attack * edge : PLANES[t].defence * 100) * p.percent;
  return Math.floor(sum / 100);
}
/** fighters are hit first: they cover the rest */
const AIR_HIT_ORDER: readonly PlaneType[] = ['fighter', 'scout', 'bomber'];
function hit(planes: readonly Pool[], damage: number): void {
  for (const t of AIR_HIT_ORDER)
    for (const { hp: p } of planes) {
      const h = Math.min(damage, p[t] ?? 0);
      if (h > 0) p[t]! -= h;
      damage -= h;
    }
}
/** passes each side makes at the other before the planes have flown on */
const AIR_ROUNDS = 2;
function airFight(state: GameState, a: readonly Pool[], b: readonly Pool[]): void {
  for (let i = 0; i < AIR_ROUNDS && a.some((p) => planesIn(p.hp)) && b.some((p) => planesIn(p.hp)); i++) {
    const roll = (n: number) => Math.floor((n * randInt(state, DAMAGE_ROLL_MIN, DAMAGE_ROLL_MAX)) / 10000);
    const byA = roll(airPower(a, b)), byB = roll(airPower(b, a));
    hit(b, byA);
    hit(a, byB);
  }
}

/** Comes down: at the airfield it makes for, or the nearest other one of its country in reach. With none it is lost. */
function land(state: GameState, f: Flight): void {
  const at = state.provinces[f.target];
  const open = (p: Province) => p.owner === f.owner && p.buildings.includes('airfield');
  if (open(at)) return addPlanes(at, f.planes!);
  let best: Province | null = null;
  for (const p of state.provinces) if (open(p) && flightKm(at, p) <= PLANES.scout.km && (!best || flightKm(at, p) < flightKm(at, best))) best = p;
  if (best) addPlanes(best, f.planes!);
}

/** A flight of planes has arrived: home, or over its target, where it fights its way in, does its work and turns back. */
export function planesArrive(state: GameState, f: Flight): void {
  const p = state.provinces[f.target], own = p.owner === f.owner;
  if (f.home || (f.rebase && own)) return land(state, f);
  const planes: PlaneHp = { ...f.planes }, sent = planesIn(planes), war = areAtWar(state, f.owner, p.owner);
  const turnHome = () => {
    if (planesIn(planes) > 0) takeOff(state, { owner: f.owner, from: f.target, target: f.from, left: state.tick, done: state.tick + planeSteps(p, state.provinces[f.from], kindsOf(planes)), planes, home: true });
  };
  // peace has come, or the land has changed hands: only scouts still have something to do here
  if (own || f.rebase || (!war && !planes.scout)) return turnHome();

  const guards = patrolsNear(state, f.owner, p);
  // fighters that come along also go for what stands on the field below
  const fields = war && planes.fighter && p.planes && !guards.includes(p) ? [...guards, p] : guards;
  // an airfield on patrol meets them with its fighters alone
  const pools = fields.map((b): PlaneHp => (guards.includes(b) ? { fighter: b.planes!.fighter } : { ...b.planes }));
  const before = pools.reduce((n, x) => n + planesIn(x), 0);
  if (before > 0) airFight(state, [led(planes, f.ace === true)], pools.map((hp, i) => led(hp, fields[i].hero === 'vega')));
  fields.forEach((b, i) => setPlanes(b, { ...b.planes, ...pools[i] }));
  const downed = before - pools.reduce((n, x) => n + planesIn(x), 0);

  let killed = 0;
  const wrecked: Building[] = [];
  if (war) {
    // the guns on the ground are half as sure of a plane as of a drone
    const chance = Math.floor(shotDownPercent(p) / 2);
    if (chance > 0)
      for (const t of PLANE_TYPES)
        for (let n = planeCount(planes, t); n > 0; n--) if (randInt(state, 1, 100) <= chance) planes[t] = Math.max(0, planes[t]! - PLANES[t].hp);
    const bombers = planeCount(planes, 'bomber');
    if (bombers > 0) {
      killed = strikeTroops(state, p, f.owner, Math.floor((bombers * PLANES.bomber.attack * randInt(state, DAMAGE_ROLL_MIN, DAMAGE_ROLL_MAX) * (f.ace ? HERO_PERCENT.vega : 100)) / 10000));
      p.morale = Math.max(0, p.morale - bombers * BOMBER_MORALE);
      for (let i = 0; i < bombers && p.buildings.length; i++) if (randInt(state, 1, 100) <= BOMBER_BUILDING_CHANCE) wrecked.push(wreck(state, p));
    }
  }
  const scouted = (planes.scout ?? 0) > 0;
  if (scouted) state.sighted = [...(state.sighted ?? []), { nation: f.owner, province: p.id, until: state.tick + SCOUTED_HOURS * STEPS_PER_HOUR }];
  const foes = [...new Set([...(war ? [p.owner] : []), ...guards.map((b) => b.owner)])].sort((x, y) => x - y);
  pushEvent(state, { tick: state.tick, type: 'air', nation: f.owner, foes, province: p.id, planes: sent, lost: sent - planesIn(planes), downed, killed, wrecked: [...new Set(wrecked)], ...(scouted ? { scouted: true as const } : {}) });
  turnHome();
}

/** Once a day the ground crews mend the planes that stand at an airfield. */
export function mendPlanes(state: GameState): void {
  for (const p of state.provinces) if (p.planes && p.buildings.includes('airfield')) for (const t of kindsOf(p.planes)) p.planes[t] = planeCount(p.planes, t) * PLANES[t].hp;
}

/** What scouts saw some time ago is no longer known. */
export function forgetSightings(state: GameState): void {
  if (!state.sighted) return;
  const fresh = state.sighted.filter((s) => s.until > state.tick);
  if (fresh.length) state.sighted = fresh;
  else delete state.sighted;
}
