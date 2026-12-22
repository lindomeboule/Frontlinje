// Where the map is looked at from: the centre in km and the scale in screen px per km, with soft zoom, glide and flights. Pure.
import type { P } from './geom';

const MARGIN = 0.03; // sea beyond the edge of the world, as a share of its size
const ZOOM_RATE = 14; // how fast the scale closes in on its goal, per second
const GLIDE_RATE = 5; // how fast a thrown map slows down, per second
const KEY_SPEED = 900; // px per second

export interface CameraLimits {
  /** the corner of the part of the world that is shown (0, 0 for all of it) */
  x0?: number;
  y0?: number;
  width: number;
  height: number;
  maxScale: number;
  /** the furthest view covers the screen (a wide screen); otherwise it shows the whole world */
  cover: boolean;
}

export class Camera {
  x: number;
  y: number;
  /** px per km */
  s = 1e-6;
  vw = 1;
  vh = 1;
  private goal = 0;
  /** the map point that stays under the pointer while the zoom moves */
  private anchor: { px: number; py: number; x: number; y: number } | null = null;
  private vx = 0;
  private vy = 0;
  private flight: { from: { x: number; y: number; s: number }; to: { x: number; y: number; s: number }; t: number; seconds: number } | null = null;

  constructor(private limits: CameraLimits) {
    this.x = (limits.x0 ?? 0) + limits.width / 2;
    this.y = (limits.y0 ?? 0) + limits.height / 2;
  }

  /** another part of the world is shown: all of it comes into view */
  setBounds(b: { x0: number; y0: number; width: number; height: number }): void {
    this.stop();
    this.limits = { ...this.limits, ...b };
    this.x = b.x0 + b.width / 2;
    this.y = b.y0 + b.height / 2;
    this.goal = this.s = this.minScale;
    this.clamp();
  }

  get minScale(): number {
    const { width, height, maxScale, cover } = this.limits;
    const a = this.vw / (width * (1 + 2 * MARGIN)), b = this.vh / (height * (1 + 2 * MARGIN));
    return Math.min(maxScale, cover ? Math.max(a, b) : Math.min(a, b));
  }

  resize(vw: number, vh: number): void {
    // a view of the whole world stays one; any other keeps its scale
    const whole = this.s <= this.minScale * 1.001;
    this.vw = Math.max(1, vw);
    this.vh = Math.max(1, vh);
    if (whole) this.s = this.minScale;
    this.clamp();
    if (!this.anchor) this.goal = this.s;
  }

  private clamp(): void {
    const { width, height, maxScale, x0 = 0, y0 = 0 } = this.limits;
    this.s = Math.max(this.minScale, Math.min(maxScale, this.s));
    const keep = (c: number, half: number, size: number) => (half * 2 >= size * (1 + 2 * MARGIN) ? size / 2 : Math.max(half - size * MARGIN, Math.min(size * (1 + MARGIN) - half, c)));
    this.x = x0 + keep(this.x - x0, this.vw / 2 / this.s, width);
    this.y = y0 + keep(this.y - y0, this.vh / 2 / this.s, height);
  }

  toKm(px: number, py: number): P {
    return [this.x + (px - this.vw / 2) / this.s, this.y + (py - this.vh / 2) / this.s];
  }

  toPx(x: number, y: number): P {
    return [(x - this.x) * this.s + this.vw / 2, (y - this.y) * this.s + this.vh / 2];
  }

  /** zoom by a factor about a point of the screen; `now` skips the soft approach (two fingers lead the map themselves) */
  zoomBy(factor: number, px: number, py: number, now = false): void {
    if (this.flight) this.stop();
    this.goal = Math.max(this.minScale, Math.min(this.limits.maxScale, (this.anchor ? this.goal : this.s) * factor));
    const [x, y] = this.toKm(px, py);
    this.anchor = { px, py, x, y };
    this.vx = this.vy = 0;
    if (now) this.approach(1);
  }

  /** the map follows the pointer by this many px, `seconds` after the last move */
  dragBy(dx: number, dy: number, seconds: number): void {
    this.x -= dx / this.s;
    this.y -= dy / this.s;
    const dt = Math.max(0.004, seconds);
    this.vx = this.vx * 0.6 - (dx / dt) * 0.4;
    this.vy = this.vy * 0.6 - (dy / dt) * 0.4;
    this.clamp();
  }

  /** everything under way ends here (a press on the map, a pointer held still before it was let go) */
  stop(): void {
    this.flight = null;
    this.anchor = null;
    this.goal = this.s;
    this.vx = this.vy = 0;
  }

  /** fly to a point; `seconds` 0 goes there at once */
  flyTo(x: number, y: number, s: number, seconds: number): void {
    this.stop();
    const to = { x, y, s: Math.max(this.minScale, Math.min(this.limits.maxScale, s)) };
    if (seconds <= 0) {
      Object.assign(this, to);
      this.clamp();
      this.goal = this.s;
    } else this.flight = { from: { x: this.x, y: this.y, s: this.s }, to, t: 0, seconds };
  }

  showAll(seconds: number): void {
    this.flyTo((this.limits.x0 ?? 0) + this.limits.width / 2, (this.limits.y0 ?? 0) + this.limits.height / 2, this.minScale, seconds);
  }

  private approach(share: number): void {
    const a = this.anchor!;
    this.s *= (this.goal / this.s) ** share;
    if (Math.abs(Math.log(this.goal / this.s)) < 0.001) this.s = this.goal;
    this.x = a.x - (a.px - this.vw / 2) / this.s;
    this.y = a.y - (a.py - this.vh / 2) / this.s;
    if (this.s === this.goal) this.anchor = null;
  }

  /** One frame on. `held`: the map is held by a pointer; `right`, `down`: the arrow keys, -1 to 1. True while it moves. */
  step(dt: number, held: boolean, right = 0, down = 0): boolean {
    if (right || down) {
      this.flight = this.anchor = null;
      this.goal = this.s;
      const k = Math.min(1, dt * 12);
      this.vx += (right * KEY_SPEED - this.vx) * k;
      this.vy += (down * KEY_SPEED - this.vy) * k;
    }
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.seconds);
      const e = f.t * f.t * (3 - 2 * f.t);
      this.s = f.from.s * (f.to.s / f.from.s) ** e;
      // the centre closes in as the zoom does, so the goal does not swing out of view on the way
      const zooms = Math.abs(Math.log(f.to.s / f.from.s)) > 0.01;
      const u = zooms ? (1 / f.from.s - 1 / this.s) / (1 / f.from.s - 1 / f.to.s) : e;
      this.x = f.from.x + (f.to.x - f.from.x) * u;
      this.y = f.from.y + (f.to.y - f.from.y) * u;
      this.goal = this.s;
      if (f.t >= 1) this.flight = null;
      this.clamp();
      return true;
    }
    if (this.anchor) {
      this.approach(1 - Math.exp(-dt * ZOOM_RATE));
      this.clamp();
      return true;
    }
    if (held) return true;
    if (!this.vx && !this.vy) return false;
    this.x += (this.vx * dt) / this.s;
    this.y += (this.vy * dt) / this.s;
    if (!right && !down) {
      const k = Math.exp(-dt * GLIDE_RATE);
      this.vx *= k;
      this.vy *= k;
      if (Math.hypot(this.vx, this.vy) < 4) this.vx = this.vy = 0;
    }
    this.clamp();
    return true;
  }
}
