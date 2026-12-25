import { levelOf } from './buildings';
import { ALLIANCE_WIN, COMPUTER_WINS_FROM_DAY, FULL_LAND_PERCENT, SCORE_ARMY_UNITS, SCORE_BUILDINGS_PER_PROVINCE, SCORE_INCOME, SCORE_PART_MAX, SOLO_WIN, STEPS_PER_DAY } from './balance';
import { countryMood, dailyYield } from './economy';
import { dayPercent } from './today';
import { missionPoints } from './missions';
import { countSeats } from './places';
import { pushEvent } from './movement';
import { regionBonuses } from './regions';
import { areAtWar, relationOf, sameTeam } from './relations';
import { teamLine, TEAMS } from './teams';
import { project, type Projection } from './statecraft';
import { planesIn } from './planes';
import { countedUnits } from './levy';
import { type GameState, type NationId, type Province, type ScoreCard } from './types';

/** provinces that give a full land score: 10 % of all, rounded up */
export function fullLand(provinceCount: number): number {
  return Math.ceil((provinceCount * FULL_LAND_PERCENT) / 100);
}

/**
 * What the parts of a score are measured against. On the whole world: 10 % of its provinces. On a smaller map a province
 * counts by its richness, since a large country there has many poor ones, and a full score takes nearly half of the land.
 */
function measure(state: GameState): { full: number; worth(p: Province): number; share: number } {
  // a map of its own land, like the fifty states, is measured by the same yardstick as the parts of the world
  const world = state.map ? WORLD_FULL_LAND : fullLand(state.provinces.length);
  if (!state.map) return { full: world, worth: () => 1, share: 1 };
  const worth = (p: Province) => (p.out ? 0 : (p.rich ?? 100) / 100);
  const full = Math.max(1, Math.min(world, Math.ceil(state.provinces.reduce((n, p) => n + worth(p), 0) * MAP_LAND_SHARE)));
  return { full, worth, share: full / world };
}

/** provinces that give a full land score on the whole world */
export const WORLD_FULL_LAND = 158;
/** the share of a smaller map's land that gives a full score for land */
const MAP_LAND_SHARE = 0.45;

const part = (value: number, goal: number): number => Math.min(SCORE_PART_MAX, Math.floor((SCORE_PART_MAX * Math.max(0, value)) / goal));

/** the nation's projected daily money from its provinces, and its wars (as in viewFor) */
export function dailyProjection(state: GameState, nation: NationId, today = state.today): Projection | null {
  const self = state.nations[nation];
  if (!self) return null;
  let baseMoney = 0;
  const regions = regionBonuses(state.provinces), mood = countryMood(state.provinces, nation);
  for (const p of state.provinces) if (p.owner === nation) baseMoney += dailyYield(p, regions[p.id], 0, dayPercent(today, p), mood)[1];
  let wars = 0;
  for (const n of state.nations) if (n.alive && n.id !== nation && areAtWar(state, nation, n.id)) wars++;
  return project({ baseMoney, wars });
}

/** the nation's net money a day, whatever happens today */
export function dailyNet(state: GameState, nation: NationId): number {
  return dailyProjection({ ...state, today: undefined }, nation)?.net ?? 0;
}

export function scoreNation(state: GameState, nation: NationId, by = measure(state)): ScoreCard {
  const self = state.nations[nation];
  if (!self || !self.alive) return { land: 0, building: 0, army: 0, morale: 0, economy: 0, total: 0 };
  const m = by.full;
  let owned = 0;
  let buildings = 0;
  let morale = 0;
  for (const p of state.provinces)
    if (p.owner === nation) {
      owned += by.worth(p);
      for (const b of p.buildings) buildings += levelOf(p, b);
      morale += p.morale * by.worth(p);
    }
  let units = 0;
  for (const a of state.armies) if (a.owner === nation) units += countedUnits(state, a);
  for (const p of state.provinces) if (p.owner === nation) units += planesIn(p.planes);
  for (const f of state.flights ?? []) if (f.owner === nation) units += planesIn(f.planes);
  const land = part(owned, m);
  const building = part(buildings, SCORE_BUILDINGS_PER_PROVINCE * m);
  const army = part(units, SCORE_ARMY_UNITS * by.share);
  const moraleScore = part(morale, m * 80);
  const economy = part(dailyNet(state, nation), SCORE_INCOME * by.share);
  const mission = missionPoints(self), bounty = self.bounty ?? 0, seats = self.seats ?? 0;
  return { land, building, army, morale: moraleScore, economy, ...(mission ? { mission } : {}), ...(bounty ? { bounty } : {}), ...(seats ? { seats } : {}), total: land + building + army + moraleScore + economy + mission + bounty + seats };
}

