// Games between two teams: whoever is in the same team is allied from the first day to the last.
import { TEAM_WIN_EACH } from './balance';
import { dropTreatyProposals, endWar } from './diplomacy';
import { alliesOf, relationOf, sameTeam, sendHome, setPact, setRelation } from './relations';
import type { GameState, NationId, Team } from './types';

export const TEAMS: readonly Team[] = [1, 2];

/** the points a team of so many needs together */
export const teamLine = (size: number): number => size * TEAM_WIN_EACH;

/** the places left in a team; one whose player has lost its country is kept for that player */
export const teamRoom = (state: Pick<GameState, 'nations' | 'rules'>, team: Team): number =>
  (state.rules.teams ?? 0) - state.nations.reduce((n, o) => n + (o.team === team ? 1 : 0), 0);

/** Takes a country into a team: at peace with all it was at war with there, allied to them, and to nobody else. */
export function joinTeam(state: GameState, nation: NationId, team: Team): void {
  state.nations[nation].team = team;
  for (const other of alliesOf(state, nation)) if (!sameTeam(state, nation, other)) part(state, nation, other);
  for (const n of state.nations) {
    if (n.id === nation || !n.alive || !sameTeam(state, nation, n.id)) continue;
    const war = relationOf(state, nation, n.id) === 'war';
    setRelation(state, nation, n.id, 'alliance');
    setPact(state, nation, n.id, null);
    dropTreatyProposals(state, nation, n.id);
    if (war) endWar(state, nation, n.id);
  }
}

/** The country goes on without its player and without the team. */
export function leaveTeam(state: GameState, nation: NationId): void {
  const mates = state.nations.filter((n) => sameTeam(state, nation, n.id));
  delete state.nations[nation].team;
  for (const n of mates) if (relationOf(state, nation, n.id) === 'alliance') part(state, nation, n.id);
}

function part(state: GameState, a: NationId, b: NationId): void {
  setRelation(state, a, b, 'peace');
  dropTreatyProposals(state, a, b);
  sendHome(state, a, b);
}
