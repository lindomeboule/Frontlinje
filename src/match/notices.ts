import { joinNames, theNation } from '../sim/names';
import { relationOf } from '../sim/relations';
import { candidateGroups } from '../sim/score';
import type { GameEvent, GameState, NationId } from '../sim/types';

export type NoticeKind = 'war' | 'attacked' | 'lost' | 'proposal' | 'broken' | 'allyAttacked' | 'nearWin' | 'over' | 'takenOver' | 'letter';
export interface Notice {
  kind: NoticeKind;
  text: string;
}

/** a group at this share (per mille of its line) or more counts as nearly winning */
const NEAR_WIN_SHARE = 900;
const THROTTLE_MS = 30 * 60 * 1000;

/** the order notices come out in */
const KIND_ORDER: NoticeKind[] = ['war', 'attacked', 'lost', 'proposal', 'broken', 'allyAttacked', 'nearWin', 'over', 'takenOver', 'letter'];

/** the key a caller remembers to send each "near victory" notice once per group */
export function nearWinKey(members: NationId[]): string {
  return members.join('-');
}

/** the nearWin keys of every player group close to its line right now */
export function nearWinKeys(state: GameState): string[] {
  return candidateGroups(state, state.scores).filter((g) => g.share >= NEAR_WIN_SHARE).map((g) => nearWinKey(g.members));
}

/** "the Kingdom of X and Poland"; `capital` when it opens a sentence */
function names(state: GameState, ids: NationId[], capital = false): string {
  return joinNames(ids.map((id, i) => theNation(state.nations[id]?.name ?? '?', capital && i === 0)));
}

/** "wins" for one, "win" for several */
const winVerb = (count: number): string => (count > 1 ? 'win' : 'wins');

/**
 * The 'over' notice for a match that ended in this batch without a victory event of its own
 * (e.g. the last day ran out): 'The match is over.' plus the winners if there are any. Null when the
 * batch has a victory event, which noticesFor already turns into a notice.
 */
export function endedNotice(state: GameState, events: GameEvent[]): Notice | null {
  if (events.some((e) => e.type === 'victory')) return null;
  if (state.winner === null) return { kind: 'over', text: 'The match is over.' };
  let allies: NationId[] = [];
  for (let i = state.events.length - 1; i >= 0; i--) {
    const e = state.events[i];
    if (e.type === 'victory' && e.nation === state.winner) {
      allies = e.allies;
      break;
    }
  }
  const winners = [state.winner, ...allies];
  return { kind: 'over', text: `The match is over. ${names(state, winners, true)} ${winVerb(winners.length)}.` };
}

/**
 * What a player should be told about a batch of events. At most one notice per kind, in a fixed order;
 * several of one kind merge. `alreadyNear` holds the nearWin keys the caller has already sent.
 * `takenOver` is never produced here (the server raises it).
 */
