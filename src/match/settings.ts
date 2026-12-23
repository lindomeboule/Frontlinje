// What whoever creates a match decides once and for all: its pace, how many can play, and whether anyone may find it.
import { isMapId, mapInfo, type MapId } from '../world/scenarios';
import { SCORE_RULES, STEPS_PER_DAY } from '../sim/balance';

const HOUR = 3600 * 1000;

/** real time a game day takes; a match runs at its pace day and night */
export const PACES = { fast: HOUR, normal: 4 * HOUR, calm: 8 * HOUR } as const;
export type Pace = keyof typeof PACES;
export const PACE_NAMES = Object.keys(PACES) as Pace[];
export const paceStepMs = (pace: Pace): number => PACES[pace] / STEPS_PER_DAY;

/** the most players on the whole world; each map has its own number. The computer leads every other country */
export const MAX_PLAYERS = 60; // with two neighbours of each kept for the computer, at least 66 find room

export interface MatchSettings {
  /** the map; the whole world when it is not said. It is kept with the game itself, not with the settings */
  map?: MapId;
  /** real ms per game step; null: the server's own pace (matches from before the pace could be chosen) */
  stepMs: number | null;
  maxPlayers: number;
  /** listed on the home page for anyone to join; otherwise only those with the link find it */
  open: boolean;
  /** memberships give no advantage in this game */
  fair?: true;
}

export const DEFAULT_SETTINGS: MatchSettings = { stepMs: null, maxPlayers: MAX_PLAYERS, open: false };

/** The settings in a request; whatever is left out is as it was before there were any. A reason when something is wrong. */
export function readSettings(body: { pace?: unknown; map?: unknown; open?: unknown; fair?: unknown }): { ok: true; settings: MatchSettings } | { ok: false; reason: string } {
  const { pace, map, open, fair } = body;
  if (pace !== undefined && !PACE_NAMES.includes(pace as Pace)) return { ok: false, reason: 'No such pace.' };
  if (map !== undefined && !isMapId(map)) return { ok: false, reason: 'No such map.' };
  if ((open !== undefined && typeof open !== 'boolean') || (fair !== undefined && typeof fair !== 'boolean')) return { ok: false, reason: 'Invalid request.' };
  return {
    ok: true,
    settings: { stepMs: pace === undefined ? null : paceStepMs(pace as Pace), maxPlayers: mapInfo(map as MapId | undefined).maxPlayers, map: (map as MapId | undefined) ?? 'world', open: open ?? false, ...(fair ? { fair: true as const } : {}) },
  };
}

/** an open match may start with its creator alone, since others can find it later; a private one waits for a second player */
export const playersToStart = (open: boolean): number => (open ? 1 : 2);

/** one line of the list of open matches: nothing about who plays, and no key */
export interface OpenMatch {
  code: string;
  name: string;
  status: 'waiting' | 'running';
  players: number;
  maxPlayers: number;
  map: MapId;
  /** game day, counted from 0 */
  day: number;
  dayMs: number;
  /** memberships give no advantage in it */
  fair?: true;
  /** false once it is full or too far gone */
  joinable: boolean;
}

/** "1 h", "4 h", "45 min": a game day in real time */
export function dayLength(dayMs: number): string {
  const minutes = Math.max(1, Math.round(dayMs / 60_000));
  // a hard space: the number and its unit stay on one line
  if (minutes < 60) return `${minutes}\u00a0min`;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m ? `${h}\u00a0h ${m}\u00a0min` : `${h}\u00a0h`;
}

/** real days a whole match takes at most, rounded */
export const matchDays = (dayMs: number): number => Math.max(1, Math.round((dayMs * (SCORE_RULES.lastDay ?? 0)) / (24 * HOUR)));
