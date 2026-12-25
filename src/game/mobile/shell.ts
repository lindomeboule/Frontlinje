// Pure helpers for the phone shell: army list rows, the home province, and where a map tap goes.
import { isFleet } from '../map/routeOrders';
import { isHolding, rankOf, STEPS_PER_HOUR, unitsAtLeast, type ArmyId, type ArmyView, type NationView, type Order, type ProvinceId } from '../../sim';
import type { Selection } from '../input';
import type { SheetStop } from './sheet';
import { etaLabel, hoursLeft } from '../map/marks';
import { marchOdds } from '../map/odds';
import { hasHeroes } from '../../world/eras';
import { eraOf } from '../../world/scenarios';
import { unitsText } from '../words';
import { marchOrders } from '../map/routeOrders';
import type { ArmyAction } from '../map/armyActions';
export { sentBy, sentLine, type Sent } from '../map/sent';
import { canEnter, targetStep, type TargetMode } from './rules';

/** The words for what an army is doing; the army list compares against these, so use the constants. */
export const ARMY_STATUS = { marching: 'Marching', battle: 'In battle', holding: 'Holding a road', still: 'Standing still', dugIn: 'Dug in' } as const;
export type ArmyStatus = (typeof ARMY_STATUS)[keyof typeof ARMY_STATUS];

export const armyStatus = (a: ArmyView): ArmyStatus => (a.inBattle ? ARMY_STATUS.battle : isHolding(a) ? ARMY_STATUS.holding : a.path.length ? ARMY_STATUS.marching : a.dugIn ? ARMY_STATUS.dugIn : ARMY_STATUS.still);

export interface ArmyRow { id: ArmyId; units: number; color: string; place: string; status: ArmyStatus;
  /** a marching army: the province it is bound for, and the time left ("5 h") */
  goal?: string; eta?: string; name?: string }

/** The player's own armies, in id order, for the To do tab. */
export function armyRows(view: NationView): ArmyRow[] {
  return view.armies
    .filter((a) => a.owner === view.me)
    .sort((a, b) => a.id - b.id)
    .map((a) => {
      const row: ArmyRow = {
        id: a.id,
        units: a.units ?? 0,
        color: view.nations[a.owner]?.color ?? '#888',
        place: view.provinces[a.at]?.name ?? '',
        status: armyStatus(a),
        ...(a.name ? { name: a.name } : {}),
      };
      if (a.path.length && !a.inBattle) {
        if (isHolding(a)) return { ...row, status: ARMY_STATUS.holding };
        row.goal = view.provinces[a.path[a.path.length - 1]]?.name;
        const h = hoursLeft(view, a);
        if (h !== null) row.eta = etaLabel(h);
      }
      return row;
    });
}

/** The province the Realm tab opens: the capital while it is held, otherwise the first own province. */
export function homeProvince(view: NationView): ProvinceId {
  const capital = view.nations[view.me]?.capital ?? 0;
  if (view.provinces[capital]?.owner === view.me) return capital;
  const first = view.provinces.find((p) => p.owner === view.me);
  return first ? first.id : capital;
}

/** 'Move' is offered only for an own army that is not in battle (a fleet has `Sail to…`), while orders are allowed. */
export const mayChooseTarget = (view: NationView, army: ArmyView, canOrder: boolean): boolean =>
  canOrder && army.owner === view.me && !army.inBattle && !army.retreating && !isFleet(army);

export type MapTap = { kind: 'province'; province: ProvinceId } | { kind: 'army'; army: ArmyId } | { kind: 'sea' };

/**
 * Where a map tap goes. With target mode off a tap selects what was tapped and opens the card at peek
 * (sea lets go and closes it); with target mode on every tap goes through targetStep. With an own army chosen (`chosen`: one that may be
 * sent), a tap on a place it can go to, or on an enemy there, sends it there. A march goes at once: only one that is
 * likely to end badly is asked about (and, by the order itself, an attack on a country at peace).
 */
export function routeTap(
  mode: TargetMode, tap: MapTap, view: NationView, chosen: ArmyView | null = null, tracks = false,
): { mode: TargetMode; select?: Selection; order?: Order; sheet?: SheetStop } {
  const r = tapped(mode, tap, view, chosen);
  if (r.mode.kind !== 'confirm' || r.mode.action) return r;
  const { army: id, to } = r.mode, army = view.armies.find((a) => a.id === id);
  if (!army || marchOdds(view, army, to, tracks)?.odds === 'poor') return r;
  return { mode: { kind: 'off' }, order: marchOrders(view.me, army, to, tracks)[0], sheet: 'closed' };
}

