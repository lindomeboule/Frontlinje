import { decideOrders } from '../ai/simpleAi';
import { applyOrder, step, STEPS_PER_DAY, viewFor, type GameState, type Order, type OrderResult } from '../sim';

/** Game time relative to real time. 0 is pause; 600 is one step (10 game minutes) per real second. */
export const SPEEDS = [0, 1, 10, 60, 600, 3600, 7200, 14400, 20000, 28800] as const;
export type Speed = (typeof SPEEDS)[number];
/** the gears of the top bar: a game day every 12, 6 and 3 seconds of real time */
export const UI_SPEEDS = { 1: 7200, 2: 14400, 3: 28800 } as const satisfies Record<1 | 2 | 3, Speed>;
/** Never run more than this many steps in one call, so a long gap cannot freeze the page. */
export const MAX_STEPS_PER_ADVANCE = 60;
/** Each AI nation thinks once every 6 game hours, staggered by nation id. */
export const AI_INTERVAL_STEPS = 36;

const REAL_MS_PER_STEP_AT_1X = 600_000;

export interface LoopOptions {
  onRejected?: (order: Order, reason: string) => void;
  onDay?: (state: GameState) => void;
}

/** Drives the clock: turns real time into steps, takes orders and lets the AI nations play. */
export class GameLoop {
  readonly state: GameState;
  speed: Speed = 0;
  private owed = 0;
  private readonly opts: LoopOptions;

  constructor(state: GameState, opts: LoopOptions = {}) {
    this.state = state;
    this.opts = opts;
  }

  /** Give an order. It is checked and applied at once, between steps; a refusal is reported and returned. */
  submit(order: Order): OrderResult {
    const result = applyOrder(this.state, order);
    if (!result.ok) this.opts.onRejected?.(order, result.reason);
    return result;
  }

  /** Tell the loop how much real time has passed. Returns the number of steps it ran. */
  advance(realMs: number): number {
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
    let ran = 0;
    for (; ran < steps && this.state.winner === null; ran++) this.runStep();
    return ran;
  }

  private runStep(): void {
    const state = this.state;
    for (const nation of state.nations) {
      if (!nation.alive || nation.isHuman || (state.tick + nation.id) % AI_INTERVAL_STEPS !== 0) continue;
      for (const order of decideOrders(viewFor(state, nation.id, true))) applyOrder(state, order);
    }
    step(state);
    if (state.tick % STEPS_PER_DAY === 0) this.opts.onDay?.(state);
  }
}
