import type { ArmyId, NationView, Order, ProvinceId } from '../sim';
/** what the player has picked on the map */
export interface Selection {
  army: ArmyId | null;
  province: ProvinceId | null;
}

/**
 * What a click on an army means. Your own army is selected. With your own army already
 * selected, a click on an army of a nation you are at war with is an order to march to where
 * that army is (or is heading); otherwise the other army is selected so it can be inspected.
 */
export function armyClicked(
  view: NationView,
  selection: Selection,
  clicked: ArmyId,
  canOrder: boolean,
): { selection: Selection; order?: Order } {
  const target = view.armies.find((a) => a.id === clicked);
  if (!target) return { selection };
  const select = { selection: { army: clicked, province: null } };
  if (target.owner === view.me || view.nations[target.owner]?.relation !== 'war' || !canOrder) return select;
  const mine = selection.army === null ? undefined : view.armies.find((a) => a.id === selection.army);
  if (!mine || mine.owner !== view.me || mine.inBattle) return select;
  const to = target.path.length ? target.path[0] : target.at;
  if (!mine.path.length && mine.at === to) return select;
  return { selection, order: { type: 'move', nation: view.me, army: mine.id, to } };
}