function tapped(
  mode: TargetMode, tap: MapTap, view: NationView, chosen: ArmyView | null,
): { mode: TargetMode; select?: Selection; order?: Order; sheet?: SheetStop } {
  if (mode.kind === 'off') {
    const foe = tap.kind === 'army' ? view.armies.find((a) => a.id === tap.army) : undefined;
    const to = tap.kind === 'province' ? tap.province : foe && view.nations[foe.owner]?.relation === 'war' ? foe.at : undefined;
    if (chosen && to !== undefined && to !== chosen.at && canEnter(view, chosen.id, to)) return { mode: { kind: 'confirm', army: chosen.id, to }, sheet: 'peek' };
    if (tap.kind === 'province') return { mode, select: { army: null, province: tap.province }, sheet: 'peek' };
    if (tap.kind === 'army') return { mode, select: { army: tap.army, province: null }, sheet: 'peek' };
    return { mode, select: { army: null, province: null }, sheet: 'closed' };
  }
  const r = targetStep(
    mode,
    tap.kind === 'province' ? { kind: 'tapProvince', province: tap.province } : tap.kind === 'army' ? { kind: 'tapArmy', army: tap.army } : { kind: 'tapSea' },
    view,
  );
  return r.select ? { ...r, sheet: 'peek' } : r;
}

/** the buttons the army card lays out on a phone, beside the one for a hero: its special orders, halt, split and each merge */
export function armyButtonCount(view: NationView, army: ArmyView, actions: ArmyAction[]): number {
  if (army.owner !== view.me) return 0;
  const partners = !army.path.length && !army.inBattle
    ? view.armies.filter((a) => a.owner === view.me && a.id !== army.id && a.at === army.at && !a.path.length && !a.inBattle).length
    : 0;
  return actions.length + (army.path.length > 1 ? 1 : 0) + (unitsAtLeast(army) >= 2 && !army.path.length ? 1 : 0) + partners;
}

/** the player's armies that stand in the same place, the given one too, in id order: they lie on each other on the map */
export const armiesHere = (view: NationView, army: ArmyView): ArmyView[] =>
  army.owner !== view.me ? [] : view.armies.filter((a) => a.owner === view.me && a.at === army.at && !a.path.length === !army.path.length).sort((a, b) => a.id - b.id);

/** Who it is, for the title of the small army card: its name, or how many it is. */
export const armyTitle = (view: NationView, army: ArmyView): string =>
  army.name ?? (army.owner === view.me ? unitsText(unitsAtLeast(army)) : (view.nations[army.owner]?.name ?? 'Unknown'));

/** Where it is and what it is about, in one short line under that title. */
export function armyLine(view: NationView, army: ArmyView): string {
  const name = (id: ProvinceId | undefined): string => (id === undefined ? '' : (view.provinces[id]?.name ?? ''));
  const at = name(army.at), goal = name(army.path[army.path.length - 1]);
  const h = army.owner === view.me ? hoursLeft(view, army) : null, time = h === null ? '' : ` · ${etaLabel(h)}`;
  if (army.retreating && goal) return `Retreating to ${goal}${time}`;
  if (army.inBattle) return `In battle at ${at}`;
  if (isHolding(army)) return `Holding the road to ${goal}`;
  if (goal) return `To ${goal}${time}`;
  if (army.work) return `${{ entrench: 'Digging in', dig: 'Digging trenches', pave: 'Building a road' }[army.work.kind]} · ${etaLabel((army.work.done - view.tick) / STEPS_PER_HOUR)}`;
  if (army.bombard !== undefined) return `Firing on ${name(army.bombard)}`;
  return at + (army.dugIn ? ' · dug in' : army.patrol ? ' · on patrol' : '');
}

/**
 * The sheet height in px that shows the small army card whole, so no order sits behind a scroll and the map keeps the rest:
 * handle row and frame, the figures, and 50 px a row of buttons; a battle adds the way out of it, several armies in one place the choice between them.
 */
export function armyPeekNeed(view: NationView, army: ArmyView, actions: ArmyAction[]): number {
  const own = army.owner === view.me;
  const buttons = armyButtonCount(view, army, actions) + (own && !army.hero && hasHeroes(eraOf(view.map)) ? 1 : 0);
  return 44 + 8 + 38 + Math.ceil(buttons / 5) * 50 + (own && army.inBattle ? 58 : 0) + (armiesHere(view, army).length > 1 ? 42 : 0) + 6;
}
