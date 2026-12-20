import { decideOrders } from '../ai/simpleAi';
import { applyOrder, step, STEPS_PER_DAY, viewFor, type GameState, type Order } from '../sim';

/** Game time relative to real time. 0 is pause; 600 is one step (10 game minutes) per real second. */
export const SPEEDS = [0, 1, 10, 60, 600, 3600] as const;
export type Speed = (typeof SPEEDS)[number];
/** Never run more than this many steps in one call, so a long gap cannot freeze the page. */
export const MAX_STEPS_PER_ADVANCE = 60;
/** Each AI nation thinks once every 6 game hours, staggered by nation id. */
export const AI_INTERVAL_STEPS = 36;

const REAL_MS_PER_STEP_AT_1X = 600_000;

export interface LoopOptions {
  onRejected?: (order: Order, reason: string) => void;
  onDay?: (state: GameState) => void;
}

/** Drives the clock: turns real time into steps, applies queued orders and lets the AI nations play. */
export class GameLoop {
  readonly state: GameState;
  speed: Speed = 0;
  private owed = 0;
  private queue: Order[] = [];
  private readonly opts: LoopOptions;

  constructor(state: GameState, opts: LoopOptions = {}) {
    this.state = state;
    this.opts = opts;
  }

  /** Queue an order; it is checked and applied just before the next step. */
  submit(order: Order): void {
    this.queue.push(order);
  }

  /** Tell the loop how much real time has passed. Returns the number of steps it ran. */
  advance(realMs: number): number {
    if (this.speed === 0 || this.state.winner !== null) {
      this.owed = 0;
      return 0;
    }
    if (!Number.isFinite(realMs) || realMs <= 0) return 0;
    this.owed += (realMs * this.speed) / REAL_MS_PER_STEP_AT_1X;
    let steps = Math.floor(this.owed);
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
    const queued = this.queue;
    this.queue = [];
    for (const order of queued) {
      const result = applyOrder(state, order);
      if (!result.ok) this.opts.onRejected?.(order, result.reason);
    }
    for (const nation of state.nations) {
      if (!nation.alive || nation.isHuman || (state.tick + nation.id) % AI_INTERVAL_STEPS !== 0) continue;
      for (const order of decideOrders(viewFor(state, nation.id))) applyOrder(state, order);
    }
    step(state);
    if (state.tick % STEPS_PER_DAY === 0) this.opts.onDay?.(state);
  }
}
