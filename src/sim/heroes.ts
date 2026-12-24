// Heroes: fourteen invented people, each with one thing they are good at. A country sends a few of them out, each to an army or a
// province of its own. `Nation.heroes` says who is where; the army or province carries the name of the hero that has arrived, for the rules.
import { hasHeroes } from '../world/eras';
import { eraOf } from '../world/scenarios';
import { DAYS_HERO_AWAY, HEROES_MOST, HERO_TRAVEL_STEPS, STEPS_PER_DAY, UNIT_HP } from './balance';
import { pushEvent } from './movement';
import { regionStandings } from './regions';
import { noUnits, type ArmyId, type GameState, type HeroId, type HeroPost, type Nation, type NationId, type ProvinceId } from './types';

export const ARMY_HEROES: readonly HeroId[] = ['falk', 'orlov', 'brandt', 'moreau', 'lindqvist', 'hale', 'stahl', 'clara', 'shadow'];
export const PROVINCE_HEROES: readonly HeroId[] = ['varga', 'finch', 'okoye', 'ruiz', 'vega'];
export const HERO_IDS: readonly HeroId[] = [...ARMY_HEROES, ...PROVINCE_HEROES];

/** out of the country's service for a while, after the army or province was lost */
export const isAway = (p: HeroPost): boolean => p.army === undefined && p.province === undefined;
/** how many may be out at once: one, and one more for each of the first regions held */
export const heroSlots = (n: Pick<Nation, 'heroSlots'>): number => n.heroSlots ?? 1;
export const heroesOut = (posts: readonly HeroPost[] | undefined): number => (posts ?? []).filter((p) => !isAway(p)).length;

function setPosts(n: Nation, posts: HeroPost[]): void {
  if (posts.length) n.heroes = posts;
  else delete n.heroes;
}

/** takes the hero's name off the army or province it was with */
function unmark(state: GameState, post: HeroPost): void {
  const at = post.army !== undefined ? state.armies.find((a) => a.id === post.army) : post.province !== undefined ? state.provinces[post.province] : undefined;
  if (at?.hero === post.hero) delete at.hero;
  // on its own it was the whole army
  if (post.army !== undefined && at && 'hp' in at && at.hp.hero > 0) state.armies.splice(state.armies.indexOf(at), 1);
}

/** a hero alone on the map: an army of one */
function standAlone(state: GameState, n: Nation, hero: HeroId, at: ProvinceId): ArmyId {
  const id = state.nextArmyId++;
  state.armies.push({ id, owner: n.id, hp: { ...noUnits(), hero: UNIT_HP.hero }, at, path: [], progressM: 0, inBattle: false, hero });
  return id;
}

/** where a hero that has arrived stands: with a resting army, on its own, or in a province; null when it is out on a road or not there yet */
export function heroAt(state: GameState, post: HeroPost): ProvinceId | null {
  if (isAway(post) || post.ready > state.tick) return null;
  if (post.army === undefined) return post.province!;
  const army = state.armies.find((a) => a.id === post.army);
  return army && !army.path.length && !army.inBattle ? army.at : null;
}

/** A hero sets out on its own: at once from where it stands, else it comes to a province of its country in a day. The order has been checked. */
export function heroAlone(state: GameState, n: Nation, hero: HeroId, province: ProvinceId | undefined): void {
  const before = n.heroes?.find((p) => p.hero === hero), here = before && heroAt(state, before);
  if (before) unmark(state, before);
  const rest = (n.heroes ?? []).filter((p) => p.hero !== hero);
  if (here !== null && here !== undefined && (province === undefined || province === here)) setPosts(n, [...rest, { hero, army: standAlone(state, n, hero, here), ready: state.tick }]);
  else setPosts(n, [...rest, { hero, province: province!, ready: state.tick + HERO_TRAVEL_STEPS, alone: true }]);
}

