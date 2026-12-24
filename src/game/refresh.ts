/**
 * Decides when the screen is redrawn from the game. Steps run every frame, but the view is
 * rebuilt at most once per `everyMs`; steps that ran inside that wait are remembered, so the
 * last of them (a victory, a pause) is still shown once the wait is over.
 */
/** a redraw that takes long is followed by a rest this many times as long, so that a slow phone still answers the finger */
const REST = 3;

export class ViewThrottle {
  private pending = false;
  private last = -Infinity;
  private cost = 0;

  constructor(private readonly everyMs: number) {}

  /** how long the frame of the last redraw took, ms */
  took(ms: number): void {
    this.cost = Math.min(1000, ms);
  }

  /** `ran` steps just ran at time `now`; `forced` asks for a redraw at once. True: redraw now. */
  due(now: number, ran: number, forced: boolean): boolean {
    if (ran > 0) this.pending = true;
    if (!forced && !(this.pending && now - this.last >= Math.max(this.everyMs, this.cost * REST))) return false;
    this.pending = false;
    this.last = now;
    return true;
  }
}
