// What an eliminated player is offered: another nation while the join window is open, else to watch.
import { joinOpen } from '../match/joinWindow';
import type { MatchInfo } from '../match/protocol';
import type { NationId } from '../sim/types';

const CAN_CHOOSE = 'Ditt land är utslaget. Välj ett nytt land som styrs av datorn.';
const WATCH = 'Ditt land är utslaget. Du kan följa matchen till slutet.';

/** the banner text, and whether a new nation may be chosen (the server's join rule) */
export function eliminatedText(status: MatchInfo['status'], tick: number): { text: string; canChoose: boolean } {
  const canChoose = joinOpen(status, tick);
  return { text: canChoose ? CAN_CHOOSE : WATCH, canChoose };
}

/** alive nations the computer runs and no player has, by name */
export function rejoinChoices(
  nations: { id: NationId; name: string; alive: boolean; isHuman: boolean }[],
  taken: NationId[],
): { id: NationId; name: string }[] {
  const has = new Set(taken);
  return nations
    .filter((n) => n.alive && !n.isHuman && !has.has(n.id))
    .map((n) => ({ id: n.id, name: n.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}
