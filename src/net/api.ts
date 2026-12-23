// The lobby's HTTP calls to the game server. A key is only ever sent in the x-player-key header.
import type { SavedReport } from '../match/history';
import type { MatchInfo } from '../match/protocol';
import type { GameNews } from '../match/news';
import type { OpenMatch, Pace, PeaceDays, TeamChoice } from '../match/settings';
import type { MapId } from '../world/scenarios';
import type { NationId, Team } from '../sim/types';

/** what GET /api/matches/:code answers */
export interface LobbyInfo extends MatchInfo {
  /** nations that have a player */
  taken: NationId[];
  /** game day, counted from 0 */
  day: number;
  /** real ms a game day takes */
  dayMs: number;
  /** how the asking player stands, when a key was sent */
  you?: { nation: NationId; points: number; alive: boolean; news?: GameNews };
}

/** what the creator chooses for a match */
export interface MatchChoices {
  pace: Pace;
  map: MapId;
  open: boolean;
  fair: boolean;
  peace: PeaceDays;
  teams: TeamChoice;
}

const NO_SERVER = "Can't reach the server. Try again.";

/** a refusal or failure, with the server's text */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function call<T>(path: string, init: { method?: string; key?: string | null; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.key) headers['x-player-key'] = init.key;
  let res: Response;
  try {
    res = await fetch(path, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  } catch {
    throw new ApiError(NO_SERVER, 0);
  }
  let data: unknown = null;
  let json = true;
  try {
    data = await res.json();
  } catch {
    // not JSON: a proxy or a server that is down
    json = false;
  }
  if (res.ok && !json) throw new ApiError(NO_SERVER, res.status);
  if (!res.ok) {
    const error = data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : NO_SERVER;
    throw new ApiError(error, res.status);
  }
  return data as T;
}

const at = (code: string): string => `/api/matches/${encodeURIComponent(code)}`;

export function createMatch(name: string, nation: NationId, choices: MatchChoices): Promise<{ code: string; key: string }> {
  return call('/api/matches', { method: 'POST', body: { name, nation, ...choices } });
}

/** the matches anyone can find */
export async function listMatches(): Promise<OpenMatch[]> {
  return (await call<{ matches: OpenMatch[] }>('/api/matches')).matches;
}

/** with a key, `creator` tells whether this player made the match */
export function getMatch(code: string, key: string | null): Promise<LobbyInfo> {
  return call(at(code), { key });
}

export function joinMatch(code: string, nation: NationId, team?: Team): Promise<{ key: string }> {
  return call(`${at(code)}/join`, { method: 'POST', body: { nation, ...(team ? { team } : {}) } });
}

export function startMatch(code: string, key: string): Promise<{ ok: true }> {
  return call(`${at(code)}/start`, { method: 'POST', key, body: {} });
}

/** what this player's spies have reported on earlier days (kept for silver and gold members) */
export const savedReports = async (code: string, key: string): Promise<SavedReport[]> => (await call<{ reports: SavedReport[] }>(`${at(code)}/reports`, { key })).reports;

/** The server's public key for push notices, or null when notices are off on the server. */
export async function getPushKey(): Promise<string | null> {
  try {
    const r = await call<{ key?: unknown }>('/api/push-key');
    return typeof r.key === 'string' && r.key !== '' ? r.key : null;
  } catch {
    return null;
  }
}

/** Tells the server where to send this player's notices. */
export function savePush(key: string, subscription: PushSubscriptionJSON): Promise<{ ok: true }> {
  return call('/api/push', { method: 'POST', key, body: { subscription } });
}

/** A player whose nation is eliminated takes another, computer-run nation. */
export function rejoin(code: string, key: string, nation: NationId): Promise<{ ok: true }> {
  return call(`${at(code)}/rejoin`, { method: 'POST', key, body: { nation } });
}
