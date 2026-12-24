import { randomInt } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, resolve, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { compactView } from '../src/match/compact';
import { newsFor } from '../src/match/news';
import { playersToStart, readSettings, speedOf, type OpenMatch } from '../src/match/settings';
import { MATCH_RULES, STEPS_PER_DAY } from '../src/sim/balance';
import { addGarrisons } from '../src/sim/worldSetup';
import { endedNotice, nearWinKeys, noticesFor, Throttle, type Notice } from '../src/match/notices';
import { parseClientMessage, type ClientMessage, type ServerMessage } from '../src/match/protocol';
import type { NationId, Team } from '../src/sim/types';
import { viewFor } from '../src/sim/view';
import { isOldMap, refreshFromWorld } from '../src/sim/worldSetup';
import type { Db, MatchStatus as DbStatus, StoredPlayer } from './db';
import { hashKey, newKey } from './keys';
import { createMatch, createOwnMatch, Match, OWN_STARTS_AFTER_MS, OWN_STARTS_WITH, type MatchStatus, type Player } from './match';
import { sendPush, type PushResult } from './push';
import { Accounts, type Account, type MailSender } from './accounts';
import { originOf, pageFor } from './page';
import { Club } from './club';
import { History } from './history';
import { theNation } from '../src/sim/names';
import { relationOf } from '../src/sim/relations';
import { Letters, type StoredLetter } from './letters';
import { FeedbackBox, OWNER_KEY_MIN, ownerKeyOk } from './feedback';
import { cleanFeedback, FEEDBACK_MAX } from '../src/match/feedback';
import type { Letter } from '../src/match/letters';
import { Talks, type StoredTalk } from './talks';
import type { TalkLetter } from '../src/match/talk';
import { COUNTRY_COLORS, readLook } from '../src/sim/looks';
import { isEarned, TIER_GIVES, TIER_NAME, TIERS, type Tier } from '../src/match/tiers';

export type PushSender = (subscription: string, payload: { text: string; url: string }) => Promise<PushResult>;

export interface ServerOptions {
  db: Db;
  port: number;
  /** real time per game step of a match that has no pace of its own */
  stepMs: number;
  /** epoch ms; injectable for tests */
  now?: () => number;
  /** a built client to serve, with index.html as the fallback for unknown paths */
  staticDir?: string;
  /** how long a new WebSocket may wait before its hello (default 10 s) */
  helloMs?: number;
  /** sends one push notice; defaults to the real Web Push sender */
  push?: PushSender;
  /** the VAPID public key for clients; without it GET /api/push-key is 404 */
  pushKey?: string | null;
  /** most waiting (not yet started) matches at once, server-wide (default 200) */
  maxWaiting?: number;
  /** most live (waiting or running) matches at once, server-wide (default 60) */
  maxLive?: number;
  /** take the sender's address from the first x-forwarded-for entry (behind a proxy such as Railway's) */
  trustProxy?: boolean;
  /** whoever creates or joins a match must be signed in, and plays under the account's name (the real server says yes) */
  needAccount?: boolean;
  /** sends the emails about a forgotten password; without it that is switched off */
  mail?: MailSender | null;
  /** the site's own address, for the links in emails (never taken from a request) */
  siteUrl?: string;
  /** the password of the page where the owner reads what players write; without it (or with a short one) the page is switched off */
  ownerKey?: string | null;
  /** keep one open match of the server's own waiting, so that there is always one to join */
  ownMatch?: boolean;
  /** how often silent connections are looked for, in real ms (default 15 s) */
  idleCheckMs?: number;
}

export interface RunningServer {
  port: number;
  close(): Promise<void>;
  /** deletes matches over for more than 7 days, and matches never started within 3 days; returns their codes */
  removeOldMatches(): string[];
  /** warns accounts that have long been unused, and removes those warned a month ago; returns how many of each */
  tidyAccounts(): Promise<{ warned: number; removed: number }>;
}

const MAX_BODY = 16 * 1024;
/** warnings sent by email in one go, and how long before one that failed is tried again */
const WARNINGS_AT_ONCE = 20;
const WARN_AGAIN_MS = 24 * 3600 * 1000;
const MAX_ORDERS_PER_SECOND = 20;
/** letters a player may send in ten minutes; one to three allies counts as three */
const LETTERS_PER_WINDOW = 30;
const LETTER_WINDOW_MS = 10 * 60 * 1000;
/** and what it may say among its allies in the same time */
const TALKS_PER_WINDOW = 80;
const ALLIES_CHANGED = 'Your alliance has changed. Look who is in it now, and send again.';
const KEEP_FINISHED_MS = 7 * 24 * 3600 * 1000;
const KEEP_WAITING_MS = 3 * 24 * 3600 * 1000;
const MAX_WAITING = 200;
const TOO_MANY_WAITING = 'The server has too many waiting matches right now. Try again later.';
const MAX_LIVE = 60;
/** most open matches sent to the home page */
const LISTED_MAX = 60;
const SERVER_FULL = 'The server is full right now. Try again later.';
/** per sender address and hour */
const CREATES_PER_HOUR = 5;
const JOINS_PER_HOUR = 20;
const LOGINS_PER_HOUR = 40;
const ACCOUNTS_PER_HOUR = 5;
const RESETS_PER_HOUR = 5;
const FEEDBACK_PER_HOUR = 20;
const LIMITS = { creates: CREATES_PER_HOUR, joins: JOINS_PER_HOUR, logins: LOGINS_PER_HOUR, accounts: ACCOUNTS_PER_HOUR, resets: RESETS_PER_HOUR, feedback: FEEDBACK_PER_HOUR } as const;
type Kind = keyof typeof LIMITS;
const SIGN_IN = 'Log in first.';
const SESSION_COOKIE = 'frontlinje_session';
const RATE_WINDOW_MS = 3600 * 1000;
/** most addresses counted at once; the oldest go first */
const MAX_ADDRESSES = 10_000;
const TOO_MANY_TRIES = 'Too many tries. Wait a while.';
const TEAMS_NOT_FULL = 'Both teams must be full before the game can start.';
const TOO_FEW_PLAYERS = 'At least two players are needed to start.';
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** push services a subscription endpoint may point at */
const PUSH_HOST_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com'];

/** An https endpoint on a known push service (FCM, Mozilla, Windows, Apple); nothing else is ever called. */
export function pushEndpointOk(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return host === 'fcm.googleapis.com' || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
}

const SECURITY_HEADERS = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' };

/** a connection that has sent nothing for longer is cut off (the client pings every 25 s) */
const SILENT_MS = 60_000;
const IDLE_CHECK_MS = 15_000;
/** most messages of any kind a connection may send within one second */
const MAX_MESSAGES_PER_SECOND = 50;
/** at most one view per connection this often after orders */
const VIEW_GAP_MS = 250;
/** over this many bytes waiting to go out, views are skipped (the next step sends a fresh one) */
const DROP_VIEWS_AT = 1024 * 1024;
/** over this many bytes waiting to go out, the connection is cut off */
const CUT_OFF_AT = 4 * 1024 * 1024;

const TOO_MANY = 'Too many orders at once.';
const UNKNOWN_KEY = 'Unknown key.';
const OTHER_DEVICE = 'You connected from another device.';
const TAKEN_OVER = 'The computer has taken over your country.';

/** WebSocket close codes */
const CLOSE_NO_HELLO = 4000;
const CLOSE_REPLACED = 4001;
const CLOSE_UNKNOWN = 4003;
const CLOSE_GONE = 4004;
const CLOSE_POLICY = 1008;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

interface Conn {
  ws: WebSocket;
  live: Live | null;
  playerId: number | null;
  helloTimer: NodeJS.Timeout | null;
  /** epoch ms (server clock) of the last message received */
  lastHeard: number;
  /** start of the current one-second message window, and the messages in it */
  msgStart: number;
  msgs: number;
  /** real ms of the last view sent, and the timer of a view coming after orders */
  lastViewAt: number;
  viewTimer: NodeJS.Timeout | null;
}

/** the part of a WebSocket that sendMessage uses; tests pass a stub */
export interface SocketOut {
  readonly readyState: number;
  readonly bufferedAmount: number;
  send(text: string): void;
  terminate(): void;
}

