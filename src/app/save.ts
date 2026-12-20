import type { GameState } from '../sim';

export const SAVE_KEY = 'frontlinje.save.v1';

export function serialize(state: GameState): string {
  return JSON.stringify(state);
}

/** Throws when the text is not a saved game this version can read. */
export function deserialize(json: string): GameState {
  const data: unknown = JSON.parse(json);
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('not a saved game');
  const s = data as Partial<GameState>;
  if (s.version !== 1) throw new Error('unknown save version');
  if (!Array.isArray(s.provinces) || !Array.isArray(s.nations) || !Array.isArray(s.armies) || !Array.isArray(s.events))
    throw new Error('saved game is damaged');
  if (!Number.isInteger(s.tick) || !Number.isInteger(s.rng) || !Number.isInteger(s.nextArmyId))
    throw new Error('saved game is damaged');
  if (s.provinces.length === 0 || s.nations.length < 2) throw new Error('saved game is damaged');
  return s as GameState;
}

/** Saving is best effort: a full or blocked browser store must never stop the game. */
export function saveToBrowser(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
  } catch {
    // nothing to do: the game goes on unsaved
  }
}

/** The saved game, or null when there is none. A damaged save is thrown away. */
export function loadFromBrowser(): GameState | null {
  let text: string | null;
  try {
    text = localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (text === null) return null;
  try {
    return deserialize(text);
  } catch {
    clearSave();
    return null;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
