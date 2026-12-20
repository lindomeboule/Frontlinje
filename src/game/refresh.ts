/**
 * Decides when the screen is redrawn from the game. Steps run every frame, but the view is
 * rebuilt at most once per `everyMs`; steps that ran inside that wait are remembered, so the
 * last of them (a victory, a pause) is still shown once the wait is over.
 */
export class ViewThrottle {
  private pending = false;
  private last = -Infinity;

  constructor(private readonly everyMs: number) {}

  /** `ran` steps just ran at time `now`; `forced` asks for a redraw at once. True: redraw now. */
  due(now: number, ran: number, forced: boolean): boolean {
    if (ran > 0) this.pending = true;
    if (!forced && !(this.pending && now - this.last >= this.everyMs)) return false;
    this.pending = false;
    this.last = now;
    return true;
  }
}
