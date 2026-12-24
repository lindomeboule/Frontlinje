import type { ArmyId, NationView, Order, ProvinceId } from '../sim';
/** what the player has picked on the map */
export interface Selection {
  army: ArmyId | null;
  province: ProvinceId | null;
}

/** What was pointed at when an order was given: the right mouse button, or a finger on a screen without one. */
export interface Aim { army?: ArmyId; track?: ProvinceId; province?: ProvinceId }

/**
 * An order aimed at an army, with an own army chosen: it marches to where that army is, or is heading. That joins an own one
 * and meets an enemy; a country at peace is asked about by the order itself. Null when there is nobody to send, or no way to go.
 */
export function marchToArmy(view: NationView, selection: Selection, aimed: ArmyId, canOrder: boolean): Order | null {
  const target = view.armies.find((a) => a.id === aimed);
  const mine = selection.army === null || selection.army === aimed ? undefined : view.armies.find((a) => a.id === selection.army);
  if (!target || !mine || !canOrder || mine.owner !== view.me || mine.inBattle) return null;
  const to = target.path.length ? target.path[0] : target.at;
  return !mine.path.length && mine.at === to ? null : { type: 'move', nation: view.me, army: mine.id, to };
}
