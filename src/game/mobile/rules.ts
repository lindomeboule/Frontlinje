import { findPath, type ArmyId, type NationView, type Order, type Province, type ProvinceId } from '../../sim';
import type { Selection } from '../input';

/** The phone layout is used on narrow screens, and on short touch screens (a phone held sideways). */
export const PHONE_QUERY = '(max-width: 767.98px), (pointer: coarse) and (max-height: 499.98px)';

export function isPhoneLayout(m: { width: number; height: number; coarse: boolean }): boolean {
  return m.width < 768 || (m.coarse && m.height < 500);
}

/** A pointer that moves less than this many px between down and up is a tap. */
const TAP_SLOP = 8;

/** Tells a tap from a pan. A gesture that ever had two pointers down is never a tap. */
export class TapTracker {
  private start = new Map<number, [number, number]>();
  private moved = false;
  private multi = false;

  down(id: number, x: number, y: number): void {
    if (this.start.size === 0) {
      this.moved = false;
      this.multi = false;
    }
    this.start.set(id, [x, y]);
    if (this.start.size > 1) this.multi = true;
  }

  move(id: number, x: number, y: number): void {
    const s = this.start.get(id);
    if (s && Math.hypot(x - s[0], y - s[1]) >= TAP_SLOP) this.moved = true;
  }

  /** true when this release ends a tap */
  up(id: number, x: number, y: number): boolean {
    const s = this.start.get(id);
    if (!s) return false;
    this.move(id, x, y);
    this.start.delete(id);
    return !this.moved && !this.multi;
  }

  /** A pointercancel: no pointerup follows, so forget every pointer; the next down starts fresh. */
  cancel(): void {
    this.start.clear();
    this.moved = true;
    this.multi = false;
  }
}

export type TargetMode =
  | { kind: 'off' }
  | { kind: 'choosing'; army: ArmyId; hint: string }
  | { kind: 'confirm'; army: ArmyId; to: ProvinceId };

export type TargetEvent =
  | { kind: 'start'; army: ArmyId }
  | { kind: 'tapProvince'; province: ProvinceId }
  | { kind: 'tapArmy'; army: ArmyId }
  | { kind: 'tapSea' }
  | { kind: 'cancel' }
  | { kind: 'march' }
  | { kind: 'view' };

const HINT = 'Tap the province the army should go to';
const REFUSED = "The army can't go there";
const OFF: TargetMode = { kind: 'off' };

/**
 * Mirrors how applyOrder checks a 'move' order (src/sim/orders.ts): the route starts where the army is
 * heading, goes only through land the nation may enter (own land, or land of a nation it is not at
 * peace with; relations.canEnter needs the full state, so the view's owner and relation are used),
 * and a stationary army cannot be sent where it already stands.
 */
export function canEnter(view: NationView, army: ArmyId, to: ProvinceId): boolean {
  const a = view.armies.find((x) => x.id === army);
  if (!a || a.owner !== view.me || !view.provinces[to]) return false;
  const start = a.path.length ? a.path[0] : a.at;
  const open = (p: ProvinceId) => {
    const owner = view.provinces[p].owner;
    return owner === view.me || view.nations[owner]?.relation !== 'peace';
  };
  const route = findPath(view.provinces as unknown as Province[], start, to, open);
  return route !== null && (route.length > 0 || a.path.length > 0);
}

function pick(view: NationView, mode: TargetMode & { army: ArmyId }, province: ProvinceId): { mode: TargetMode } {
  return canEnter(view, mode.army, province)
    ? { mode: { kind: 'confirm', army: mode.army, to: province } }
    : { mode: { kind: 'choosing', army: mode.army, hint: REFUSED } };
}

/** One step of the army target mode: where to go next, and what to select or order. */
export function targetStep(
  mode: TargetMode, event: TargetEvent, view: NationView,
): { mode: TargetMode; select?: Selection; order?: Order } {
  const mine = (id: ArmyId) => {
    const a = view.armies.find((x) => x.id === id);
    return a !== undefined && a.owner === view.me && !a.inBattle;
  };
  if (event.kind === 'start') return mine(event.army) ? { mode: { kind: 'choosing', army: event.army, hint: HINT } } : { mode };
  if (mode.kind === 'off') return { mode };
  if (event.kind === 'cancel') return { mode: OFF };
  // the army must still be there, free and ours, or the mode ends without an order
  if (!mine(mode.army)) return { mode: OFF };
  switch (event.kind) {
    case 'view':
      return { mode };
    case 'tapSea':
      return { mode: { kind: 'choosing', army: mode.army, hint: REFUSED } };
    case 'tapProvince':
      return pick(view, mode, event.province);
    case 'tapArmy': {
      const tapped = view.armies.find((a) => a.id === event.army);
      if (!tapped) return { mode };
      if (tapped.owner === view.me) return { mode: OFF, select: { army: tapped.id, province: null } };
      return pick(view, mode, tapped.path.length ? tapped.path[0] : tapped.at);
    }
    case 'march':
      return mode.kind === 'confirm'
        ? { mode: OFF, order: { type: 'move', nation: view.me, army: mode.army, to: mode.to } }
        : { mode };
  }
}
