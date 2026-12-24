// The browser's line to a match on the server: a WebSocket that says hello with the player's key,
// hands on what the server sends, sends orders, and comes back by itself after a lost connection.
import type { Letter } from '../match/letters';
import type { TalkLetter } from '../match/talk';
import { expandView } from '../match/compact';
import type { Newspaper } from '../match/newspaper';
import type { AwaySummary, ClientMessage, Clock, MatchInfo, ServerMessage } from '../match/protocol';
import { createWorldGame } from '../sim/worldSetup';
import type { NationId, Order, OrderResult, Province } from '../sim/types';
import type { NationView } from '../sim/view';
import { worldOf, type MapId } from '../world/scenarios';

export type ConnectionStatus = 'connecting' | 'open' | 'closed';

export interface ConnectionHandlers {
  onWelcome(match: MatchInfo, nation: NationId | null, away: AwaySummary | null): void;
  onView(view: NationView, clock: Clock): void;
  onPaper(paper: Newspaper): void;
  onPlayers?(players: MatchInfo['players']): void;
  /** every letter of this player, and the countries it has blocked */
  onLetters?(letters: Letter[], blocked: NationId[]): void;
  /** one more letter, written or received */
  onLetter?(letter: Letter): void;
  /** all that was said among allies, and one more */
  onTalks?(talks: TalkLetter[]): void;
  onTalk?(talk: TalkLetter): void;
  onOver(winner: NationId | null, allies: NationId[]): void;
  /**
   * closeCode: null for a passing error from the server; otherwise the close code after which the
   * connection stopped for good (CLOSE_REPLACED: another device took over, CLOSE_UNKNOWN, CLOSE_GONE)
   */
  onError(message: string, closeCode: number | null): void;
  onStatus(status: ConnectionStatus): void;
}

/** the part of a WebSocket this uses; tests pass a fake */
export interface SocketLike {
  readonly readyState: number;
  onopen: ((e: never) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number; reason: string }) => void) | null;
  send(text: string): void;
  close(code?: number): void;
}

export interface ConnectionOptions {
  /** makes the socket; a real WebSocket by default */
  socket?(url: string): SocketLike;
  /** the provinces' fixed geometry, to expand compact views; the world's by default */
  base?: Province[];
}

/** waits before each new try, in ms; the last one repeats */
export const RECONNECT_MS = [1000, 2000, 5000, 10_000, 30_000];
const OPEN = 1;
const PING_MS = 25_000;
/** closes after which trying again cannot help */
export const CLOSE_REPLACED = 4001;
export const CLOSE_UNKNOWN = 4003;
export const CLOSE_GONE = 4004;
/** the client's own text for each final close; the server's close reason is not shown */
const FINAL: Record<number, string> = {
  [CLOSE_REPLACED]: 'The match is now being played from another device.',
  [CLOSE_UNKNOWN]: 'Unknown key.',
  [CLOSE_GONE]: 'The match has been removed.',
};
const NO_LINE: OrderResult = { ok: false, reason: "Can't reach the server. Try again." };

const bases = new Map<unknown, Province[]>();
/** any two games on the same land have the same province geometry */
function defaultBase(map: MapId | undefined): Province[] {
  const world = worldOf(map);
  let base = bases.get(world);
  if (!base) bases.set(world, (base = createWorldGame(world, { seed: 1, human: null, map: world === worldOf('states') ? 'states' : undefined }).provinces));
  return base;
}

export class MatchConnection {
  private ws: SocketLike | null = null;
  private tries = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private ping: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  /** hung up while the page is hidden; resume() comes back */
  private paused = false;
  private nextId = 1;
  private readonly pending = new Map<number, (r: OrderResult) => void>();
  private readonly makeSocket: (url: string) => SocketLike;
  private readonly base: (map: MapId | undefined) => Province[];

  constructor(
    private readonly url: string,
    private readonly key: string,
    private readonly handlers: ConnectionHandlers,
    opts: ConnectionOptions = {},
  ) {
    this.makeSocket = opts.socket ?? ((u) => new WebSocket(u) as unknown as SocketLike);
    const base = opts.base;
    this.base = base ? () => base : defaultBase;
    this.connect();
  }