export function noticesFor(state: GameState, events: GameEvent[], nation: NationId, alreadyNear: ReadonlySet<string> = new Set()): Notice[] {
  const name = (id: NationId): string => theNation(state.nations[id]?.name ?? '?');
  const Name = (id: NationId): string => theNation(state.nations[id]?.name ?? '?', true);
  const province = (id: number): string => state.provinces[id]?.name ?? '?';
  const owner = (id: number): NationId | undefined => state.provinces[id]?.owner;

  const warBy: NationId[] = [];
  let bySurprise = false;
  const attacked = new Map<number, NationId | null>(); // province -> attacker
  const lost = new Map<number, NationId>();
  const proposalFrom: NationId[] = [];
  const brokenBy: NationId[] = [];
  const allyHit = new Map<number, NationId>(); // province -> ally owner
  let over: Notice | null = null;

  for (const e of events) {
    switch (e.type) {
      case 'warDeclared':
        if (e.target === nation && !warBy.includes(e.nation)) warBy.push(e.nation), (bySurprise = e.surprise === true);
        break;
      case 'battle': {
        const o = owner(e.province);
        if (o === undefined) break;
        if (o === nation) {
          if (!attacked.has(e.province)) attacked.set(e.province, e.nations.find((n) => n !== nation && relationOf(state, nation, n) === 'war') ?? null);
        } else if (!e.nations.includes(nation) && relationOf(state, nation, o) === 'alliance') {
          allyHit.set(e.province, o);
        }
        break;
      }
      case 'arrived':
        if (owner(e.province) === nation && e.nation !== nation && relationOf(state, nation, e.nation) === 'war' && !attacked.has(e.province)) {
          attacked.set(e.province, e.nation);
        }
        break;
      case 'conquered':
        if (e.from === nation) lost.set(e.province, e.nation);
        break;
      case 'proposed':
        if (e.target === nation) proposalFrom.push(e.nation);
        break;
      case 'treatyBroken':
        if (e.target === nation && !brokenBy.includes(e.nation)) brokenBy.push(e.nation);
        break;
      case 'victory':
        over = { kind: 'over', text: `The match is over – ${names(state, [e.nation, ...e.allies])} ${winVerb(1 + e.allies.length)}` };
        break;
      default:
        break;
    }
  }

  const out: Notice[] = [];
  if (warBy.length === 1) out.push({ kind: 'war', text: bySurprise ? `${Name(warBy[0])} has attacked you without warning!` : `War! ${Name(warBy[0])} declares war on you` });
  else if (warBy.length > 1) out.push({ kind: 'war', text: `${warBy.length} countries have declared war on you` });

  if (attacked.size === 1) {
    const [[prov, by]] = [...attacked];
    out.push({ kind: 'attacked', text: by === null ? `Fighting in ${province(prov)}` : `${Name(by)} attacks ${province(prov)}` });
  } else if (attacked.size > 1) out.push({ kind: 'attacked', text: `${attacked.size} provinces under attack` });

  if (lost.size === 1) {
    const [[prov, by]] = [...lost];
    out.push({ kind: 'lost', text: `You lost ${province(prov)} to ${name(by)}` });
  } else if (lost.size > 1) out.push({ kind: 'lost', text: `${lost.size} provinces lost` });

  if (proposalFrom.length === 1) out.push({ kind: 'proposal', text: `New proposal from ${name(proposalFrom[0])}` });
  else if (proposalFrom.length > 1) out.push({ kind: 'proposal', text: `${proposalFrom.length} new proposals` });

  if (brokenBy.length === 1) out.push({ kind: 'broken', text: `${Name(brokenBy[0])} broke its treaty with you` });
  else if (brokenBy.length > 1) out.push({ kind: 'broken', text: `${brokenBy.length} countries broke their treaty with you` });

  if (allyHit.size === 1) {
    const [[prov, ally]] = [...allyHit];
    out.push({ kind: 'allyAttacked', text: `Your ally ${name(ally)} is attacked in ${province(prov)}` });
  } else if (allyHit.size > 1) out.push({ kind: 'allyAttacked', text: `${allyHit.size} allied provinces under attack` });

  // near win: every player group close to its line, once per group
  const texts: string[] = [];
  for (const g of candidateGroups(state, state.scores)) {
    if (g.share < NEAR_WIN_SHARE || alreadyNear.has(nearWinKey(g.members))) continue;
    texts.push(g.members.includes(nation) ? 'You are close to victory!' : `${names(state, g.members, true)} ${g.members.length > 1 ? 'are' : 'is'} close to victory`);
  }
  if (texts.length > 0) out.push({ kind: 'nearWin', text: texts.reduce((acc, t) => acc + (/[.!]$/.test(acc) ? ' ' : '. ') + t) });

  if (over) out.push(over);
  return out.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

/** At most one notice of a kind per player every 30 minutes. */
export class Throttle {
  private last = new Map<string, number>();

  allow(playerId: number, kind: NoticeKind, now: number): boolean {
    const key = `${playerId}:${kind}`;
    const prev = this.last.get(key);
    if (prev !== undefined && now - prev < THROTTLE_MS) return false;
    this.last.set(key, now);
    return true;
  }
}
