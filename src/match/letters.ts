// Letters between the players of a match, as they travel over the wire. Plain text, one to one.
import type { NationId } from '../sim/types';

export const LETTER_MAX = 500;

export interface Letter {
  id: number;
  /** the countries its writer and receiver lead now */
  from: NationId;
  to: NationId;
  text: string;
  /** epoch ms */
  at: number;
  /** the receiver has opened it; told to the receiver only */
  read?: boolean;
}

/** The text as it is kept: no control characters, no long runs of empty lines; null when nothing is left or it is too long. */
export function cleanLetter(text: unknown): string | null {
  if (typeof text !== 'string' || text.length > LETTER_MAX * 2) return null;
  const clean = text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  return clean && clean.length <= LETTER_MAX ? clean : null;
}

/** letters that came to `me` and are not opened yet, by who wrote them */
export function unreadFrom(letters: readonly Letter[], me: NationId): Map<NationId, number> {
  const out = new Map<NationId, number>();
  for (const l of letters) if (l.to === me && l.read === false) out.set(l.from, (out.get(l.from) ?? 0) + 1);
  return out;
}
