// What a battle cost and what decided it: followed while it is fought, and told to those who fought it when it is over.
// Only battles with a player in them are followed: nobody reads the others.
import { ENTRENCH_PERCENT, FIELDWORKS_DEFENSE, RIVER_ATTACK_PERCENT, TERRAIN_DEFENSE, UNIT_HP, STEPS_PER_HOUR } from './balance';
import { defensePercent } from './buildings';
import { STRONGHOLD_PERCENT } from './places';
import { pushEvent } from './movement';
import { areAtWar } from './relations';
import { UNIT_TYPES, type Army, type ArmyId, type GameState, type HeroId, type NationId, type ProvinceId, type UnitType } from './types';
import { rankPercent } from './veterans';

export type UnitCounts = Partial<Record<UnitType, number>>;
export interface BattleSide {
  nation: NationId;
  brought: UnitCounts;
  lost: UnitCounts;
  /** units that got away before it was over */
  away?: number;
}
/** what helped `nation` (or held it back: a river, low morale); `value` in percent */
export interface BattleCause { what: 'terrain' | 'fortress' | 'stronghold' | 'works' | 'dugIn' | 'river' | 'surprise' | 'morale' | 'stars' | 'hero'; nation: NationId; value?: number; hero?: HeroId }
export type BattlePlace = 'province' | 'road' | 'sea';
export interface BattleLog {
  province: ProvinceId;
  place: BattlePlace;
  from: number;
  /** everyone who has been in it */
  armies: ArmyId[];
  sides: BattleSide[];
  causes: BattleCause[];
}
/** a battle as findBattles gives it */
interface Fought { province: ProvinceId; inProvince: boolean; atSea?: true; armies: Army[] }

/** heroes who make troops fight better; the others are of no use in a battle */
const FIGHTERS: readonly HeroId[] = ['orlov', 'brandt', 'moreau', 'hale', 'stahl'];
/** morale costs the defender strength; below this it is worth telling */
const LOW_MORALE = 60;

export const countUnits = (a: Pick<Army, 'hp'>): UnitCounts => {
  const out: UnitCounts = {};
  for (const t of UNIT_TYPES) if (a.hp[t] > 0) out[t] = Math.ceil(a.hp[t] / UNIT_HP[t]);
  return out;
};
const add = (to: UnitCounts, more: UnitCounts): void => {
  for (const t of UNIT_TYPES) if (more[t]) to[t] = (to[t] ?? 0) + more[t]!;
};
export const totalOf = (c: UnitCounts): number => UNIT_TYPES.reduce((n, t) => n + (c[t] ?? 0), 0);

const sideOf = (log: BattleLog, nation: NationId): BattleSide => {
  let side = log.sides.find((s) => s.nation === nation);
  if (!side) log.sides.push((side = { nation, brought: {}, lost: {} }));
  return side;
};
const logOf = (state: GameState, b: Fought): BattleLog | undefined => state.battles?.find((l) => b.armies.some((a) => l.armies.includes(a.id)));

/** Keeps the books in step with the battles going on: new ones are opened, newcomers written in, and those that are over told about. */
export function followBattles(state: GameState, battles: readonly Fought[]): void {
  const going = new Set<BattleLog>();
  for (const b of battles) {
    if (!b.armies.some((a) => state.nations[a.owner].isHuman)) continue;
    let log = logOf(state, b);
    if (!log) {
      const at = b.inProvince ? b.province : b.armies.reduce((m, a) => (a.id < m.id ? a : m)).at;
      log = { province: at, place: b.atSea ? 'sea' : b.inProvince ? 'province' : 'road', from: state.tick, armies: [], sides: [], causes: [] };
      (state.battles ??= []).push(log);
    }
    going.add(log);
    for (const a of b.armies) {
      if (log.armies.includes(a.id)) continue;
      log.armies.push(a.id);
      add(sideOf(log, a.owner).brought, countUnits(a));
    }
  }
  for (const log of state.battles ?? []) if (!going.has(log)) tell(state, log);
}

