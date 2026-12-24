// Words and rankings for the scoreboard. Only public match data: every nation's total score and
// who is allied to whom.
import type { NationId, ScoreCard, Team } from '../sim/types';

/** all the ranking needs of a nation's score: its total */
type Total = { total: number };

export type ScorePart = Exclude<keyof ScoreCard, 'total' | 'mission' | 'bounty' | 'seats'>;

export const PART_NAMES: Record<ScorePart, string> = { land: 'Land', building: 'Buildings', army: 'Army', morale: 'Morale', economy: 'Economy' };
/** the order the parts are shown in */
export const PARTS: ScorePart[] = ['land', 'building', 'army', 'morale', 'economy'];

/** '612 of 800 – 188 to go', or '900 of 800 – done' once the line is reached */
export function toGoal(total: number, line: number): string {
  return `${total} of ${line} – ${total >= line ? 'done' : `${line - total} to go`}`;
}

interface NationLike {
  id: NationId;
  alive: boolean;
}

interface AllyLike extends NationLike {
  isHuman: boolean;
  /** public: whom this nation is allied to */
  alliedWith: NationId[];
}

const totalOf = (scores: Total[], id: NationId): number => scores[id]?.total ?? 0;

/** Living nations, highest total first, ties by lowest id. */
export function rankNations(nations: NationLike[], scores: Total[]): { nation: NationId; total: number }[] {
  return nations
    .filter((n) => n.alive)
    .map((n) => ({ nation: n.id, total: totalOf(scores, n.id) }))
    .sort((a, b) => b.total - a.total || a.nation - b.nation);
}

/** The two teams of a game between teams, the leading one first; those out of the game count nothing. */
export function rankTeams(nations: (NationLike & { team?: Team })[], scores: Total[]): { team: Team; members: NationId[]; total: number }[] {
  return ([1, 2] as const)
    .map((team) => {
      const members = nations.filter((n) => n.team === team).map((n) => n.id);
      return { team, members, total: members.reduce((sum, m) => sum + (nations[m].alive ? totalOf(scores, m) : 0), 0) };
    })
    .sort((a, b) => b.total - a.total || a.team - b.team);
}

export interface RankedGroup {
  members: NationId[];
  total: number;
  /** only a group with a player can win */
  hasPlayer: boolean;
}

/**
 * Groups of 2-4 living, pairwise allied nations - the same sets as the server's candidateGroups - each
 * listed once at its largest, highest total first.
 */
export function rankGroups(nations: AllyLike[], scores: Total[]): RankedGroup[] {
  const byId = new Map(nations.map((n) => [n.id, n]));
  const allied = (a: NationId, b: NationId): boolean => !!byId.get(a)?.alliedWith.includes(b);
  const sets: NationId[][] = [];
  for (const n of nations) {
    if (!n.alive) continue;
    // larger groups grow from allies with higher ids, so each set appears once
    const allies = nations.filter((o) => o.alive && o.id > n.id && allied(n.id, o.id)).map((o) => o.id);
    const grow = (members: NationId[], from: number): void => {
      for (let i = from; i < allies.length; i++) {
        const next = allies[i];
        if (!members.slice(1).every((m) => allied(m, next))) continue;
        const set = [...members, next];
        sets.push(set);
        if (set.length < 4) grow(set, i + 1);
      }
    };
    grow([n.id], 0);
  }
  return sets
    .filter((s) => !sets.some((o) => o.length > s.length && s.every((m) => o.includes(m))))
    .map((members) => ({
      members,
      total: members.reduce((sum, m) => sum + totalOf(scores, m), 0),
      hasPlayer: members.some((m) => byId.get(m)?.isHuman),
    }))
    .sort((a, b) => b.total - a.total || a.members[0] - b.members[0] || a.members.length - b.members.length);
}
