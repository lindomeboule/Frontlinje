import type { Finale } from '../match/finale';
import type { GameState, NationId } from './types';

/** What is told of a game that is over; null while it goes on. Nothing of it is known to anyone before that. */
export function finaleOf(state: GameState): Finale | null {
  if (state.winner === null) return null;
  const won = [...state.events].reverse().find((e) => e.type === 'victory');
  const changes = state.changes ?? [], taken = new Map<NationId, number>();
  for (let i = 0; i + 2 < changes.length; i += 3) taken.set(changes[i + 2], (taken.get(changes[i + 2]) ?? 0) + 1);
  const most = [...taken].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  const fell = Object.entries(state.fallen ?? {}).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0];
  return {
    winner: state.winner,
    allies: won?.type === 'victory' ? [...won.allies] : [],
    missions: state.nations.flatMap((n) => (n.mission && n.isHuman ? [{ nation: n.id, mission: { ...n.mission }, done: n.missionDone !== undefined }] : [])),
    fiercest: fell ? { province: Number(fell[0]), armies: fell[1] } : null,
    conqueror: most ? { nation: most[0], provinces: most[1] } : null,
    changes: [...changes],
  };
}