export function scoreAll(state: GameState): ScoreCard[] {
  const by = measure(state);
  return state.nations.map((n) => scoreNation(state, n.id, by));
}

export interface ScoreGroup {
  members: NationId[];
  total: number;
  threshold: number;
  /** total * 1000 / threshold, floored */
  share: number;
}

function makeGroup(scores: ScoreCard[], members: NationId[], threshold = members.length === 1 ? SOLO_WIN : ALLIANCE_WIN): ScoreGroup {
  let total = 0;
  for (const m of members) total += scores[m]?.total ?? 0;
  return { members, total, threshold, share: Math.floor((total * 1000) / threshold) };
}

/**
 * Every nation alone (threshold SOLO_WIN) and every set of 2-4 alive, pairwise allied nations (threshold ALLIANCE_WIN).
 * In a game between teams there is nothing but the teams, those of their countries that are left.
 * With `requirePlayer` (default) only nations/groups with at least one player count.
 */
export function candidateGroups(state: GameState, scores: ScoreCard[], opts?: { requirePlayer?: boolean }): ScoreGroup[] {
  const size = state.rules.teams;
  if (size)
    return TEAMS.flatMap((team) => {
      const members = state.nations.filter((n) => n.alive && n.team === team).map((n) => n.id);
      return members.length ? [makeGroup(scores, members, teamLine(size))] : [];
    });
  const requirePlayer = opts?.requirePlayer ?? true;
  const groups: ScoreGroup[] = [];
  const allied = (a: NationId, b: NationId): boolean => relationOf(state, a, b) === 'alliance';
  for (const n of state.nations) {
    if (!n.alive) continue;
    if (!requirePlayer || n.isHuman) groups.push(makeGroup(scores, [n.id]));
    // larger groups are built from the allies with higher ids, so each set appears once
    const allies = state.nations.filter((o) => o.alive && o.id > n.id && allied(n.id, o.id)).map((o) => o.id);
    const grow = (members: NationId[], from: number): void => {
      for (let i = from; i < allies.length; i++) {
        const next = allies[i];
        if (!members.slice(1).every((m) => allied(m, next))) continue;
        const set = [...members, next];
        if (!requirePlayer || set.some((m) => state.nations[m].isHuman)) groups.push(makeGroup(scores, set));
        if (set.length < 4) grow(set, i + 1);
      }
    };
    grow([n.id], 0);
  }
  return groups;
}

/**
 * The winning group: among groups at their line (or, on the last day, all groups) the highest share,
 * then most provinces held together, then the lowest smallest member id.
 */
export function pickWinner(groups: ScoreGroup[], provincesOf: (members: NationId[]) => number, lastDay = false): ScoreGroup | null {
  const reached = groups.filter((g) => g.total >= g.threshold);
  const pool = reached.length ? reached : lastDay ? groups : [];
  let best: ScoreGroup | null = null;
  let bestProvinces = 0;
  for (const g of pool) {
    const provinces = provincesOf(g.members);
    if (
      !best ||
      g.share > best.share ||
      (g.share === best.share && (provinces > bestProvinces || (provinces === bestProvinces && g.members[0] < best.members[0])))
    ) {
      best = g;
      bestProvinces = provinces;
    }
  }
  return best;
}

/** A computer nation can win only where the rules say so, and in a challenge not before the player has had time to try. */
const computerCanWin = (state: GameState): boolean => state.rules.aiCanWin === true && (!state.rules.challenge || state.tick >= (COMPUTER_WINS_FROM_DAY - 1) * STEPS_PER_DAY);

/** Daily: refresh the scores, then decide whether a group has won. */
export function scoreDay(state: GameState): void {
  countSeats(state);
  state.scores = scoreAll(state);
  const held = new Map<NationId, number>();
  for (const p of state.provinces) held.set(p.owner, (held.get(p.owner) ?? 0) + 1);
  const lastDay = state.rules.lastDay !== null && Math.floor(state.tick / STEPS_PER_DAY) >= state.rules.lastDay;
  const group = pickWinner(
    candidateGroups(state, state.scores, { requirePlayer: !computerCanWin(state) }),
    (members) => members.reduce((sum, m) => sum + (held.get(m) ?? 0), 0),
    lastDay,
  );
  if (!group) return;
  let winner = -1;
  for (const m of group.members) {
    if (!state.nations[m].isHuman && !computerCanWin(state)) continue;
    if (winner === -1 || state.scores[m].total > state.scores[winner].total) winner = m;
  }
  if (winner === -1) return;
  // whoever fell for the team has won with it
  const fallen = state.nations.filter((n) => !n.alive && sameTeam(state, n.id, winner)).map((n) => n.id);
  state.winner = winner;
  pushEvent(state, { tick: state.tick, type: 'victory', nation: winner, allies: [...group.members.filter((m) => m !== winner), ...fallen] });
}
