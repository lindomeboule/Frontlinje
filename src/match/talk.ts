// What allies say to each other all together, as it travels over the wire: plain words, or a sign on the map. Pure; shared by the
// server, which decides who may read what, and the page.
import type { NationId, ProvinceId } from '../sim/types';

export const SIGN_KINDS = ['attack', 'defend', 'gather'] as const;
export type SignKind = (typeof SIGN_KINDS)[number];
export const SIGN_NAME: Record<SignKind, string> = { attack: 'Attack here', defend: 'Defend here', gather: 'Gather here' };
export const isSignKind = (v: unknown): v is SignKind => (SIGN_KINDS as readonly unknown[]).includes(v);

export interface TalkLetter {
  id: number;
  from: NationId;
  /** the others it was written to: nobody who joins later reads it */
  to: NationId[];
  text: string;
  /** epoch ms */
  at: number;
  /** a sign on the map, there until this tick (0: taken down) */
  sign?: { province: ProvinceId; kind: SignKind; until: number };
  /** the reader has opened it; missing on one's own */
  read?: boolean;
}

/** the most circles a player is shown */
const CIRCLES_MOST = 8;

/**
 * The circles a country talks in: its allies, each circle as large as can be with everyone in it allied to everyone else. Two allies
 * who are not each other's allies are in circles of their own, so that nothing said to one reaches the other. Each has `me` first.
 */
export function circlesOf(me: NationId, players: readonly NationId[], allied: (a: NationId, b: NationId) => boolean): NationId[][] {
  const out: NationId[][] = [];
  const grow = (circle: NationId[], may: NationId[], done: NationId[]): void => {
    if (out.length >= CIRCLES_MOST) return;
    if (!may.length && !done.length) {
      if (circle.length > 1) out.push(circle);
      return;
    }
    const left = [...may], tried = [...done];
    while (left.length) {
      const n = left.shift()!, friend = (o: NationId) => allied(n, o);
      grow([...circle, n], left.filter(friend), tried.filter(friend));
      tried.push(n);
    }
  };
  grow([me], [...new Set(players)].filter((n) => n !== me && allied(me, n)).sort((a, b) => a - b), []);
  return out.sort((a, b) => b.length - a.length);
}

export const circleKey = (circle: readonly NationId[]): string => [...circle].sort((a, b) => a - b).join();

/** What has been said in a circle: all that went to these countries, or to some of them, or to them and others who have left since. */
export function talkIn(circle: readonly NationId[], letters: readonly TalkLetter[]): TalkLetter[] {
  return letters.filter((l) => {
    const heard = [l.from, ...l.to];
    return heard.every((n) => circle.includes(n)) || circle.every((n) => heard.includes(n));
  });
}

/** The signs that stand on the map now, for somebody in these circles: the latest first. */
export function signsNow(circles: readonly NationId[][], letters: readonly TalkLetter[], tick: number): TalkLetter[] {
  const seen = new Set(circles.flatMap((c) => talkIn(c, letters).map((l) => l.id)));
  return letters.filter((l) => l.sign && l.sign.until > tick && seen.has(l.id)).reverse();
}