/** Sends a hero to an army or a province (it arrives in a day), or calls it home at once. The order has been checked. */
export function postHero(state: GameState, n: Nation, hero: HeroId, to: { army?: ArmyId; province?: ProvinceId }): void {
  const before = n.heroes?.find((p) => p.hero === hero);
  // it is there already, with other troops or on its own: no journey
  const goal = to.province ?? state.armies.find((a) => a.id === to.army && !a.path.length)?.at;
  const there = before !== undefined && goal !== undefined && heroAt(state, before) === goal;
  if (before) unmark(state, before);
  const rest = (n.heroes ?? []).filter((p) => p.hero !== hero);
  const goes = to.army !== undefined || to.province !== undefined;
  setPosts(n, goes ? [...rest, { hero, ...(to.army !== undefined ? { army: to.army } : { province: to.province }), ready: state.tick + (there ? 0 : HERO_TRAVEL_STEPS) }] : rest);
}

/** An army has gone into another: its hero comes along, or goes home when that one has a hero already. */
export function heroFollows(state: GameState, nation: NationId, from: ArmyId, into: ArmyId): void {
  const n = state.nations[nation], post = n.heroes?.find((p) => p.army === from);
  if (!post) return;
  if (n.heroes!.some((p) => p.army === into)) return postHero(state, n, post.hero, {});
  post.army = into;
  const army = state.armies.find((a) => a.id === into);
  if (army && post.ready <= state.tick) army.hero = post.hero;
}

/** Every step: heroes arrive, are lost with their army or province, and come back from that. */
export function tendHeroes(state: GameState): void {
  let armies: Map<ArmyId, GameState['armies'][number]> | null = null;
  for (const n of state.nations) {
    if (!n.heroes) continue;
    if (!n.alive) {
      delete n.heroes;
      continue;
    }
    const posts: HeroPost[] = [];
    let changed = false;
    for (const post of n.heroes) {
      if (isAway(post)) {
        if (post.ready > state.tick) posts.push(post);
        else changed = true;
        continue;
      }
      if (post.army !== undefined) armies ??= new Map(state.armies.map((a) => [a.id, a]));
      const at = post.army !== undefined ? armies!.get(post.army) : state.provinces[post.province!];
      if (!at || at.owner !== n.id) {
        changed = true;
        posts.push({ hero: post.hero, ready: state.tick + DAYS_HERO_AWAY * STEPS_PER_DAY });
        pushEvent(state, { tick: state.tick, type: 'hero', nation: n.id, hero: post.hero, what: 'lost' });
        continue;
      }
      if (post.alone) {
        if (post.ready > state.tick) posts.push(post);
        else {
          posts.push({ hero: post.hero, army: standAlone(state, n, post.hero, post.province!), ready: post.ready });
          changed = true;
          armies = null;
          pushEvent(state, { tick: state.tick, type: 'hero', nation: n.id, hero: post.hero, what: 'arrived' });
        }
        continue;
      }
      posts.push(post);
      if (post.ready <= state.tick && at.hero !== post.hero) {
        at.hero = post.hero;
        pushEvent(state, { tick: state.tick, type: 'hero', nation: n.id, hero: post.hero, what: 'arrived' });
      }
    }
    if (changed) setPosts(n, posts);
  }
}

/** Holding whole regions lets a country have more heroes out; what it has won it keeps. */
export function earnSlots(state: GameState): void {
  if (!hasHeroes(eraOf(state.map))) return;
  const held = new Map<NationId, number>();
  for (const r of regionStandings(state.provinces).values()) if (r.holder !== null) held.set(r.holder, (held.get(r.holder) ?? 0) + 1);
  for (const [id, regions] of held) {
    const n = state.nations[id], slots = Math.min(HEROES_MOST, 1 + regions);
    if (!n?.alive || slots <= heroSlots(n)) continue;
    n.heroSlots = slots;
    pushEvent(state, { tick: state.tick, type: 'hero', nation: id, what: 'slot' });
  }
}
