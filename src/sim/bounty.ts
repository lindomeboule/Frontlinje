// Land taken from whoever leads the game gives points of its own, so that nobody runs away with it.
import { BOUNTY_FROM_DAY, BOUNTY_MOST, BOUNTY_POINTS, STEPS_PER_DAY } from './balance';
import type { GameState, MatchRules, NationId, ProvinceId, Team } from './types';

interface Standings {
  tick: number;
  rules: MatchRules;
  scores: readonly { total: number }[];
  nations: readonly { id: NationId; alive: boolean; isHuman: boolean; team?: Team }[];
}

/**
 * Who leads: the player with the most points when the day began, or everyone in the team that has the most together.
 * Nobody at the start, when it is even, or when there is nobody else to lead over. In a challenge the computer's countries count too.
 */
export function leadersOf(g: Standings): NationId[] {
  if (!g.rules.bounty || !g.scores.length || g.tick < (BOUNTY_FROM_DAY - 1) * STEPS_PER_DAY) return [];
  const sides = new Map<string, { members: NationId[]; total: number }>();
  for (const n of g.nations) {
    if (!n.alive || !(n.isHuman || g.rules.challenge) || (g.rules.teams && !n.team)) continue;
    const key = n.team ? `t${n.team}` : `n${n.id}`, side = sides.get(key) ?? { members: [], total: 0 };
    side.members.push(n.id);
    side.total += g.scores[n.id]?.total ?? 0;
    sides.set(key, side);
  }
  const [first, second] = [...sides.values()].sort((a, b) => b.total - a.total);
  return second && first.total > second.total ? first.members : [];
}

/** A player has taken a province: the points it gives, 0 when it was not the leader's. A province gives them only once in a game. */
export function giveBounty(state: GameState, nation: NationId, from: NationId, province: ProvinceId): number {
  const taker = state.nations[nation], had = taker.bounty ?? 0;
  if (!taker.isHuman || had >= BOUNTY_MOST || state.bounties?.includes(province) || !leadersOf(state).includes(from)) return 0;
  taker.bounty = had + BOUNTY_POINTS;
  (state.bounties ??= []).push(province);
  return BOUNTY_POINTS;
}