/**
 * Sends one message, minding the socket's backlog: views are skipped over 1 MB waiting,
 * and a socket with more than 4 MB waiting is cut off.
 */
export function sendMessage(ws: SocketOut, msg: ServerMessage): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > CUT_OFF_AT) {
    ws.terminate();
    return;
  }
  if (msg.t === 'view' && ws.bufferedAmount > DROP_VIEWS_AT) return;
  ws.send(JSON.stringify(msg));
}

/** start of a player's current one-second order window, and the orders in it */
interface OrderWindow {
  start: number;
  orders: number;
}

/** what one sender address has asked for in its current hour */
interface AddressCount extends Record<Kind, number> {
  /** when the hour being counted began */
  start: number;
}

/** a match in memory with its clock and connections */
interface Live {
  match: Match;
  timer: NodeJS.Timeout | null;
  /** epoch ms of the next step, 0 when the clock stands still */
  nextStepAt: number;
  /** player id -> the one open connection of that player */
  conns: Map<number, Conn>;
  /** player id -> nearWin keys already pushed to that player */
  near: Map<number, Set<string>>;
  /** players the computer plays for now (already told) */
  away: Set<number>;
  /** player id -> order rate window; kept across reconnects */
  windows: Map<number, OrderWindow>;
}

/** A positive integer from an environment value, or the fallback. */
export function positiveIntOr(value: string | undefined, fallback: number): number {
  if (value === undefined || !/^\d+$/.test(value.trim())) return fallback;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

const toDbStatus = (s: MatchStatus): DbStatus => (s === 'over' ? 'finished' : s);
const fromDbStatus = (s: DbStatus): MatchStatus => (s === 'finished' ? 'over' : s);

/** what a nation's victory event says about its allies */
function winnersAllies(match: Match): NationId[] {
  for (let i = match.state.events.length - 1; i >= 0; i--) {
    const e = match.state.events[i];
    if (e.type === 'victory') return e.allies;
  }
  return [];
}

export async function startServer(opts: ServerOptions): Promise<RunningServer> {
  const { db, stepMs } = opts;
  const now = opts.now ?? (() => Date.now());
  const helloMs = opts.helloMs ?? 10_000;
  const push: PushSender = opts.push ?? ((sub, payload) => sendPush(sub, payload));
  const maxWaiting = opts.maxWaiting ?? MAX_WAITING;
  const maxLive = opts.maxLive ?? MAX_LIVE;
  const accounts = new Accounts(db.raw, now), club = new Club(db.raw, now);
  const history = new History(db.raw, (account, code) => club.medalsFrom(account, code));
  const letters = new Letters(db.raw);
  /** player id -> when its latest letters were sent */
  const lettersSent = new Map<number, number[]>();
  const talks = new Talks(db.raw);
  const feedback = new FeedbackBox(db.raw);
  const talksSent = new Map<number, number[]>();
  const lives = new Map<string, Live>();
  const throttle = new Throttle();
  const pending = new Set<Promise<void>>();
  let closing = false;

  // ---- memberships ----

  /** what the membership of whoever leads a country gives there; nothing in a fair game */
  function setPerks(m: Match, p: Player): void {
    const nation = m.state.nations[p.nation], account = m.settings.fair ? null : accounts.accountOf(p.id);
    const gives = TIER_GIVES[account === null ? 'free' : club.tier(account).tier];
    if (gives === TIER_GIVES.free) delete nation.perks;
    else nation.perks = { queue: gives.queue, faster: gives.faster };
    setLook(m, p);
  }
  /** the colour and flag of a member's own, in fair games too; whoever had a colour first in a game keeps it */
  function setLook(m: Match, p: Player): void {
    const nation = m.state.nations[p.nation], account = accounts.accountOf(p.id);
    if (account === null || !TIER_GIVES[club.tier(account).tier].looks) return void delete nation.look;
    const { color, flag } = club.look(account), hex = color === undefined ? undefined : COUNTRY_COLORS[color];
    const taken = hex !== undefined && m.players.some((o) => o.id !== p.id && m.state.nations[o.nation]?.look?.color === hex);
    nation.look = { ...(hex !== undefined && !taken ? { color: hex } : {}), ...(flag ? { flag } : {}) };
  }
  /** after a membership has changed: in every game the account plays */
  function refreshPerks(account: number): void {
    for (const { id, code } of accounts.playersOf(account)) {
      const m = lives.get(code)?.match, p = m?.player(id);
      if (m && p && !m.oldMap) setPerks(m, p);
    }
  }
  /** the games of an account that take up room: not over, and its country still stands */
  function gamesOf(account: number): Match[] {
    return accounts.playersOf(account).flatMap(({ id, code }) => {
      const m = lives.get(code)?.match, p = m?.player(id);
      return m && p && m.status !== 'over' && m.state.nations[p.nation]?.alive ? [m] : [];
    });
  }
  /** why the account may not be in one more game, or have one more of its own; null when it may */
  function noRoom(account: number, own: boolean): string | null {
    const tier = club.tier(account).tier, gives = TIER_GIVES[tier], games = gamesOf(account);
    const ids = new Set(accounts.playersOf(account).map((p) => p.id)), mine = games.filter((m) => ids.has(m.creator)).length;
    const above = (has: number, limit: (t: Tier) => number | null): string => {
      const next = TIERS.slice(TIERS.indexOf(tier) + 1).find((t) => (limit(t) ?? Infinity) > has);
      return next ? ` ${TIER_NAME[next]} gives room for ${limit(next) ?? 'as many as you like'}.` : '';
    };
    if (gives.games !== null && games.length >= gives.games) return `You are in ${games.length} games, as many as you can be in at once.${above(games.length, (t) => TIER_GIVES[t].games)}`;
    if (own && gives.own !== null && mine >= gives.own) return `You have ${mine === 1 ? 'a game' : `${mine} games`} of your own going already.${above(mine, (t) => TIER_GIVES[t].own)}`;
    return null;
  }
  /** a game has ended: medals for whoever won, and for the best, and the result for everyone's history */
  function finish(m: Match, ended: number): void {
    if (m.oldMap || m.status !== 'over') return;
    const won = new Set<NationId>(m.state.winner === null ? [] : [m.state.winner, ...winnersAllies(m)]);
    const endings = m.players.map((p) => ({ account: accounts.accountOf(p.id), nation: p.nation, points: m.state.scores[p.nation]?.total ?? 0, alive: m.state.nations[p.nation]?.alive ?? false, won: won.has(p.nation) }));
    if (m.settings.open) club.finished(m.code, endings.flatMap(({ account, ...e }) => (account === null ? [] : [{ account, ...e }])));
    history.finish({ code: m.code, name: m.name, map: m.state.map ?? 'world', days: m.day, ended }, endings);
  }
  /** a game day is over: how the countries stand, and what the spies of silver and gold members have seen */
  function recordDay(m: Match): void {
    history.recordDay(m.code, m.day, m.state, m.players.map((p) => p.nation));
    for (const p of m.players) {
      const account = m.state.nations[p.nation]?.spies ? accounts.accountOf(p.id) : null;
      if (account !== null && TIER_GIVES[club.tier(account).tier].reports) history.saveReports(m.code, p.id, m.day, m.state, p.nation);
    }
  }
  /** player id -> the day it was last noted as playing, so that not every order asks the database */
  const notedDay = new Map<number, number>();
  function notePlay(m: Match, player: number): void {
    const day = Math.floor(now() / (24 * 3600 * 1000));
    if (m.status !== 'running' || notedDay.get(player) === day) return;
    notedDay.set(player, day);
    const account = accounts.accountOf(player);
    if (account !== null) club.played(account, m.code);
  }

  // ---- matches from the database ----

  const addLive = (match: Match): Live => {
    const live: Live = { match, timer: null, nextStepAt: 0, conns: new Map(), near: new Map(), away: new Set(), windows: new Map() };
    lives.set(match.code, live);
    return live;
  };

  for (const status of ['waiting', 'running', 'finished'] as const) {
    const { matches, skipped } = db.loadMatches(status);
    for (const code of skipped) console.error(`Match ${code} could not be loaded: its saved state is damaged`);
    for (const m of matches) {
      const old = isOldMap(m.state);
      if (!old) refreshFromWorld(m.state);
      const players = db.playersOf(m.code).map((p) => ({
        id: p.id, nation: p.nation, name: p.name, lastSeen: p.lastSeen, lastSeenTick: p.lastSeenTick ?? undefined,
      }));
      const match = new Match({ code: m.code, name: m.name, state: m.state, players, creator: m.creator, status: fromDbStatus(m.status), settings: m.settings });
      match.startsAt = m.startsAt ?? null;
      // a match from an older map is ended: it stays visible as ended, with the reason, and is never stepped
      if (old) match.closeAsOldMap();
      const live = addLive(match);
      if (!old) for (const p of match.players) setPerks(match, p);
      // the server may have stopped between the last step and the medals: everything is written only once
      finish(match, m.ended ?? now());
      if (match.status === 'over' && m.status !== 'finished') db.setStatus(m.code, 'finished', now());
      for (const p of match.players) if (match.isAway(p, now())) live.away.add(p.id);
      // no catch-up: the first step comes a whole step after the start
      if (match.status === 'running') schedule(live);
    }
  }

  // ---- the clock ----

  /** real ms per step; a function, since the matches from the database start their clocks above */
  function pace(live: Live): number {
    return live.match.settings.stepMs ?? stepMs;
  }

  function schedule(live: Live): void {
    const ms = pace(live);
    live.nextStepAt = now() + ms;
    live.timer = setTimeout(() => runStep(live), ms);
  }

  function begin(live: Live): void {
    live.match.start();
    db.setStatus(live.match.code, 'running');
    schedule(live);
    for (const conn of live.conns.values()) sendView(conn);
  }

  /** The server's own matches: those with players enough, or whose time has come, start; and one is always there to join. */
  function tendOwnMatches(): void {
    if (closing) return;
    const t = now();
    let waiting = 0, active = 0;
    for (const live of lives.values()) {
      const m = live.match;
      // one made before there were missions, events, levels that open day by day points for the leader's land, retreats and garrisons is played with them, as long as nobody has joined on the old terms
      if (m.own && m.status === 'waiting' && !m.oldMap && !m.players.length && !(m.state.rules.cards && m.state.rules.levelDays && m.state.rules.bounty && m.state.rules.retreat && m.state.rules.levy)) {
        const rules = { ...m.state.rules, cards: MATCH_RULES.cards, levelDays: MATCH_RULES.levelDays, bounty: MATCH_RULES.bounty, retreat: MATCH_RULES.retreat };
        m.state.rules = rules;
        if (!rules.levy) addGarrisons(m.state);
        db.saveState(m.code, m.state);
      }
      if (m.own && m.status === 'waiting' && !m.oldMap && (m.players.length >= OWN_STARTS_WITH || (m.startsAt !== null && t >= m.startsAt))) begin(live);
      if (m.status !== 'over') active++;
      if (m.own && m.status === 'waiting') waiting++;
    }
    if (!opts.ownMatch || waiting || active >= maxLive) return;
    const m = createOwnMatch(randomInt(2 ** 31), t);
    if (lives.has(m.code)) return; // the code is taken: the next round tries again
    db.createMatch({ code: m.code, name: m.name, creator: m.creator, status: 'waiting', state: m.state, created: t, papersFrom: 0, settings: m.settings });
    addLive(m);
  }
  const tend = (): void => {
    try {
      tendOwnMatches();
    } catch (e) {
      console.error('Tending the open match failed', e);
    }
  };

  function runStep(live: Live): void {
    live.timer = null;
    if (closing) return;
    const m = live.match;
    const t = now();
    // a player with the game open is present
    for (const id of live.conns.keys()) m.touch(id, t);

    let r;
    try {
      r = m.runStep(t);
    } catch (e) {
      console.error(`Match ${m.code}: step failed`, e);
      schedule(live);
      return;
    }
    for (const id of live.conns.keys()) m.touch(id, t);
    // the paper is made right after the step into a new day; it belongs to the day that just ended
    const paper = r.paper ? { ...r.paper, day: m.day - 1 } : null;

    try {
      db.transaction(() => {
        db.saveStep(m.code, m.state, r.events);
        if (paper) db.addPaper(m.code, paper);
        for (const id of live.conns.keys()) {
          const p = m.player(id);
          if (p) db.touch(id, p.lastSeen, p.lastSeenTick);
        }
        if (r.over) db.setStatus(m.code, 'finished', t);
      });
    } catch (e) {
      console.error(`Match ${m.code}: saving the step failed`, e);
    }

    try {
      // memberships run out, and new ones are bought: looked at once a game day
      if (paper) for (const p of m.players) setPerks(m, p);
      if (paper) db.transaction(() => recordDay(m));
      if (r.over) db.transaction(() => finish(m, t));
      for (const conn of live.conns.values()) {
        try {
          sendView(conn);
          if (paper) send(conn.ws, { t: 'paper', paper });
          if (r.over) sendOver(conn);
        } catch (e) {
          console.error(`Match ${m.code}: sending to player ${conn.playerId} failed`, e);
        }
      }
      notify(live, r.events, t, r.over);
    } catch (e) {
      console.error(`Match ${m.code}: after the step`, e);
    } finally {
      // whatever went wrong above, the clock keeps going
      if (r.over) live.nextStepAt = 0;
      else if (!closing && lives.get(m.code) === live) schedule(live);
    }
  }

  // ---- push notices ----

  function notify(live: Live, events: Parameters<typeof noticesFor>[1], t: number, over: boolean): void {
    const m = live.match;
    for (const stored of db.playersOf(m.code)) {
      try {
        notifyPlayer(live, stored, events, t, over);
      } catch (e) {
        console.error(`Match ${m.code}: notices for player ${stored.id} failed`, e);
      }
    }
  }

  function notifyPlayer(live: Live, stored: StoredPlayer, events: Parameters<typeof noticesFor>[1], t: number, over: boolean): void {
    const m = live.match;
    const p = m.player(stored.id);
    if (!p) return;
    let turnedAway = false;
    if (m.isAway(p, t)) {
      if (!live.away.has(p.id)) {
        live.away.add(p.id);
        turnedAway = true;
      }
    } else live.away.delete(p.id);

    if (live.conns.has(p.id) || !stored.push) return;
    const near = live.near.get(p.id) ?? new Set<string>();
    const notices: Notice[] = noticesFor(m.state, events, p.nation, near);
    if (over) {
      const ended = endedNotice(m.state, events);
      if (ended) notices.push(ended);
    }
    if (turnedAway) notices.push({ kind: 'takenOver', text: TAKEN_OVER });
    for (const n of notices) {
      if (!throttle.allow(p.id, n.kind, t)) continue;
      if (n.kind === 'nearWin') {
        for (const k of nearWinKeys(m.state)) near.add(k);
        live.near.set(p.id, near);
      }
      sendNotice(p.id, stored.push, { text: n.text, url: '/match/' + m.code });
    }
  }

  function sendNotice(playerId: number, subscription: string, payload: { text: string; url: string }): void {
    let sending: Promise<PushResult>;
    try {
      sending = push(subscription, payload);
    } catch (e) {
      sending = Promise.reject(e);
    }
    const job = Promise.resolve(sending)
      .then((result) => {
        if (result === 'gone') db.setPush(playerId, null);
        else if (result === 'error') console.warn(`Push to player ${playerId} failed`);
      })
      .catch((e) => console.warn(`Push to player ${playerId} failed`, e))
      .finally(() => pending.delete(job));
    pending.add(job);
  }

  // ---- WebSocket ----

  function send(ws: WebSocket, msg: ServerMessage): void {
    sendMessage(ws, msg);
  }

  function connPlayer(conn: Conn): Player | undefined {
    return conn.live && conn.playerId !== null ? conn.live.match.player(conn.playerId) : undefined;
  }

  function sendView(conn: Conn): void {
    if (conn.viewTimer) clearTimeout(conn.viewTimer);
    conn.viewTimer = null;
    conn.lastViewAt = Date.now();
    const live = conn.live;
    const p = connPlayer(conn);
    if (!live || !p) return;
    // a match from an older map has no view: this map cannot show it
    if (live.match.oldMap) return;
    const state = live.match.state;
    send(conn.ws, {
      t: 'view',
      view: compactView(viewFor(state, p.nation)),
      clock: { tick: state.tick, nextStepAt: live.nextStepAt, stepMs: pace(live), lastDay: state.rules.lastDay ?? 0 },
    });
  }

  /** a view after an order: at once, or once VIEW_GAP_MS has passed since the last one, with the state then */
  function viewSoon(conn: Conn): void {
    if (conn.viewTimer) return; // one is coming and will carry the newest state
    const wait = conn.lastViewAt + VIEW_GAP_MS - Date.now();
    if (wait <= 0) return sendView(conn);
    conn.viewTimer = setTimeout(() => {
      conn.viewTimer = null;
      try {
        sendView(conn);
      } catch (e) {
        console.error('Sending a view failed', e);
      }
    }, wait);
  }

  function sendOver(conn: Conn): void {
    if (!conn.live) return;
    send(conn.ws, { t: 'over', winner: conn.live.match.state.winner, allies: winnersAllies(conn.live.match) });
  }

  function onHello(conn: Conn, key: string): void {
    if (conn.playerId !== null) return;
    const stored = db.playerByKeyHash(hashKey(key));
    const live = stored ? lives.get(stored.code) : undefined;
    const p = stored && live ? live.match.player(stored.id) : undefined;
    if (!stored || !live || !p) {
      if (!stored && db.isGoneKey(hashKey(key))) {
        conn.ws.close(CLOSE_GONE, 'The match has been removed.');
        return;
      }
      send(conn.ws, { t: 'error', message: UNKNOWN_KEY });
      conn.ws.close(CLOSE_UNKNOWN, 'Unknown key.');
      return;
    }
    if (conn.helloTimer) clearTimeout(conn.helloTimer);
    conn.helloTimer = null;

    const old = live.conns.get(p.id);
    if (old && old !== conn) {
      live.conns.delete(p.id);
      // the old socket speaks for nobody any more
      old.live = null;
      old.playerId = null;
      old.ws.close(CLOSE_REPLACED, OTHER_DEVICE);
    }
    conn.live = live;
    conn.playerId = p.id;
    live.conns.set(p.id, conn);

    const m = live.match;
    // the summary first: touch() moves the last-seen tick
    const summary = m.oldMap ? { since: p.lastSeenTick, events: [] } : m.awaySummary(p, db.eventsSince(m.code, p.lastSeenTick - 1));
    const t = now();
    m.touch(p.id, t);
    db.touch(p.id, t, p.lastSeenTick);
    live.away.delete(p.id);

    send(conn.ws, { t: 'welcome', match: m.info(p.id), nation: p.nation, away: summary.events.length > 0 ? summary : null });
    sendView(conn);
    if (m.day >= 1 && !m.oldMap) {
      const paper = db.paper(m.code, m.day - 1);
      if (paper) send(conn.ws, { t: 'paper', paper });
    }
    if (!m.oldMap) sendLetters(conn), sendTalks(conn);
    if (m.status === 'over') sendOver(conn);
  }

  // ---- letters ----

  /** the letter as `reader` may see it; null when a player in it is no longer in the game */
  function letterFor(m: Match, l: StoredLetter, reader: number): Letter | null {
    const from = m.player(l.sender), to = m.player(l.receiver);
    return from && to ? { id: l.id, from: from.nation, to: to.nation, text: l.text, at: l.at, ...(l.receiver === reader ? { read: l.opened } : {}) } : null;
  }

  function sendLetters(conn: Conn): void {
    const m = conn.live?.match, id = conn.playerId;
    if (!m || id === null) return;
    send(conn.ws, {
      t: 'letters',
      letters: letters.of(id).flatMap((l) => letterFor(m, l, id) ?? []),
      blocked: letters.blocked(id).flatMap((b) => m.player(b)?.nation ?? []),
    });
  }

  // ---- what allies say to each other all together ----

  function talkFor(m: Match, l: StoredTalk, reader: number, opened: boolean | null): TalkLetter | null {
    const from = m.player(l.sender), to = l.readers.flatMap((r) => m.player(r)?.nation ?? []);
    return from && to.length ? { id: l.id, from: from.nation, to, text: l.text, at: l.at, ...(l.sign ? { sign: l.sign } : {}), ...(l.sender === reader || opened === null ? {} : { read: opened }) } : null;
  }

  function sendTalks(conn: Conn): void {
    const m = conn.live?.match, id = conn.playerId;
    if (m && id !== null) send(conn.ws, { t: 'talks', talks: talks.of(id).flatMap(({ talk, opened }) => talkFor(m, talk, id, opened) ?? []) });
  }

  /** tells the one who said it and those who heard it, where they have the game open */
  function tellTalk(live: Live, l: StoredTalk): Set<number> {
    const told = new Set<number>();
    for (const id of [l.sender, ...talks.heardBy(l.id)]) {
      const there = live.conns.get(id), talk = there && talkFor(live.match, l, id, talks.hasOpened(l.id, id));
      if (there && talk) send(there.ws, { t: 'talk', talk }), told.add(id);
    }
    return told;
  }

  function onTalk(conn: Conn, live: Live, p: Player, msg: Extract<ClientMessage, { t: 'talk' }>): void {
    const m = live.match, t = now(), refuse = (message: string) => send(conn.ws, { t: 'error', message });
    const readers = m.players.filter((o) => o.id !== p.id && msg.to.includes(o.nation)), circle = [p, ...readers];
    const alive = (o: Player) => m.state.nations[o.nation]?.alive === true;
    // everyone in it must be everyone's ally at this moment: nothing reaches one who has just left
    if (!readers.length || readers.length !== msg.to.length || !circle.every(alive) || circle.some((a, i) => circle.slice(i + 1).some((b) => relationOf(m.state, a.nation, b.nation) !== 'alliance'))) return refuse(ALLIES_CHANGED);
    if (msg.sign && !m.state.provinces[msg.sign.province]) return refuse('There is no such province.');
    const sent = (talksSent.get(p.id) ?? []).filter((at) => t - at < LETTER_WINDOW_MS);
    if (sent.length >= TALKS_PER_WINDOW) return refuse('You have written a lot. Wait a few minutes.');
    talksSent.set(p.id, [...sent, t]);
    const deaf = readers.filter((o) => letters.blocked(o.id).includes(p.id)).map((o) => o.id);
    // one sign of each player in a province: a new one takes the old one's place
    const old = msg.sign ? talks.takeDown(p.id, { province: msg.sign.province }) : [];
    const said = talks.add(m.code, p.id, readers.map((o) => o.id), deaf, msg.text, t, msg.sign && { ...msg.sign, until: m.state.tick + STEPS_PER_DAY });
    for (const l of old) tellTalk(live, l);
    const told = tellTalk(live, said), stored = db.playersOf(m.code);
    for (const o of readers) {
      if (told.has(o.id) || deaf.includes(o.id)) continue;
      const push = stored.find((s) => s.id === o.id)?.push;
      if (push && throttle.allow(o.id, 'letter', t)) sendNotice(o.id, push, { text: `New message from ${theNation(m.state.nations[p.nation].name)} in your ${m.state.rules.teams ? 'team' : 'alliance'}`, url: '/match/' + m.code });
    }
  }

  /** who plays what has changed: whoever has the game open is told, letters and all */
  function tellPlayers(live: Live): void {
    const players = live.match.roster();
    for (const conn of live.conns.values()) {
      send(conn.ws, { t: 'players', players });
      sendLetters(conn);
      sendTalks(conn);
    }
  }

  function onLetter(conn: Conn, live: Live, p: Player, to: readonly NationId[], text: string): void {
    const m = live.match, t = now();
    const sent = (lettersSent.get(p.id) ?? []).filter((at) => t - at < LETTER_WINDOW_MS);
    const receivers = m.players.filter((o) => o.id !== p.id && to.includes(o.nation));
    if (!receivers.length) return send(conn.ws, { t: 'error', message: 'No player leads that country.' });
    if (sent.length + receivers.length > LETTERS_PER_WINDOW) return send(conn.ws, { t: 'error', message: 'You have written many letters. Wait a few minutes.' });
    lettersSent.set(p.id, [...sent, ...receivers.map(() => t)]);
    for (const o of receivers) {
      const { letter, hidden } = letters.add(m.code, p.id, o.id, text, t);
      const mine = letterFor(m, letter, p.id), theirs = letterFor(m, letter, o.id);
      if (mine) send(conn.ws, { t: 'letter', letter: mine });
      if (hidden || !theirs) continue;
      const there = live.conns.get(o.id);
      if (there) send(there.ws, { t: 'letter', letter: theirs });
      else {
        const stored = db.playersOf(m.code).find((s) => s.id === o.id);
        // only who wrote, never what: the notice passes through others
        if (stored?.push && throttle.allow(o.id, 'letter', t)) sendNotice(o.id, stored.push, { text: `New letter from ${theNation(m.state.nations[p.nation].name)}`, url: '/match/' + m.code });
      }
    }
  }

  function onMessage(conn: Conn, msg: ClientMessage): void {
    if (msg.t === 'hello') return onHello(conn, msg.key);
    const live = conn.live;
    const p = connPlayer(conn);
    if (!live || !p) return; // nothing before hello
    switch (msg.t) {
      case 'order': {
        // the games are saved already: an order taken now would be lost, so it is left unanswered and the page says so
        if (closing) return;
        const t = now();
        let w = live.windows.get(p.id);
        if (!w || t - w.start >= 1000) {
          w = { start: t, orders: 0 };
          live.windows.set(p.id, w);
        }
        w.orders++;
        if (w.orders > MAX_ORDERS_PER_SECOND) {
          send(conn.ws, { t: 'result', id: msg.id, result: { ok: false, reason: TOO_MANY } });
          return;
        }
        const result = live.match.submit(p.id, msg.order, t);
        send(conn.ws, { t: 'result', id: msg.id, result });
        viewSoon(conn);
        if (result.ok) notePlay(live.match, p.id);
        return;
      }
      case 'paper': {
        const paper = db.paper(live.match.code, msg.day);
        if (paper) send(conn.ws, { t: 'paper', paper });
        else send(conn.ws, { t: 'error', message: 'There is no paper for that day.' });
        return;
      }
      case 'letter':
        return onLetter(conn, live, p, msg.to, msg.text);
      case 'opened': {
        const other = live.match.players.find((o) => o.nation === msg.from);
        if (other) letters.open(p.id, other.id);
        return;
      }
      case 'block': {
        const other = live.match.players.find((o) => o.nation === msg.nation);
        if (!other || other.id === p.id) return;
        letters.block(live.match.code, p.id, other.id, msg.on);
        return sendLetters(conn);
      }
      case 'report':
        if (letters.report(p.id, msg.letter, now())) console.warn(`Match ${live.match.code}: letter ${msg.letter} was reported`);
        return;
      case 'talk':
        return onTalk(conn, live, p, msg);
      case 'talkOpened':
        return talks.open(p.id, msg.ids);
      case 'talkReport':
        if (talks.report(p.id, msg.id, now())) console.warn(`Match ${live.match.code}: message ${msg.id} among allies was reported`);
        return;
      case 'takeDown':
        for (const l of talks.takeDown(p.id, { id: msg.id })) tellTalk(live, l);
        return;
      case 'ping':
        return;
    }
  }

  // ---- HTTP ----

  const addresses = new Map<string, AddressCount>();

  function senderAddress(req: IncomingMessage): string {
    if (opts.trustProxy) {
      const fwd = req.headers['x-forwarded-for'];
      const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
      if (first) return first;
    }
    return req.socket.remoteAddress ?? 'unknown';
  }

  /** counts one request of this kind for the sender; false when over the hourly limit */
  function allowRequest(req: IncomingMessage, kind: Kind): boolean {
    const t = now();
    const address = senderAddress(req);
    let c = addresses.get(address);
    if (c && t - c.start >= RATE_WINDOW_MS) {
      addresses.delete(address);
      c = undefined;
    }
    if (!c) {
      if (addresses.size >= MAX_ADDRESSES) {
        for (const [a, old] of addresses) if (t - old.start >= RATE_WINDOW_MS) addresses.delete(a);
        // still full: forget the oldest
        for (const a of addresses.keys()) {
          if (addresses.size < MAX_ADDRESSES) break;
          addresses.delete(a);
        }
      }
      c = { start: t, creates: 0, joins: 0, logins: 0, accounts: 0, resets: 0, feedback: 0 };
      addresses.set(address, c);
    }
    c[kind]++;
    return c[kind] <= LIMITS[kind];
  }

  const cookieName = opts.trustProxy ? `__Host-${SESSION_COOKIE}` : SESSION_COOKIE;

  function sessionToken(req: IncomingMessage): string | null {
    for (const part of (req.headers.cookie ?? '').split(';')) {
      const at = part.indexOf('=');
      if (at > 0 && part.slice(0, at).trim() === cookieName) return part.slice(at + 1).trim();
    }
    return null;
  }

  /** the session goes in a cookie no script can read, sent only from this site and, behind the proxy, only over https */
  function setSession(res: ServerResponse, token: string | null): void {
    res.setHeader('set-cookie', `${cookieName}=${token ?? ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? 90 * 24 * 3600 : 0}${opts.trustProxy ? '; Secure' : ''}`);
  }

  /** a request that changes something must come from this site's own pages */
  function ownPage(req: IncomingMessage): boolean {
    const { origin, host } = req.headers;
    if (origin === undefined) return true; // not a browser
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  const FAILED = Symbol('failed');

  function json(res: ServerResponse, status: number, body: unknown, close = false): void {
    if (res.headersSent) return;
    const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
    if (close) headers.connection = 'close';
    res.writeHead(status, headers);
    res.end(JSON.stringify(body));
  }

  const tooLarge = (res: ServerResponse): void => json(res, 413, { error: 'The request is too large.' }, true);

  /** the request body as a JSON object; on any problem the answer is sent and FAILED returned */
  function readJson(req: IncomingMessage, res: ServerResponse): Promise<Record<string, unknown> | typeof FAILED> {
    if (Number(req.headers['content-length'] ?? 0) > MAX_BODY) {
      tooLarge(res);
      return Promise.resolve(FAILED);
    }
    return new Promise((done) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let finished = false;
      const onData = (chunk: Buffer): void => {
        if (finished) return;
        size += chunk.length;
        if (size > MAX_BODY) {
          // stop reading: nothing more is buffered, and the connection goes once the answer is out
          finished = true;
          req.off('data', onData);
          req.pause();
          res.once('finish', () => req.destroy());
          tooLarge(res);
          done(FAILED);
          return;
        }
        chunks.push(chunk);
      };
      req.on('data', onData);
      req.on('error', () => {
        if (!finished) {
          finished = true;
          done(FAILED);
        }
      });
      req.on('end', () => {
        if (finished) return;
        finished = true;
        const text = Buffer.concat(chunks).toString('utf8');
        if (text.trim() === '') return done({});
        try {
          const body: unknown = JSON.parse(text);
          if (typeof body === 'object' && body !== null && !Array.isArray(body)) return done(body as Record<string, unknown>);
        } catch {
          // falls through to the 400
        }
        json(res, 400, { error: 'Invalid request.' });
        done(FAILED);
      });
    });
  }

  /** the player behind the x-player-key header, looked up only by the key's hash */
  function playerByHeader(req: IncomingMessage): { stored: StoredPlayer; live: Live; player: Player } | null {
    const key = req.headers['x-player-key'];
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) return null;
    const stored = db.playerByKeyHash(hashKey(key));
    const live = stored ? lives.get(stored.code) : undefined;
    const player = stored && live ? live.match.player(stored.id) : undefined;
    return stored && live && player ? { stored, live, player } : null;
  }

  /** who is playing: the account's name, or on a server without accounts the name in the request */
  function playerName(req: IncomingMessage, body: Record<string, unknown>): { account: Account | null; name: string } | null {
    if (!opts.needAccount) return { account: null, name: body.playerName as string };
    const account = accounts.bySession(sessionToken(req));
    return account && { account, name: account.name };
  }

  /** cuts the lines of players whose keys no longer count */
  function hangUp(players: readonly number[]): void {
    for (const live of lives.values())
      for (const id of players) live.conns.get(id)?.ws.close(CLOSE_UNKNOWN, 'Unknown key.');
  }

  /** the account as its own page shows it */
  const meOf = (a: Account) => ({ name: a.name, email: a.email, ...club.standing(a.id) });

  async function accountRoute(req: IncomingMessage, res: ServerResponse, action: string, code?: string): Promise<void> {
    const token = sessionToken(req);
    if (req.method === 'GET') {
      const a = accounts.bySession(token);
      if (action === '') return json(res, 200, { account: a && meOf(a), mail: !!opts.mail });
      if (action === 'matches') {
        if (!a) return json(res, 401, { error: SIGN_IN });
        const mine = accounts.playersOf(a.id).flatMap((p) => { const live = lives.get(p.code); return live ? [matchInfo(live, p.id)] : []; });
        return json(res, 200, { matches: mine });
      }
      if (action === 'history') {
        if (!a) return json(res, 401, { error: SIGN_IN });
        if (code === undefined) return json(res, 200, { games: history.games(a.id) });
        if (!TIER_GIVES[club.tier(a.id).tier].curves) return json(res, 403, { error: 'Bronze or better shows a game day by day.' });
        const curves = history.curves(a.id, code);
        return curves ? json(res, 200, { curves }) : json(res, 404, { error: 'You were not in that game.' });
      }
      return json(res, 404, { error: 'Not found.' });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Wrong method.' });
    const kind: Kind | null = action === 'create' ? 'accounts' : action === 'login' || action === 'reset' || action === 'remove' ? 'logins' : action === 'forgot' ? 'resets' : null;
    if (kind && !allowRequest(req, kind)) return json(res, 429, { error: TOO_MANY_TRIES });
    const body = await readJson(req, res);
    if (body === FAILED) return;
    if (action === 'create' || action === 'login') {
      const r = action === 'create' ? await accounts.create(body.name, body.email, body.password) : await accounts.logIn(body.email, body.password);
      if (!r.ok) return json(res, r.status, { error: r.reason });
      if (action === 'create') club.invitedBy(r.account.id, body.invite);
      setSession(res, r.token);
      return json(res, 200, { account: meOf(r.account) });
    }
    if (action === 'tier') {
      const a = accounts.bySession(token);
      if (!a) return json(res, 401, { error: SIGN_IN });
      if (!isEarned(body.tier)) return json(res, 400, { error: 'Invalid request.' });
      const why = club.buy(a.id, body.tier);
      if (why) return json(res, 400, { error: why });
      refreshPerks(a.id);
      return json(res, 200, { account: meOf(a) });
    }
    if (action === 'look') {
      const a = accounts.bySession(token);
      if (!a) return json(res, 401, { error: SIGN_IN });
      if (!TIER_GIVES[club.tier(a.id).tier].looks) return json(res, 403, { error: 'A colour and a flag of your own come with Silver and Gold.' });
      const look = readLook(body.look);
      if (!look) return json(res, 400, { error: 'Invalid request.' });
      club.setLook(a.id, look);
      refreshPerks(a.id);
      return json(res, 200, { account: meOf(a) });
    }
    if (action === 'logout') {
      accounts.logOut(token);
      setSession(res, null);
      return json(res, 200, { ok: true });
    }
    if (action === 'forgot') {
      if (!opts.mail || !opts.siteUrl) return json(res, 503, { error: 'New passwords cannot be sent by email yet.' });
      const r = accounts.resetFor(body.email);
      // the same answer whether or not the address is known, and without waiting for the mail
      if (r) {
        const text = `Someone asked for a new password for your Frontlinje account.\n\nChoose a new one here within an hour:\n${opts.siteUrl}/account#reset=${r.token}\n\nIf it was not you, do nothing: your password stays as it is.`;
        const job = opts.mail(r.email, 'A new password for Frontlinje', text).then(() => undefined, () => undefined).finally(() => pending.delete(job));
        pending.add(job);
      }
      return json(res, 200, { ok: true });
    }
    if (action === 'reset') {
      const r = await accounts.reset(body.token, body.password);
      if (!r.ok) return json(res, r.status, { error: r.reason });
      hangUp(r.players);
      setSession(res, r.token);
      return json(res, 200, { account: meOf(r.account) });
    }
    if (action === 'remove') {
      const a = accounts.bySession(token);
      if (!a) return json(res, 401, { error: SIGN_IN });
      const r = await accounts.remove(a, body.password);
      if (!r.ok) return json(res, r.status, { error: r.reason });
      forgetAccount(a.id, r.players);
      setSession(res, null);
      return json(res, 200, { ok: true });
    }
    json(res, 404, { error: 'Not found.' });
  }

  /** what players tell us: anyone may write, only the owner's password reads and deletes */
  async function feedbackRoute(req: IncomingMessage, res: ServerResponse, action: string | undefined): Promise<void> {
    if (req.method !== 'POST') return json(res, 405, { error: 'Wrong method.' });
    if (!allowRequest(req, action ? 'logins' : 'feedback')) return json(res, 429, { error: TOO_MANY_TRIES });
    const body = await readJson(req, res);
    if (body === FAILED) return;
    if (!action) {
      const f = cleanFeedback(body);
      if (!f) return json(res, 400, { error: `Write something, at most ${FEEDBACK_MAX} characters.` });
      const id = feedback.add(f, accounts.bySession(sessionToken(req))?.id ?? null, req.headers['user-agent'], now());
      console.log(`Feedback ${id} was written`);
      return json(res, 200, { ok: true });
    }
    if (!opts.ownerKey || opts.ownerKey.length < OWNER_KEY_MIN) return json(res, 503, { error: 'This page has not been switched on yet.' });
    if (!ownerKeyOk(opts.ownerKey, body.key)) return json(res, 403, { error: 'Wrong password.' });
    if (action === 'read') return json(res, 200, { messages: feedback.list() });
    return typeof body.id === 'number' && Number.isSafeInteger(body.id) && feedback.remove(body.id) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'That message is gone already.' });
  }

  /** what is left of an account when its own rows are gone */
  function forgetAccount(id: number, players: number[]): void {
    club.forget(id);
    feedback.forget(id);
    history.forget(id);
    letters.forget(players);
    talks.forget(players);
    for (const live of lives.values()) for (const p of live.match.players) if (players.includes(p.id)) p.name = 'Former player';
    hangUp(players);
  }

  /** when a warning last failed, by account */
  const failedWarnings = new Map<number, number>();
  let tidying = false;
  async function tidyAccounts(): Promise<{ warned: number; removed: number }> {
    const done = { warned: 0, removed: 0 };
    if (tidying) return done;
    tidying = true;
    try {
      const member = (id: number): boolean => club.tier(id).tier !== 'free';
      for (const id of accounts.toRemove()) {
        if (member(id)) continue;
        forgetAccount(id, accounts.erase(id));
        done.removed++;
      }
      // without mail nobody is warned, and so nobody is removed
      if (!opts.mail || !opts.siteUrl) return done;
      const due = accounts.toWarn().filter((a) => !member(a.id) && now() - (failedWarnings.get(a.id) ?? -Infinity) >= WARN_AGAIN_MS);
      for (const a of due.slice(0, WARNINGS_AT_ONCE)) {
        if (closing) break;
        const text = `Hello ${a.name},\n\nYou have not used your Frontlinje account for almost two years. In a month we will delete it, with your medals and results.\n\nTo keep it, just log in:\n${opts.siteUrl}/account\n\nIf you do not want it any more, you need not do anything.`;
        const ok = await opts.mail(a.email, 'Your Frontlinje account will be deleted', text).catch(() => false);
        if (closing) break;
        if (ok) {
          accounts.setWarned(a);
          failedWarnings.delete(a.id);
          done.warned++;
        } else failedWarnings.set(a.id, now());
      }
      return done;
    } finally {
      tidying = false;
    }
  }

  function matchInfo(live: Live, viewer: number | null): unknown {
    const m = live.match;
    const you = viewer === null ? undefined : m.player(viewer);
    return {
      ...m.info(viewer), taken: m.players.map((p) => p.nation), day: m.day, dayMs: pace(live) * STEPS_PER_DAY,
      ...(you ? { you: { nation: you.nation, points: m.state.scores[you.nation]?.total ?? 0, alive: m.state.nations[you.nation]?.alive ?? false, ...(m.status === 'running' ? { news: newsFor(m.state, you.nation, pace(live), live.nextStepAt - now()) } : {}) } } : {}),
    };
  }

  /** the matches anyone may see: those one can still join first, the newest first among them */
  function openMatches(): OpenMatch[] {
    const out: OpenMatch[] = [];
    for (const live of lives.values()) {
      const m = live.match;
      if (!m.settings.open || m.oldMap || m.status === 'over') continue;
      out.push({ code: m.code, name: m.name, status: m.status, players: m.players.length, maxPlayers: m.settings.maxPlayers, map: m.state.map ?? 'world', day: m.day, dayMs: pace(live) * STEPS_PER_DAY, joinable: m.joinable, ...(m.state.rules.teams ? { teams: m.state.rules.teams } : {}), ...(m.settings.fair ? { fair: true as const } : {}) });
    }
    return out.reverse().sort((a, b) => Number(b.joinable) - Number(a.joinable)).slice(0, LISTED_MAX);
  }

  /** stores a player that just joined in memory; on failure the join is undone */
  function storeNewPlayer(m: Match, p: Player, key: string, t: number, extra: () => void): void {
    const tempId = p.id;
    try {
      db.transaction(() => {
        // the database id is the player's id from now on
        p.id = db.addPlayer({ code: m.code, nation: p.nation, name: p.name, keyHash: hashKey(key), lastSeen: t, lastSeenTick: p.lastSeenTick, push: null });
        extra();
      });
    } catch (e) {
      p.id = tempId;
      m.undoJoin(p);
      throw e;
    }
  }

  /** the account takes its place as this player, with what its membership gives */
  function enterGame(m: Match, p: Player, account: Account): void {
    accounts.setPlayer(p.id, account.id);
    club.joinedGame(account.id);
    setPerks(m, p);
  }

  async function createRoute(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!allowRequest(req, 'creates')) return json(res, 429, { error: TOO_MANY_TRIES });
    const body = await readJson(req, res);
    if (body === FAILED) return;
    const who = playerName(req, body);
    if (!who) return json(res, 401, { error: SIGN_IN });
    const full = who.account && noRoom(who.account.id, true);
    if (full) return json(res, 403, { error: full });
    const chosen = readSettings(body);
    if (!chosen.ok) return json(res, 400, { error: chosen.reason });
    let waiting = 0;
    let running = 0;
    for (const l of lives.values()) {
      if (l.match.status === 'waiting') waiting++;
      else if (l.match.status === 'running') running++;
    }
    if (waiting + running >= maxLive) return json(res, 429, { error: SERVER_FULL });
    if (waiting >= maxWaiting) return json(res, 429, { error: TOO_MANY_WAITING });
    for (let attempt = 0; attempt < 5; attempt++) {
      const t = now();
      const r = createMatch(body.name as string, who.name, body.nation as NationId, randomInt(2 ** 31), t, chosen.settings);
      if (!r.ok) return json(res, 400, { error: r.reason });
      const m = r.match;
      if (lives.has(m.code)) continue; // the code is taken: try another
      const key = newKey();
      try {
        storeNewPlayer(m, r.player, key, t, () => {
          m.creator = r.player.id;
          if (who.account) enterGame(m, r.player, who.account);
          db.createMatch({ code: m.code, name: m.name, creator: m.creator, status: 'waiting', state: m.state, created: t, papersFrom: 0, settings: m.settings });
        });
      } catch (e) {
        if (e instanceof Error && /UNIQUE|PRIMARY KEY/i.test(e.message)) continue;
        throw e;
      }
      addLive(m);
      return json(res, 200, { code: m.code, key });
    }
    console.error('Could not find a free match code in 5 attempts');
    json(res, 500, { error: 'Could not create the match. Try again.' });
  }

  async function matchRoute(req: IncomingMessage, res: ServerResponse, code: string, action: string | undefined): Promise<void> {
    const live = lives.get(code);
    if (!live) return json(res, 404, { error: 'No such match.' });
    const m = live.match;

    if (action === undefined) {
      if (req.method !== 'GET') return json(res, 405, { error: 'Wrong method.' });
      const who = playerByHeader(req);
      return json(res, 200, matchInfo(live, who && who.live === live ? who.player.id : null));
    }
    if (action === 'reports') {
      const who = req.method === 'GET' ? playerByHeader(req) : null;
      if (!who || who.live !== live) return json(res, 401, { error: UNKNOWN_KEY });
      return json(res, 200, { reports: history.reports(who.player.id) });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Wrong method.' });
    if ((action === 'join' || action === 'rejoin') && !allowRequest(req, 'joins')) return json(res, 429, { error: TOO_MANY_TRIES });
    const body = await readJson(req, res);
    if (body === FAILED) return;
    const t = now();

    if (action === 'join') {
      const who = playerName(req, body);
      if (!who) return json(res, 401, { error: SIGN_IN });
      if (who.account && accounts.playerIn(who.account.id, code) !== null) return json(res, 400, { error: 'You are already in this match.' });
      const full = who.account && noRoom(who.account.id, false);
      if (full) return json(res, 403, { error: full });
      const r = m.join(who.name, body.nation as NationId, t, body.team as Team | undefined);
      if (!r.ok) return json(res, 400, { error: r.reason });
      const key = newKey(), first = m.own && m.status === 'waiting' && m.startsAt === null;
      storeNewPlayer(m, r.player, key, t, () => {
        if (who.account) enterGame(m, r.player, who.account);
        db.saveState(m.code, m.state);
        if (first) db.setStartsAt(m.code, t + OWN_STARTS_AFTER_MS);
      });
      if (first) m.startsAt = t + OWN_STARTS_AFTER_MS;
      tellPlayers(live);
      tend();
      return json(res, 200, { key });
    }

    // a key for one more browser of the account that plays here
    if (action === 'enter') {
      const a = accounts.bySession(sessionToken(req)), id = a && accounts.playerIn(a.id, code);
      if (!a) return json(res, 401, { error: SIGN_IN });
      if (id === null) return json(res, 403, { error: 'You are not in this match.' });
      const key = newKey();
      accounts.addKey(id, hashKey(key));
      return json(res, 200, { key });
    }

    const who = playerByHeader(req);
    if (!who) return json(res, 401, { error: UNKNOWN_KEY });
    if (who.live !== live) return json(res, 403, { error: 'You are not in this match.' });

    if (action === 'start') {
      if (m.creator !== who.player.id) return json(res, 403, { error: 'Only the one who created the match can start it.' });
      if (m.status !== 'waiting') return json(res, 400, { error: 'The match has already started.' });
      if (m.state.rules.teams && m.players.length < playersToStart(m.settings.open, m.state.rules.teams)) return json(res, 400, { error: TEAMS_NOT_FULL });
      if (m.players.length < playersToStart(m.settings.open)) return json(res, 400, { error: TOO_FEW_PLAYERS });
      begin(live);
      return json(res, 200, { ok: true });
    }

    // rejoin
    delete m.state.nations[who.player.nation]?.perks;
    delete m.state.nations[who.player.nation]?.look;
    const r = m.rejoin(who.player.id, body.nation as NationId, t);
    if (!r.ok) return json(res, 400, { error: r.reason });
    setPerks(m, r.player);
    db.transaction(() => {
      db.setNation(who.player.id, r.player.nation);
      db.touch(who.player.id, t, r.player.lastSeenTick);
      db.saveState(m.code, m.state);
    });
    const conn = live.conns.get(who.player.id);
    if (conn) sendView(conn);
    tellPlayers(live);
    return json(res, 200, { ok: true });
  }

  async function pushRoute(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readJson(req, res);
    if (body === FAILED) return;
    const who = playerByHeader(req);
    if (!who) return json(res, 401, { error: UNKNOWN_KEY });
    const s = body.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null | undefined;
    if (s === null) {
      db.setPush(who.player.id, null);
      return json(res, 200, { ok: true });
    }
    const valid =
      typeof s === 'object' && s !== undefined &&
      typeof s.endpoint === 'string' && s.endpoint.length <= 2048 && pushEndpointOk(s.endpoint) &&
      typeof s.keys === 'object' && s.keys !== null &&
      typeof s.keys.p256dh === 'string' && s.keys.p256dh.length <= 256 &&
      typeof s.keys.auth === 'string' && s.keys.auth.length <= 256;
    if (!valid) return json(res, 400, { error: 'Invalid subscription.' });
    db.setPush(who.player.id, JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys!.p256dh, auth: s.keys!.auth } }));
    return json(res, 200, { ok: true });
  }

  /** the app's own page, which says what it is to whoever only reads it: a chat that shows a shared link */
  function servePage(req: IncomingMessage, res: ServerResponse, index: string, pathname: string): void {
    let html: string;
    try {
      html = readFileSync(index, 'utf8');
    } catch {
      return json(res, 404, { error: 'Not found.' });
    }
    const live = lives.get(/^\/m\/([A-Za-z0-9]{1,16})\/?$/.exec(pathname)?.[1].toUpperCase() ?? ''), m = live?.match;
    const game = live && m && !m.oldMap ? { code: m.code, name: m.name, map: m.state.map ?? 'world', players: m.players.length, maxPlayers: m.settings.maxPlayers, speed: speedOf(pace(live) * STEPS_PER_DAY) } : null;
    const body = Buffer.from(pageFor(html, originOf(opts.siteUrl, req.headers.host, !!opts.trustProxy), game));
    res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': CONTENT_TYPES['.html'], 'content-length': String(body.length), 'cache-control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): void {
    const root = resolve(opts.staticDir!);
    const index = resolve(root, 'index.html');
    let file = index;
    try {
      const wanted = resolve(root, '.' + decodeURIComponent(pathname));
      if (wanted.startsWith(root + sep) && statSync(wanted).isFile()) file = wanted;
    } catch {
      // unknown, odd or outside the folder: the app's own page
    }
    if (file === index) return servePage(req, res, index, pathname);
    let size: number;
    try {
      size = statSync(file).size;
    } catch {
      return json(res, 404, { error: 'Not found.' });
    }
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'content-type': CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'content-length': String(size),
      'cache-control': 'public, max-age=3600',
    });
    if (req.method === 'HEAD') return void res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    if (path.startsWith('/api/') && req.method !== 'GET' && !ownPage(req)) return json(res, 403, { error: 'Not from this page.' });
    const hm = /^\/api\/account\/history\/([A-Za-z0-9]{1,16})$/.exec(path);
    if (hm) return accountRoute(req, res, 'history', hm[1].toUpperCase());
    const am = /^\/api\/account(?:\/([a-z]+))?$/.exec(path);
    if (am) return accountRoute(req, res, am[1] ?? '');
    const fm = /^\/api\/feedback(?:\/(read|remove))?$/.exec(path);
    if (fm) return feedbackRoute(req, res, fm[1]);
    if (path === '/api/matches' && req.method === 'POST') return createRoute(req, res);
    if (path === '/api/matches' && req.method === 'GET') return json(res, 200, { matches: openMatches() });
    const mm = /^\/api\/matches\/([A-Za-z0-9]{1,16})(?:\/(join|start|rejoin|enter|reports))?$/.exec(path);
    if (mm) return matchRoute(req, res, mm[1].toUpperCase(), mm[2]);
    if (path === '/api/push-key' && req.method === 'GET') {
      return opts.pushKey ? json(res, 200, { key: opts.pushKey }) : json(res, 404, { error: 'Notices are switched off.' });
    }
    if (path === '/api/push' && req.method === 'POST') return pushRoute(req, res);
    if (!path.startsWith('/api/') && opts.staticDir && (req.method === 'GET' || req.method === 'HEAD')) return serveStatic(req, res, path);
    json(res, 404, { error: 'Not found.' });
  }

  const http = createServer((req, res) => {
    route(req, res).catch((e) => {
      console.error('Request failed', e);
      json(res, 500, { error: 'Server error.' });
    });
  });

  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_BODY });
  /** every open connection, for the silence check */
  const allConns = new Set<Conn>();
  const idleTimer = setInterval(() => {
    const t = now();
    for (const conn of allConns) if (t - conn.lastHeard > SILENT_MS) conn.ws.terminate();
    tend();
  }, opts.idleCheckMs ?? IDLE_CHECK_MS);
  idleTimer.unref();

  wss.on('connection', (ws) => {
    const t0 = now();
    const conn: Conn = { ws, live: null, playerId: null, helloTimer: null, lastHeard: t0, msgStart: t0, msgs: 0, lastViewAt: 0, viewTimer: null };
    allConns.add(conn);
    conn.helloTimer = setTimeout(() => ws.close(CLOSE_NO_HELLO, 'No greeting.'), helloMs);
    ws.on('message', (data, isBinary) => {
      const t = now();
      conn.lastHeard = t;
      if (t - conn.msgStart >= 1000) {
        conn.msgStart = t;
        conn.msgs = 0;
      }
      if (++conn.msgs > MAX_MESSAGES_PER_SECOND) {
        if (conn.msgs === MAX_MESSAGES_PER_SECOND + 1) ws.close(CLOSE_POLICY, 'Too many messages.');
        return;
      }
      if (isBinary) return;
      const msg = parseClientMessage(data.toString());
      if (!msg) return; // junk is ignored
      try {
        onMessage(conn, msg);
      } catch (e) {
        console.error('Message failed', e);
      }
    });
    ws.on('close', () => {
      allConns.delete(conn);
      if (conn.helloTimer) clearTimeout(conn.helloTimer);
      if (conn.viewTimer) clearTimeout(conn.viewTimer);
      conn.viewTimer = null;
      const live = conn.live;
      if (!live || conn.playerId === null || live.conns.get(conn.playerId) !== conn) return;
      live.conns.delete(conn.playerId);
      // present until now: away time counts from here
      const p = live.match.player(conn.playerId);
      if (p && !closing) {
        live.match.touch(p.id, now());
        try {
          db.touch(p.id, p.lastSeen, p.lastSeenTick);
        } catch (e) {
          console.error('Saving the last visit failed', e);
        }
      }
    });
    ws.on('error', () => {
      // e.g. a message over maxPayload; ws closes the socket itself
    });
  });

  await new Promise<void>((done, fail) => {
    http.once('error', fail);
    http.listen(opts.port, () => {
      http.off('error', fail);
      done();
    });
  });

  tend();

  return {
    port: (http.address() as AddressInfo).port,
    tidyAccounts,
    removeOldMatches() {
      const t = now();
      letters.dropOldReports(t);
      talks.dropOldReports(t);
      feedback.dropOld(t);
      const codes = [...db.endedBefore(t - KEEP_FINISHED_MS), ...db.waitingCreatedBefore(t - KEEP_WAITING_MS)];
      for (const code of codes) {
        const live = lives.get(code);
        if (live) {
          if (live.timer) clearTimeout(live.timer);
          for (const conn of live.conns.values()) conn.ws.close(CLOSE_GONE, 'The match has been removed.');
          lives.delete(code);
        }
        db.deleteMatch(code, t);
        history.dropGame(code);
        letters.dropGame(code);
        talks.dropGame(code);
      }
      return codes;
    },
    async close() {
      closing = true;
      clearInterval(idleTimer);
      for (const live of lives.values()) {
        if (live.timer) clearTimeout(live.timer);
        live.timer = null;
        // orders given since the last step are kept
        if (live.match.status === 'running') {
          try {
            db.saveState(live.match.code, live.match.state);
          } catch (e) {
            console.error(`Match ${live.match.code}: saving on close failed`, e);
          }
        }
      }
      // a clean close lets every message already sent arrive first
      await Promise.all(
        [...wss.clients].map(
          (ws) =>
            new Promise<void>((done) => {
              const timer = setTimeout(() => {
                ws.terminate();
                done();
              }, 1000);
              ws.once('close', () => {
                clearTimeout(timer);
                done();
              });
              ws.close(1001, 'The server is shutting down.');
            }),
        ),
      );
      await new Promise<void>((done) => wss.close(() => done()));
      http.closeAllConnections();
      await new Promise<void>((done) => http.close(() => done()));
      await Promise.allSettled([...pending]);
    },
  };
}
