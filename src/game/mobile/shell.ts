// Pure helpers for the phone shell: army list rows, the home province, and where a map tap goes.
import { isFleet } from '../map/routeOrders';
import { isHolding, rankOf, unitsAtLeast, type ArmyId, type ArmyView, type NationView, type Order, type ProvinceId } from '../../sim';
import type { Selection } from '../input';
import type { SheetStop } from './sheet';
import { etaLabel, hoursLeft } from '../map/marks';
import { marchOdds } from '../map/odds';
import { marchOrders } from '../map/routeOrders';
import type { ArmyAction } from '../map/armyActions';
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

/** the buttons the army card lays out four in a row on a phone, beside the one for a hero: its special orders, halt, split and each merge */
export function armyButtonCount(view: NationView, army: ArmyView, actions: ArmyAction[]): number {
  if (army.owner !== view.me) return 0;
  const partners = !army.path.length && !army.inBattle
    ? view.armies.filter((a) => a.owner === view.me && a.id !== army.id && a.at === army.at && !a.path.length && !a.inBattle).length
    : 0;
  return actions.length + (army.path.length > 1 ? 1 : 0) + (unitsAtLeast(army) >= 2 && !army.path.length ? 1 : 0) + partners;
}

/**
 * The sheet height in px that shows the whole army card at peek, its buttons too, so no order sits behind a scroll:
 * handle row, header (a line more for work or a bombardment under way), the figures, and 56 px a row of buttons.
 */
/** the player's armies that stand in the same place, the given one too, in id order: they lie on each other on the map */
export const armiesHere = (view: NationView, army: ArmyView): ArmyView[] =>
  army.owner !== view.me ? [] : view.armies.filter((a) => a.owner === view.me && a.at === army.at && !a.path.length === !army.path.length).sort((a, b) => a.id - b.id);

export function armyPeekNeed(view: NationView, army: ArmyView, actions: ArmyAction[]): number {
  const buttons = armyButtonCount(view, army, actions), own = army.owner === view.me;
  const rows = Math.ceil((buttons + (own && !army.hero ? 1 : 0)) / 4), hero = own && army.hero ? 72 : 0; // a hero with it has a row of its own
  const lines = (army.work ? 1 : 0) + (army.bombard !== undefined ? 1 : 0);
  const stars = Object.values(army.xp ?? {}).some((xp) => rankOf(xp) > 0) ? 14 : 0;
  const heading = (actions.length ? 26 : 0) + (army.inBattle && own ? 58 : 0);
  const others = armiesHere(view, army).length > 1 ? 50 : 0;
  const move = own && !army.inBattle && !army.retreating && !isFleet(army) ? 25 : 0; // the line on how to send it
  return 44 + 8 + 48 + move + others + lines * 20 + stars + heading + 46 + rows * 56 + hero + 14;
}
