import { decideOrders } from '../src/ai/simpleAi';
import { AI_INTERVAL_STEPS } from '../src/app/loop';
import type { AwaySummary, MatchInfo } from '../src/match/protocol';
import { makeNewspaper, type Newspaper } from '../src/match/newspaper';
import { MATCH_RULES, STEPS_PER_DAY } from '../src/sim/balance';
import { peaceForPlayer } from '../src/sim/diplomacy';
import { giveMission } from '../src/sim/missions';
import { applyOrder } from '../src/sim/orders';
import { step } from '../src/sim/step';
import { joinTeam, leaveTeam, teamRoom, TEAMS } from '../src/sim/teams';
import type { GameEvent, GameState, NationId, Order, OrderResult, ScoreCard, Team } from '../src/sim/types';
import { eventFilterFor, viewFor } from '../src/sim/view';
import { createWorldGame } from '../src/sim/worldSetup';
import { layoutOf } from '../src/world/scenarios';
import { seatOf } from '../src/world/seats';
import { OLD_MAP_TEXT, WORLD } from '../src/world/world';
import { JOIN_LAST_DAY, joinOpen } from '../src/match/joinWindow';
import { mapInfo, worldOf } from '../src/world/scenarios';
import { AWAY_MS, awayAfter, paceStepMs, DEFAULT_SETTINGS, MAX_PLAYERS, type MatchSettings } from '../src/match/settings';
import { newCode } from './keys';

/** the last displayed game day a player may join (day 20 yes, day 21 no) */
export { JOIN_LAST_DAY, MAX_PLAYERS };
/** a player unseen this long is played by the computer */
export { AWAY_MS, awayAfter };
export const NAME_MAX = 24;
const MATCH_NAME_MAX = 40;

export interface Player {
  id: number;
  nation: NationId;
  name: string;
  /** epoch ms of the last contact */
  lastSeen: number;
  /** the game tick of the last contact */
  lastSeenTick: number;
}

/** what a stored player is rebuilt from; without a tick the player counts as seen now */
export type PlayerInit = Omit<Player, 'lastSeenTick'> & { lastSeenTick?: number };

export type MatchStatus = 'waiting' | 'running' | 'over';

export interface StepResult {
  events: GameEvent[];
  paper: Newspaper | null;
  over: boolean;
}

export type JoinResult = { ok: true; player: Player } | { ok: false; reason: string };

const CLOSED = 'The match is not taking more players.';
const FULL = 'The match is full.';
const refuse = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

/**
 * One match: owns its GameState and its players. No timers, no database, no network;
 * whoever drives it passes the time in as `now` (epoch ms).
 */
export class Match {
  readonly code: string;
  name: string;
  readonly state: GameState;
  readonly players: Player[];
  /** id of the player who made the match */
  creator: number;
  status: MatchStatus;
  readonly settings: MatchSettings;
  /** a match from an older map: ended, shown with a notice, never stepped or played */
  oldMap = false;
  /** a match of the server's own: epoch ms when it starts at the latest, once somebody has joined */
  startsAt: number | null = null;
  private nextPlayerId: number;
  /** the newest event seen at the end of the last step; what comes after it is new */
  private lastEvent: GameEvent | undefined;
  /** the events of the game day in progress, for the newspaper */
  private dayEvents: GameEvent[] = [];

  constructor(init: { code: string; name: string; state: GameState; players: PlayerInit[]; creator: number; status?: MatchStatus; settings?: MatchSettings }) {
    this.code = init.code;
    this.name = init.name;
    this.state = init.state;
    this.players = init.players.map((p) => ({ ...p, lastSeenTick: p.lastSeenTick ?? init.state.tick }));
    this.creator = init.creator;
    this.nextPlayerId = this.players.reduce((max, p) => Math.max(max, p.id), 0) + 1;
    this.status = init.status ?? 'waiting';
    this.settings = init.settings ?? DEFAULT_SETTINGS;
    if (this.state.winner !== null) this.status = 'over';
    this.lastEvent = this.state.events.at(-1);
  }

  /** the game day, counted from 0 */
  get day(): number {
    return Math.floor(this.state.tick / STEPS_PER_DAY);
  }

  get full(): boolean {
    return this.players.length >= this.settings.maxPlayers;
  }

  /** whether someone new can come in now */
  get joinable(): boolean {
    return !this.closed() && !this.full;
  }

  player(id: number): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  /** nobody made this match: the server keeps it open for anyone, and it starts by itself */
  get own(): boolean {
    return this.creator === OWN;
  }

  start(): void {
    if (this.status === 'waiting') this.status = 'running';
  }

