// Which newspaper opens by itself: the first visit after a new day. The last read day is kept per match.
import type { KeyStorage } from '../net/routes';

export const paperKey = (code: string): string => `frontlinje.paper.${code}`;

/** A paper opens by itself when nothing was read yet in this browser, or it tells of a later day. */
export function shouldOpenPaper(day: number, lastRead: number | null): boolean {
  return lastRead === null || day > lastRead;
}

/** papers are about a day counted from 0; people count from 1 */
export function paperDayText(day: number): string {
  return `Day ${day + 1}`;
}

function browserStorage(): KeyStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readLastPaper(code: string, storage: KeyStorage | null = browserStorage()): number | null {
  try {
    const v = storage?.getItem(paperKey(code)) ?? null;
    if (v === null || !/^\d{1,6}$/.test(v)) return null;
    return Number(v);
  } catch {
    return null;
  }
}

export function storeLastPaper(code: string, day: number, storage: KeyStorage | null = browserStorage()): void {
  try {
    storage?.setItem(paperKey(code), String(day));
  } catch {
    // private mode or full: the paper may open once more, no harm
  }
}
