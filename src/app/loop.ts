import { decideOrders } from '../ai/simpleAi';
import { applyOrder, step, STEPS_PER_DAY, viewFor, type GameEvent, type GameState, type ScoreCard, type Order, type OrderResult } from '../sim';

/** Game time relative to real time. 0 is pause; 600 is one step (10 game minutes) per real second. */
export const SPEEDS = [0, 1, 6, 10, 12, 36, 60, 72, 240, 480, 600, 3600, 7200, 14400, 20000, 28800] as const;
export type Speed = (typeof SPEEDS)[number];
export type Gear = 1 | 2 | 3 | 4;
/** the gears of the top bar, named by the length of a day: a game day in 4 hours, in 40 minutes, in 6 minutes and in 24 seconds of real time */
export const UI_SPEEDS = { 1: 6, 2: 36, 3: 240, 4: 3600 } as const satisfies Record<Gear, Speed>;
export const GEARS: readonly { gear: Gear; label: string; help: string }[] = [
  { gear: 1, label: '4 h', help: 'A game day takes 4 hours. Goes on while you are away' },
  { gear: 2, label: '40 min', help: 'A game day takes 40 minutes. Goes on while you are away' },
  { gear: 3, label: '6 min', help: 'A game day takes 6 minutes' },
  { gear: 4, label: '24 s', help: 'A game day takes 24 seconds' },
];
/** Never run more than this many steps in one call, so a long gap cannot freeze the page. */
export const MAX_STEPS_PER_ADVANCE = 60;
/** Each AI nation thinks once every 6 game hours, staggered by nation id. */
export const AI_INTERVAL_STEPS = 36;

const REAL_MS_PER_STEP_AT_1X = 600_000;

/** the real length of a game day at `speed`, ms */
export const realDayMs = (speed: Speed): number => (STEPS_PER_DAY * REAL_MS_PER_STEP_AT_1X) / speed;

export interface LoopOptions {
  onRejected?: (order: Order, reason: string) => void;
  /** with what happened that day, and the points the day before */
  onDay?: (state: GameState, events: GameEvent[], yesterday: ScoreCard[]) => void;
}

/** Drives the clock: turns real time into steps, takes orders and lets the AI nations play. */
export class GameLoop {
  readonly state: GameState;
  speed: Speed = 0;
  private owed = 0;
  private today: GameEvent[] = [];
  private lastEvent: GameEvent | undefined;
  private readonly since: number;
  /** steps still to be played for the time the player was away */
  behind = 0;
  private readonly opts: LoopOptions;

  constructor(state: GameState, opts: LoopOptions = {}) {
    this.state = state;
    this.lastEvent = state.events.at(-1);
    this.since = state.tick - 1;
    this.opts = opts;
  }

  /** Give an order. It is checked and applied at once, between steps; a refusal is reported and returned. */
  submit(order: Order): OrderResult {
    const result = applyOrder(this.state, order);
    if (!result.ok) this.opts.onRejected?.(order, result.reason);
    return result;
  }

  /** Plays what was missed, for about `ms` at a time so that the page stays alive. Returns the number of steps it ran. */
  catchUp(ms: number, clock: () => number = () => performance.now()): number {
    const end = clock() + ms;
    let ran = 0;
    while (this.behind > 0 && this.state.winner === null) {
      this.runStep();
      this.behind--;
      ran++;
      if (clock() >= end) break;
    }
    if (this.state.winner !== null) this.behind = 0;
    return ran;
  }

  /** real time until the next game day at `speed`, ms */
  untilNewDay(speed: Speed): number {
    return ((STEPS_PER_DAY - (this.state.tick % STEPS_PER_DAY) - Math.min(this.owed, 1)) * REAL_MS_PER_STEP_AT_1X) / speed;
  }

  /**
   * Tell the loop how much real time has passed. Returns the number of steps it ran. With `budgetMs` it stops when that
   * much time is spent, and what it did not reach is let go: on a slow machine a day takes longer, but the page answers.
   */
  advance(realMs: number, budgetMs = Infinity, clock: () => number = () => performance.now()): number {
    if (this.speed === 0 || this.state.winner !== null) {
      this.owed = 0;
      return 0;
    }
    if (!Number.isFinite(realMs) || realMs <= 0) return 0;
    this.owed += (realMs * this.speed) / REAL_MS_PER_STEP_AT_1X;
    // a hair of tolerance, so that rounding in the sum never costs a whole step
    let steps = Math.floor(this.owed + 1e-9);
    if (steps > MAX_STEPS_PER_ADVANCE) {
      steps = MAX_STEPS_PER_ADVANCE;
      this.owed = 0;
    } else {
      this.owed -= steps;
    }
    const end = budgetMs === Infinity ? Infinity : clock() + budgetMs;
    let ran = 0;
    while (ran < steps && this.state.winner === null) {
      this.runStep();
      ran++;
      if (ran < steps && end !== Infinity && clock() >= end) {
        this.owed = 0;
        break;
      }
    }
    return ran;
  }

  private runStep(): void {
    const state = this.state;
    for (const nation of state.nations) {
      if (!nation.alive || nation.isHuman || (state.tick + nation.id) % AI_INTERVAL_STEPS !== 0) continue;
      for (const order of decideOrders(viewFor(state, nation.id, true))) applyOrder(state, order);
    }
    const crossesDay = (state.tick + 1) % STEPS_PER_DAY === 0, yesterday = crossesDay ? state.scores.map((c) => ({ ...c })) : [];
    step(state);
    // the list of events is cut at its old end: the new ones are those after the last one seen
    const from = this.lastEvent ? state.events.lastIndexOf(this.lastEvent) + 1 : state.events.findIndex((e) => e.tick > this.since);
    if (from >= 0) this.today.push(...state.events.slice(from));
    this.lastEvent = state.events.at(-1);
    if (crossesDay) {
      this.opts.onDay?.(state, this.today, yesterday);
      this.today = [];
    }
  }
}