  /** `team`: the side it wants to be on, in a game between teams; otherwise the one with fewest */
  join(name: string, nation: NationId, now: number, team?: Team): JoinResult {
    if (this.closed()) return refuse(CLOSED);
    if (this.full) return refuse(FULL);
    const clean = this.cleanName(name);
    if (clean === null) return refuse('Enter a name.');
    const why = this.cannotTake(nation);
    if (why) return refuse(why);
    if (team !== undefined && !TEAMS.includes(team)) return refuse('No such team.');
    const side = this.state.rules.teams ? (team ?? [...TEAMS].sort((a, b) => teamRoom(this.state, b) - teamRoom(this.state, a))[0]) : null;
    if (side && teamRoom(this.state, side) <= 0) return refuse('That team is full.');
    const player: Player = { id: this.nextPlayerId++, nation, name: clean, lastSeen: now, lastSeenTick: this.state.tick };
    this.players.push(player);
    this.state.nations[nation].isHuman = true;
    if (side) joinTeam(this.state, nation, side);
    peaceForPlayer(this.state, nation);
    giveMission(this.state, nation);
    return { ok: true, player };
  }

  /** A join that could not be stored never happened. */
  undoJoin(player: Player): void {
    const i = this.players.indexOf(player);
    if (i >= 0) this.players.splice(i, 1);
    if (this.state.nations[player.nation].team) leaveTeam(this.state, player.nation);
    this.state.nations[player.nation].isHuman = false;
  }

  /** the players as everyone may see them */
  roster(): MatchInfo['players'] {
    return this.players.map((p) => {
      const team = this.state.nations[p.nation]?.team;
      return { name: p.name, nation: p.nation, ...(team ? { team } : {}) };
    });
  }

  /** Ends a match that belongs to an older map. */
  closeAsOldMap(): void {
    this.oldMap = true;
    this.status = 'over';
  }

  /** A player whose nation was eliminated takes another one. */
  rejoin(playerId: number, nation: NationId, now: number): JoinResult {
    const player = this.player(playerId);
    if (!player) return refuse('Unknown player.');
    if (this.closed()) return refuse(CLOSED);
    if (this.state.nations[player.nation]?.alive) return refuse('You already have a country.');
    const why = this.cannotTake(nation);
    if (why) return refuse(why);
    const team = this.state.nations[player.nation]?.team;
    if (team) leaveTeam(this.state, player.nation);
    player.nation = nation;
    this.state.nations[nation].isHuman = true;
    if (team) joinTeam(this.state, nation, team);
    peaceForPlayer(this.state, nation);
    giveMission(this.state, nation);
    this.touch(playerId, now);
    return { ok: true, player };
  }

  /** Marks a player as present now. */
  touch(playerId: number, now: number): void {
    const p = this.player(playerId);
    if (!p) return;
    p.lastSeen = now;
    p.lastSeenTick = this.state.tick;
  }

  /** Applies an order for this player's own nation, whatever nation the order names. */
  submit(playerId: number, order: Order, now: number): OrderResult {
    const p = this.player(playerId);
    if (!p) return refuse('Unknown player.');
    this.touch(playerId, now);
    if (this.oldMap) return refuse(OLD_MAP_TEXT);
    if (this.status === 'over') return refuse('The match is over.');
    if (this.status === 'waiting') return refuse('The match has not started yet.');
    if (typeof order !== 'object' || order === null || Array.isArray(order)) return refuse('Invalid order.');
    // a fresh object: the caller's order is not changed, and an own "__proto__" key stays a plain property
    return applyOrder(this.state, { ...order, nation: p.nation });
  }

  isAway(p: Player, now: number): boolean {
    return now - p.lastSeen >= awayAfter(this.settings.stepMs);
  }

  /** One step of game time: the computer's orders, the step itself, and the newspaper at a day change. */
  runStep(now: number): StepResult {
    if (this.status === 'running' && this.state.winner !== null) this.status = 'over';
    if (this.status === 'over') return { events: [], paper: null, over: true };
    if (this.status === 'waiting') return { events: [], paper: null, over: false };
    const state = this.state;

    const playerOf = new Map<NationId, Player>();
    for (const p of this.players) playerOf.set(p.nation, p);
    for (const nation of state.nations) {
      if (!nation.alive || (state.tick + nation.id) % AI_INTERVAL_STEPS !== 0) continue;
      const player = playerOf.get(nation.id);
      if (nation.isHuman && player && !this.isAway(player, now)) continue;
      for (const order of decideOrders(viewFor(state, nation.id, true))) applyOrder(state, order);
    }

    const tickBefore = state.tick;
    const crossesDay = (tickBefore + 1) % STEPS_PER_DAY === 0;
    const yesterday: ScoreCard[] = crossesDay ? state.scores.map((c) => ({ ...c })) : [];
    step(state);

    // Events carry the tick they happened on, which is the old tick for most of a step, so
    // "newer than tickBefore" would miss them; take everything after the last event we saw.
    const events = this.eventsAfterLast(tickBefore);
    this.lastEvent = state.events.at(-1);
    for (const e of events) this.dayEvents.push(e);

    let paper: Newspaper | null = null;
    if (crossesDay) {
      paper = makeNewspaper(state, this.dayEvents, yesterday);
      this.dayEvents = [];
    }
    const over = state.winner !== null || (state.rules.lastDay !== null && this.day >= state.rules.lastDay);
    if (over) this.status = 'over';
    return { events, paper, over };
  }

