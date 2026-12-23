// What whoever creates a match decides once and for all: its pace, how many can play, and whether anyone may find it.
import { isMapId, mapInfo, type MapId } from '../world/scenarios';
import { SCORE_RULES, STEPS_PER_DAY } from '../sim/balance';

const HOUR = 3600 * 1000;

/** real time a game day takes at each speed; a match runs at its speed day and night, and never changes it.
 * A whole game is about a week at 8x, and as many times longer at the others as they are slower */
export const PACES = { '1x': 16 * HOUR, '2x': 8 * HOUR, '4x': 4 * HOUR, '6x': (8 * HOUR) / 3, '8x': 2 * HOUR } as const;
export type Pace = keyof typeof PACES;
export const PACE_NAMES = Object.keys(PACES) as Pace[];
export const paceStepMs = (pace: Pace): number => Math.round(PACES[pace] / STEPS_PER_DAY);
export const paceLabel = (pace: Pace): string => pace.replace('x', '×');
/** "4×" for a game day of four hours; null for a match from before there were speeds, with a day of another length */
export function speedOf(dayMs: number): string | null {
  const pace = PACE_NAMES.find((p) => paceStepMs(p) * STEPS_PER_DAY === dayMs);
  return pace ? paceLabel(pace) : null;
}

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
  /** game days from the start when nobody can go to war with a player's country; kept with the game's rules, like the map */
  peace?: number;
  /** two teams of so many players; kept with the game's rules */
  teams?: TeamSize;
}

/** what the creator can choose among: 0 is everyone for themselves */
export const TEAM_SIZES = [0, 2, 3] as const;
export type TeamSize = 2 | 3;
export type TeamChoice = (typeof TEAM_SIZES)[number];

/** what the creator can choose among */
export const PEACE_DAYS = [0, 2, 5] as const;
export type PeaceDays = (typeof PEACE_DAYS)[number];

export const DEFAULT_SETTINGS: MatchSettings = { stepMs: null, maxPlayers: MAX_PLAYERS, open: false };

/** The settings in a request; whatever is left out is as it was before there were any. A reason when something is wrong. */
export function readSettings(body: { pace?: unknown; map?: unknown; open?: unknown; fair?: unknown; peace?: unknown; teams?: unknown }): { ok: true; settings: MatchSettings } | { ok: false; reason: string } {
  const { pace, map, open, fair, peace, teams } = body;
  if (pace !== undefined && !PACE_NAMES.includes(pace as Pace)) return { ok: false, reason: 'No such pace.' };
  if (map !== undefined && !isMapId(map)) return { ok: false, reason: 'No such map.' };
  if (peace !== undefined && !PEACE_DAYS.includes(peace as PeaceDays)) return { ok: false, reason: 'No such time of peace.' };
  if (teams !== undefined && !TEAM_SIZES.includes(teams as TeamChoice)) return { ok: false, reason: 'No such teams.' };
  if ((open !== undefined && typeof open !== 'boolean') || (fair !== undefined && typeof fair !== 'boolean')) return { ok: false, reason: 'Invalid request.' };
  return {
    ok: true,
    settings: { stepMs: pace === undefined ? null : paceStepMs(pace as Pace), maxPlayers: teams ? 2 * (teams as TeamSize) : mapInfo(map as MapId | undefined).maxPlayers, map: (map as MapId | undefined) ?? 'world', open: open ?? false, ...(fair ? { fair: true as const } : {}), ...(peace ? { peace: peace as number } : {}), ...(teams ? { teams: teams as TeamSize } : {}) },
  };
}

/** an open match may start with its creator alone, since others can find it later; a private one waits for a second player, and a game between teams for both to be full */
export const playersToStart = (open: boolean, teams?: TeamSize): number => (teams ? 2 * teams : open ? 1 : 2);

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
  /** two teams of so many players */
  teams?: TeamSize;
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

/** a player not seen for this long is away: a day and a night, or in a quick game after so many game days, since much happens there in a night */
export const AWAY_MS = 24 * 3600 * 1000;
export const AWAY_GAME_DAYS = 6;
export const awayAfter = (stepMs: number | null): number => (stepMs === null ? AWAY_MS : Math.min(AWAY_MS, AWAY_GAME_DAYS * STEPS_PER_DAY * stepMs));
