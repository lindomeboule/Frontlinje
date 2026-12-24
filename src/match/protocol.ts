import type { GameEvent, NationId, Order, OrderResult, Team } from '../sim/types';
import type { CompactView } from './compact';
import type { MapId } from '../world/scenarios';
import { cleanLetter, type Letter } from './letters';
import type { Newspaper } from './newspaper';
import { isSignKind, type SignKind, type TalkLetter } from './talk';

export type ClientMessage =
  | { t: 'hello'; key: string }
  | { t: 'order'; id: number; order: Order }
  | { t: 'paper'; day: number }
  /** a letter to other players' countries: the same to each */
  | { t: 'letter'; to: NationId[]; text: string }
  /** the letters from this country have been opened */
  | { t: 'opened'; from: NationId }
  | { t: 'block'; nation: NationId; on: boolean }
  | { t: 'report'; letter: number }
  /** to allies, all together: words, a sign on the map, or both; refused unless they are all each other's allies */
  | { t: 'talk'; to: NationId[]; text: string; sign?: { province: number; kind: SignKind } }
  | { t: 'talkOpened'; ids: number[] }
  | { t: 'talkReport'; id: number }
  /** takes down a sign of one's own */
  | { t: 'takeDown'; id: number }
  | { t: 'ping' };

export interface MatchInfo {
  code: string;
  name: string;
  status: 'waiting' | 'running' | 'over';
  creator: boolean;
  players: { name: string; nation: NationId; team?: Team }[];
  joinUntilDay: number;
  map: MapId;
  /** the most players it takes */
  maxPlayers: number;
  /** listed for anyone to join */
  open: boolean;
  /** memberships give no advantage in it */
  fair?: true;
  /** a waiting match nobody made starts by itself: with so many players, or at the latest then (epoch ms; null before anyone has joined) */
  startsBy?: { players: number; at: number | null };
  /** game days of peace for the players from the start; absent: none */
  peace?: number;
  /** two teams of so many players */
  teams?: 2 | 3;
  /** land taken from the leader gives points */
  bounty?: true;
  /** played with secret missions and an event every day */
  cards?: true;
  /** the game days from which levels 2, 3 and 4 of buildings can be built; absent: from the start */
  levelDays?: [number, number, number];
  /** why the match is closed, when it is (a match from an older map) */
  note?: string;
}

export interface Clock {
  tick: number;
  /** epoch ms */
  nextStepAt: number;
  stepMs: number;
  lastDay: number;
}

export interface AwaySummary {
  /** tick */
  since: number;
  events: GameEvent[];
}

export type ServerMessage =
  | { t: 'welcome'; match: MatchInfo; nation: NationId | null; away: AwaySummary | null }
  | { t: 'view'; view: CompactView; clock: Clock }
  | { t: 'result'; id: number; result: OrderResult }
  | { t: 'paper'; paper: Newspaper }
  | { t: 'over'; winner: NationId | null; allies: NationId[] }
  /** every letter of this player, on hello and after a block has changed; `blocked`: the countries it hears nothing from */
  | { t: 'letters'; letters: Letter[]; blocked: NationId[] }
  | { t: 'letter'; letter: Letter }
  /** all this player has said to its allies and heard from them, and one more (or one whose sign was taken down) */
  | { t: 'talks'; talks: TalkLetter[] }
  | { t: 'talk'; talk: TalkLetter }
  /** somebody has joined, or taken another country */
  | { t: 'players'; players: MatchInfo['players'] }
  | { t: 'error'; message: string };

export const MAX_MESSAGE_CHARS = 16 * 1024;
const LETTER_TO_MOST = 10;
const TALK_TO_MOST = 60, TALK_IDS_MOST = 300;
const isNat = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export const MAX_KEY_CHARS = 64;
/** keys are base64url */
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Parses one client message, or returns null for anything malformed or too large. Orders are
 * only checked for shape; applyOrder refuses bad ones.
 */
export function parseClientMessage(text: string): ClientMessage | null {
  if (typeof text !== 'string' || text.length > MAX_MESSAGE_CHARS) return null;
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null || Array.isArray(m)) return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'ping':
      return { t: 'ping' };
    case 'hello':
      return typeof o.key === 'string' && KEY_PATTERN.test(o.key) ? { t: 'hello', key: o.key } : null;
    case 'paper':
      return Number.isSafeInteger(o.day) && (o.day as number) >= 0 ? { t: 'paper', day: o.day as number } : null;
    case 'letter': {
      const text = cleanLetter(o.text), to = o.to;
      if (text === null || !Array.isArray(to) || !to.length || to.length > LETTER_TO_MOST || !to.every(isNat)) return null;
      return { t: 'letter', to: [...new Set(to as number[])], text };
    }
    case 'talk': {
      const to = o.to, s = o.sign as { province?: unknown; kind?: unknown } | undefined, text = o.text === '' && s !== undefined ? '' : cleanLetter(o.text);
      if (text === null || !Array.isArray(to) || !to.length || to.length > TALK_TO_MOST || !to.every(isNat)) return null;
      if (s === undefined) return { t: 'talk', to: [...new Set(to as number[])], text };
      if (typeof s !== 'object' || s === null || !isNat(s.province) || !isSignKind(s.kind)) return null;
      return { t: 'talk', to: [...new Set(to as number[])], text, sign: { province: s.province, kind: s.kind } };
    }
    case 'talkOpened':
      return Array.isArray(o.ids) && o.ids.length <= TALK_IDS_MOST && o.ids.every(isNat) ? { t: 'talkOpened', ids: o.ids as number[] } : null;
    case 'talkReport':
      return isNat(o.id) ? { t: 'talkReport', id: o.id } : null;
    case 'takeDown':
      return isNat(o.id) ? { t: 'takeDown', id: o.id } : null;
    case 'opened':
      return isNat(o.from) ? { t: 'opened', from: o.from } : null;
    case 'block':
      return isNat(o.nation) && typeof o.on === 'boolean' ? { t: 'block', nation: o.nation, on: o.on } : null;
    case 'report':
      return isNat(o.letter) ? { t: 'report', letter: o.letter } : null;
    case 'order': {
      const ord = o.order;
      if (!Number.isSafeInteger(o.id) || typeof ord !== 'object' || ord === null || Array.isArray(ord)) return null;
      if (typeof (ord as Record<string, unknown>).type !== 'string') return null;
      return { t: 'order', id: o.id as number, order: ord as Order };
    }
    default:
      return null;
  }
}
