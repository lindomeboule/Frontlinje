// A march that has just been ordered: what the line about it says, and the way back. Pure; the phone and the desktop use it.
import type { ArmyId, NationView, Order, ProvinceId } from '../../sim';
import { etaLabel, hoursLeft } from './marks';

/** A march just ordered by a tap: where to, and the way back if it was a slip. */
export interface Sent { army: ArmyId; to: ProvinceId; undo: Order | null }

export function sentBy(view: NationView, order: Order | undefined): Sent | null {
  if (order?.type !== 'move') return null;
  const a = view.armies.find((x) => x.id === order.army);
  if (!a) return null;
  // one that held a point on a road cannot be put back there with a plain march
  const back = a.path.length ? a.path[a.path.length - 1] : a.at;
  return { army: a.id, to: order.to, undo: a.stopM !== undefined || back === order.to ? null : { type: 'move', nation: view.me, army: a.id, to: back } };
}

/** what the line about a sent army says; null when it is not on that way (refused, not begun, or there already) */
export function sentLine(view: NationView, sent: Sent): string | null {
  const a = view.armies.find((x) => x.id === sent.army);
  if (!a || a.path[a.path.length - 1] !== sent.to) return null;
  const h = hoursLeft(view, a);
  return `To ${view.provinces[sent.to].name}${h === null ? '' : ` · ${etaLabel(h)}`}`;
}

/** the same for several sent at once: those still on their way are counted */
export function sentText(view: NationView, sent: readonly Sent[]): string | null {
  const on = sent.filter((s) => sentLine(view, s) !== null);
  return !on.length ? null : on.length === 1 ? sentLine(view, on[0]) : `${on.length} armies to ${view.provinces[on[0].to].name}`;
}
