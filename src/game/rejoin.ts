// What an eliminated player is offered: another nation while the join window is open, else to watch.
import { joinOpen } from '../match/joinWindow';
import type { MatchInfo } from '../match/protocol';
import type { NationId } from '../sim/types';
import type { MapId } from '../world/scenarios';
import { seatOf } from '../world/seats';

const CAN_CHOOSE = 'Your nation has been eliminated. Pick a new nation, run by the computer.';
const WATCH = 'Your nation has been eliminated. You can follow the match to the end.';

/** the banner text, and whether a new nation may be chosen (the server's join rule) */
export function eliminatedText(status: MatchInfo['status'], tick: number): { text: string; canChoose: boolean } {
  const canChoose = joinOpen(status, tick);
  return { text: canChoose ? CAN_CHOOSE : WATCH, canChoose };
}

/** alive nations the computer runs and no player has, by name */
export function rejoinChoices(
  nations: { id: NationId; name: string; alive: boolean; isHuman: boolean }[],
  taken: NationId[],
  map?: MapId,
): { id: NationId; name: string }[] {
  const has = new Set(taken);
  return nations
    .filter((n) => n.alive && !n.isHuman && seatOf(n.id, has, map) === 'free')
    .map((n) => ({ id: n.id, name: n.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}