  /** Sends an order; the answer is the server's result, or a refusal when there is no line. */
  submit(order: Order): Promise<OrderResult> {
    const ws = this.ws;
    if (!ws || ws.readyState !== OPEN) return Promise.resolve(NO_LINE);
    const id = this.nextId++;
    return new Promise((done) => {
      this.pending.set(id, done);
      ws.send(JSON.stringify({ t: 'order', id, order }));
    });
  }

  /** Asks for the newspaper of a day (counted from 0); it comes through onPaper. */
  askPaper(day: number): void {
    if (this.ws?.readyState === OPEN) this.ws.send(JSON.stringify({ t: 'paper', day }));
  }

  /** Sends anything that needs no answer; false when there is no line. */
  tell(msg: Extract<ClientMessage, { t: 'letter' | 'opened' | 'block' | 'report' | 'talk' | 'talkOpened' | 'talkReport' | 'takeDown' }>): boolean {
    if (this.ws?.readyState !== OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  /** Hangs up while the page is hidden; nothing tries again until resume(). */
  pause(): void {
    if (this.stopped || this.paused) return;
    this.paused = true;
    this.hangUp();
    this.handlers.onStatus('closed');
  }

  /** Comes back at once after pause(), with no waiting. */
  resume(): void {
    if (this.stopped || !this.paused) return;
    this.paused = false;
    this.tries = 0;
    this.connect();
  }

  /** Hangs up for good. */
  close(): void {
    this.stopped = true;
    this.hangUp();
  }

  private hangUp(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.stopPing();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null;
      ws.onmessage = null;
      ws.close(1000);
    }
    this.failPending();
  }

  private connect(): void {
    if (this.stopped || this.paused) return;
    this.handlers.onStatus('connecting');
    let ws: SocketLike;
    try {
      ws = this.makeSocket(this.url);
    } catch {
      this.lost(1006);
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', key: this.key }));
      this.handlers.onStatus('open');
      this.stopPing();
      this.ping = setInterval(() => {
        if (ws.readyState === OPEN) ws.send(JSON.stringify({ t: 'ping' }));
      }, PING_MS);
    };
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data) as ServerMessage;
      } catch {
        return;
      }
      this.receive(msg);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.lost(e.code);
    };
  }

  private receive(msg: ServerMessage): void {
    const h = this.handlers;
    switch (msg.t) {
      case 'welcome':
        // a real welcome: the next lost line starts the waiting over
        this.tries = 0;
        h.onWelcome(msg.match, msg.nation, msg.away);
        return;
      case 'view':
        h.onView(expandView(msg.view, this.base(msg.view.map)), msg.clock);
        return;
      case 'result': {
        const done = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        done?.(msg.result);
        return;
      }
      case 'paper':
        h.onPaper(msg.paper);
        return;
      case 'players':
        h.onPlayers?.(msg.players);
        return;
      case 'letters':
        h.onLetters?.(msg.letters, msg.blocked);
        return;
      case 'letter':
        h.onLetter?.(msg.letter);
        return;
      case 'talks':
        h.onTalks?.(msg.talks);
        return;
      case 'talk':
        h.onTalk?.(msg.talk);
        return;
      case 'over':
        h.onOver(msg.winner, msg.allies);
        return;
      case 'error':
        h.onError(msg.message, null);
        return;
    }
  }

  private lost(code: number): void {
    this.stopPing();
    this.failPending();
    this.handlers.onStatus('closed');
    if (this.stopped) return;
    const final = FINAL[code];
    if (final !== undefined) {
      // another device has the match now, or the key or match is gone: trying again cannot help
      this.stopped = true;
      this.handlers.onError(final, code);
      return;
    }
    const wait = RECONNECT_MS[Math.min(this.tries, RECONNECT_MS.length - 1)];
    this.tries++;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.connect();
    }, wait);
  }

  private stopPing(): void {
    if (this.ping) clearInterval(this.ping);
    this.ping = null;
  }

  private failPending(): void {
    for (const done of this.pending.values()) done(NO_LINE);
    this.pending.clear();
  }
}