/** what counts in the round about to be fought */
export function noteCauses(state: GameState, b: Fought): void {
  const log = logOf(state, b);
  if (!log) return;
  const note = (c: BattleCause) => {
    const old = log.causes.find((x) => x.what === c.what && x.nation === c.nation && x.hero === c.hero);
    if (!old) log.causes.push(c);
    else if ((c.value ?? 0) > (old.value ?? 0)) old.value = c.value;
  };
  const p = state.provinces[b.province];
  if (b.inProvince && b.armies.some((a) => a.owner === p.owner)) {
    if (TERRAIN_DEFENSE[p.terrain]) note({ what: 'terrain', nation: p.owner, value: TERRAIN_DEFENSE[p.terrain] });
    const cover = defensePercent(p);
    if (cover) note({ what: cover === FIELDWORKS_DEFENSE && p.fieldworks && !p.buildings.includes('fortress') ? 'works' : 'fortress', nation: p.owner, value: cover });
    if (p.place === 'stronghold') note({ what: 'stronghold', nation: p.owner, value: STRONGHOLD_PERCENT });
    if (p.morale < LOW_MORALE) note({ what: 'morale', nation: p.owner, value: Math.floor((100 - p.morale) / 2) });
    if (p.hero === 'varga') note({ what: 'hero', nation: p.owner, hero: 'varga' });
  }
  for (const a of b.armies) {
    if (b.inProvince && a.dugIn && !(p.owner === a.owner && p.fieldworks)) note({ what: 'dugIn', nation: a.owner, value: ENTRENCH_PERCENT });
    if (a.riverRounds && !b.atSea) note({ what: 'river', nation: a.owner, value: 100 - RIVER_ATTACK_PERCENT });
    if (a.surprise && !b.atSea) note({ what: 'surprise', nation: a.owner, value: 25 });
    if (a.hero && FIGHTERS.includes(a.hero) && (a.hero === 'hale') === (b.atSea === true)) note({ what: 'hero', nation: a.owner, hero: a.hero });
    const stars = Math.max(0, ...UNIT_TYPES.filter((t) => a.hp[t] > 0).map((t) => rankPercent(a.xp?.[t])));
    if (stars) note({ what: 'stars', nation: a.owner, value: stars });
  }
}

/** units lost by an army that is in a battle: `before` as countUnits gave it */
export function noteLoss(state: GameState, army: Army, before: UnitCounts): void {
  const log = state.battles?.find((l) => l.armies.includes(army.id));
  if (!log) return;
  const now = countUnits(army), lost: UnitCounts = {};
  for (const t of UNIT_TYPES) if ((before[t] ?? 0) > (now[t] ?? 0)) lost[t] = before[t]! - (now[t] ?? 0);
  add(sideOf(log, army.owner).lost, lost);
}

/** an army leaves the battle alive */
export function noteAway(state: GameState, army: Army): void {
  const log = state.battles?.find((l) => l.armies.includes(army.id));
  if (!log) return;
  const side = sideOf(log, army.owner);
  side.away = (side.away ?? 0) + totalOf(countUnits(army));
}

/** After a round: a battle where nobody has an enemy left is told about at once. */
export function closeBattles(state: GameState, battles: readonly Fought[]): void {
  for (const b of battles) {
    const left = b.armies.filter((a) => state.armies.includes(a));
    if (left.some((a) => left.some((o) => areAtWar(state, a.owner, o.owner)))) continue;
    const log = logOf(state, b);
    if (log) tell(state, log);
  }
}

function tell(state: GameState, log: BattleLog): void {
  state.battles = state.battles!.filter((l) => l !== log);
  if (!state.battles.length) delete state.battles;
  const standing = (s: BattleSide) => totalOf(s.brought) - totalOf(s.lost) - (s.away ?? 0) > 0;
  // whoever stands there while an enemy does not has won it; peace in the middle of it leaves no winner
  const won = log.sides.filter((s) => standing(s) && log.sides.some((o) => o !== s && !standing(o))).map((s) => s.nation);
  pushEvent(state, { tick: state.tick, type: 'report', province: log.province, place: log.place, hours: Math.max(1, Math.ceil((state.tick - log.from) / STEPS_PER_HOUR)), sides: log.sides, causes: log.causes, won });
}
