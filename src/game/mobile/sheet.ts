export type SheetStop = 'closed' | 'peek' | 'full';

export interface SheetHeights { peek: number; full: number }

/** Speed (px per ms) above which a drag counts as a flick. */
export const FLICK_SPEED = 0.5;
/** A flick from within this many px of a stop leaves that stop. */
const STOP_SLACK = 8;

/** Peek is min(220, 40% of the room between the bars); full is all of that room. */
export function sheetHeights(viewportH: number, topBarH: number, tabBarH: number): SheetHeights {
  const full = Math.max(0, Math.floor(viewportH - topBarH - tabBarH));
  return { peek: Math.min(220, Math.floor(full * 0.4)), full };
}

/**
 * Where a released drag ends up. Positive velocity means growing (dragged up).
 * A fast flick moves one stop in its direction; a slow drag snaps to the nearest stop.
 */
export function snapSheet(heightPx: number, velocityPxPerMs: number, h: SheetHeights): SheetStop {
  const stops: [SheetStop, number][] = [['closed', 0], ['peek', h.peek], ['full', h.full]];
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