  /** What happened while a player was away, as far as that player's nation may know. */
  awaySummary(p: Player, events: GameEvent[]): AwaySummary {
    const sees = eventFilterFor(this.state, p.nation);
    return { since: p.lastSeenTick, events: events.filter((e) => e.tick >= p.lastSeenTick && sees(e)) };
  }

  info(viewer: number | null): MatchInfo {
    return {
      code: this.code,
      name: this.name,
      status: this.status,
      creator: viewer !== null && viewer === this.creator,
      players: this.roster(),
      joinUntilDay: JOIN_LAST_DAY,
      map: this.state.map ?? 'world',
      maxPlayers: this.settings.maxPlayers,
      open: this.settings.open,
      ...(this.settings.fair ? { fair: true as const } : {}),
      ...(this.own && this.status === 'waiting' ? { startsBy: { players: OWN_STARTS_WITH, at: this.startsAt } } : {}),
      ...(this.state.rules.levelDays ? { levelDays: this.state.rules.levelDays } : {}),
      ...(this.state.rules.teams ? { teams: this.state.rules.teams } : {}),
      ...(this.state.rules.bounty ? { bounty: true as const } : {}),
      ...(this.state.rules.cards ? { cards: true as const } : {}),
      ...(this.state.rules.peaceDays ? { peace: this.state.rules.peaceDays } : {}),
      ...(this.oldMap ? { note: OLD_MAP_TEXT } : {}),
    };
  }

  private closed(): boolean {
    return !joinOpen(this.status, this.state.tick);
  }

  private cleanName(name: string): string | null {
    if (typeof name !== 'string') return null;
    const clean = name.trim();
    return clean.length >= 1 && clean.length <= NAME_MAX ? clean : null;
  }

  /** why a nation cannot be taken, or null */
  private cannotTake(nation: NationId): string | null {
    const n = Number.isInteger(nation) ? this.state.nations[nation] : undefined;
    if (!n || (this.state.map && !layoutOf(this.state.map).sizes[nation])) return 'No such country.';
    if (!n.alive) return 'That country has been eliminated.';
    const seat = seatOf(nation, new Set(this.players.map((p) => p.nation)), this.state.map);
    if (seat === 'taken') return 'That country is already taken.';
    if (seat === 'computer') return 'That country is always led by the computer.';
    if (seat === 'kept') return 'That country is kept for the computer: every player has two such neighbours.';
    return null;
  }

  private eventsAfterLast(tickBefore: number): GameEvent[] {
    const all = this.state.events;
    const at = this.lastEvent ? all.lastIndexOf(this.lastEvent) : -1;
    if (at >= 0) return all.slice(at + 1);
    // no earlier event, or it was trimmed away by the cap
    return this.lastEvent ? all.filter((e) => e.tick >= tickBefore) : all.slice();
  }
}

/** the creator of the server's own matches: no player has this id */
export const OWN = 0;
/** they start with so many players, or so long after the first one joined */
export const OWN_STARTS_WITH = 4;
export const OWN_STARTS_AFTER_MS = 24 * 3600 * 1000;

/** A match nobody made, which waits for players: the whole world at an even pace, the same for everyone. */
export function createOwnMatch(seed: number, now: number): Match {
  const settings: MatchSettings = { stepMs: paceStepMs('4x'), maxPlayers: mapInfo('world').maxPlayers, open: true, fair: true, peace: 2 };
  const state = createWorldGame(WORLD, { seed, human: null, rules: { ...MATCH_RULES, peaceDays: settings.peace }, map: 'world' });
  const day = new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return new Match({ code: newCode(), name: `Open world, ${day}`, state, players: [], creator: OWN, settings });
}

/** Starts a new waiting match on the real world map, with its creator on `nation`. */
export function createMatch(
  name: string,
  creatorName: string,
  nation: NationId,
  seed: number,
  now: number,
  settings: MatchSettings = DEFAULT_SETTINGS,
): { ok: true; match: Match; player: Player } | { ok: false; reason: string } {
  const clean = typeof name === 'string' ? name.trim() : '';
  if (clean.length === 0) return refuse('Enter a name for the match.');
  if (clean.length > MATCH_NAME_MAX) return refuse('The match name is too long.');
  const state = createWorldGame(worldOf(settings.map), { seed, human: null, rules: { ...MATCH_RULES, ...(settings.peace ? { peaceDays: settings.peace } : {}), ...(settings.teams ? { teams: settings.teams } : {}) }, map: settings.map });
  const match = new Match({ code: newCode(), name: clean, state, players: [], creator: 0, settings });
  const joined = match.join(creatorName, nation, now);
  if (!joined.ok) return joined;
  match.creator = joined.player.id;
  return { ok: true, match, player: joined.player };
}
