// The newspapers of the single-player game: the latest few, kept beside the saved game.
import { makeNewspaper, type Newspaper } from '../match/newspaper';
import type { GameEvent, GameState, ScoreCard } from '../sim/types';
import { STEPS_PER_DAY } from '../sim/balance';

const KEY = 'frontlinje.solo.papers', KEPT = 7;

/** the paper of the day that has just ended, added to the others */
export function addPaper(papers: readonly Newspaper[], state: GameState, events: GameEvent[], yesterday: ScoreCard[]): Newspaper[] {
  const paper = { ...makeNewspaper(state, events, yesterday), day: Math.floor(state.tick / STEPS_PER_DAY) - 1 };
  return [...papers.filter((p) => p.day < paper.day), paper].slice(-KEPT);
}

/** `seed` tells which game they belong to */
export function savePapers(seed: number, papers: readonly Newspaper[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ seed, papers }));
  } catch {
    // the papers are gone when the page is closed
  }
}

export function readPapers(seed: number): Newspaper[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { seed: number; papers: Newspaper[] } | null;
    return v?.seed === seed && Array.isArray(v.papers) && v.papers.every((p) => Number.isInteger(p?.day) && Array.isArray(p.news) && Array.isArray(p.wars)) ? v.papers : [];
  } catch {
    return [];
  }
}
