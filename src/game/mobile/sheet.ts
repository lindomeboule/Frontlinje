export type SheetStop = 'closed' | 'peek' | 'half' | 'full';

/** `half`: where a list opens, so the map stays in view above it; missing on a phone too low for a stop between */
export interface SheetHeights { peek: number; half?: number; full: number }

/** below this much room there is no half way: the list needs all of it */
const HALF_FROM = 420;

/** Speed (px per ms) above which a drag counts as a flick. */
export const FLICK_SPEED = 0.5;
/** A flick from within this many px of a stop leaves that stop. */
const STOP_SLACK = 8;

/** Peek is min(220, 40% of the room between the bars); half is just over the middle; full is all of that room. */
export function sheetHeights(viewportH: number, topBarH: number, tabBarH: number): SheetHeights {
  const full = Math.max(0, Math.floor(viewportH - topBarH - tabBarH));
  return { peek: Math.min(220, Math.floor(full * 0.4)), ...(full >= HALF_FROM ? { half: Math.floor(full * 0.55) } : {}), full };
}

/** Peek height that shows target mode whole: handle row, a line of text and the button row. */
export const TARGET_PEEK_H = 172;

/** Peek height that shows what a tapped province is, on a phone tall enough for it. */
export const PROVINCE_PEEK_H = 236;
/** Peek height of the one line that asks for a target: the map is what matters then. */
export const CHOOSING_PEEK_H = 96;

/** The peek stop raised to `need` px when the content asks for more, never past the full height. */
export function peekFor(h: SheetHeights, need = 0): number {
  return Math.min(h.full, Math.max(h.peek, need));
}

/**
 * Where a released drag ends up. Positive velocity means growing (dragged up).
 * A fast flick moves one stop in its direction; a slow drag snaps to the nearest stop.
 */
export function snapSheet(heightPx: number, velocityPxPerMs: number, h: SheetHeights): SheetStop {
  const stops: [SheetStop, number][] = [['closed', 0], ['peek', h.peek], ...(h.half !== undefined && h.half > h.peek ? [['half', h.half] as [SheetStop, number]] : []), ['full', h.full]];
  if (velocityPxPerMs > FLICK_SPEED) {
    const up = stops.find(([, px]) => px > heightPx + STOP_SLACK);
    return up ? up[0] : 'full';
  }
  if (velocityPxPerMs < -FLICK_SPEED) {
    const down = [...stops].reverse().find(([, px]) => px < heightPx - STOP_SLACK);
    return down ? down[0] : 'closed';
  }
  let best = stops[0];
  for (const s of stops) if (Math.abs(s[1] - heightPx) < Math.abs(best[1] - heightPx)) best = s;
  return best[0];
}

export interface DragSample { y: number; t: number }

/** Samples older than this (relative to the last one) do not count towards release speed. */
export const VELOCITY_WINDOW_MS = 80;

/**
 * Release speed in px/ms (positive = dragged up), measured over the last 80 ms of samples
 * so one jittery event pair cannot fake a flick. A pause before release means 0.
 */
export function releaseVelocity(samples: DragSample[], releaseT: number): number {
  const last = samples[samples.length - 1];
  if (!last || releaseT - last.t > VELOCITY_WINDOW_MS) return 0;
  const first = samples.find((s) => s.t >= last.t - VELOCITY_WINDOW_MS);
  if (!first || last.t <= first.t) return 0;
  return (first.y - last.y) / (last.t - first.t);
}
