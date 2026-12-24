// What a player tells us about the game itself: the kinds, the limits, and the text as it is kept. Shared by the page and the server.
export const FEEDBACK_KINDS = ['wrong', 'hard', 'idea'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const KIND_NAME: Record<FeedbackKind, string> = { wrong: 'Something is wrong', hard: 'Hard to understand', idea: 'An idea' };
export const FEEDBACK_MAX = 1500;
const PLACE_MAX = 200, SCREEN_MAX = 60;

export interface Feedback {
  kind: FeedbackKind;
  text: string;
  /** where in the game it was written, in words */
  place: string;
  /** the size of the screen */
  screen: string;
}
/** as the owner of the site reads it */
export interface StoredFeedback extends Feedback {
  id: number;
  /** epoch ms */
  at: number;
  browser: string;
  /** the account's name, when somebody was logged in */
  name: string | null;
}

// control characters, and those that turn the direction of the text or cannot be seen
const HIDDEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
/** one line of at most `most` characters; '' for anything that is no text */
export const oneLine = (v: unknown, most: number): string => (typeof v === 'string' ? v.slice(0, most * 4).replace(HIDDEN, '').replace(/\s+/g, ' ').trim().slice(0, most) : '');

/** what came in, made safe to keep; null when there is no text, too much of it, or an unknown kind */
export function cleanFeedback(v: Record<string, unknown>): Feedback | null {
  if (typeof v.text !== 'string' || v.text.length > FEEDBACK_MAX * 2 || !(FEEDBACK_KINDS as readonly unknown[]).includes(v.kind)) return null;
  const text = v.text.replace(/\r\n?/g, '\n').replace(HIDDEN, '').replace(/\n{3,}/g, '\n\n').trim();
  return text && text.length <= FEEDBACK_MAX ? { kind: v.kind as FeedbackKind, text, place: oneLine(v.place, PLACE_MAX), screen: oneLine(v.screen, SCREEN_MAX) } : null;
}
