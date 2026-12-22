// Desktop: aiming a special order (sail, bombard, build road) at a province of the map. One hook for both apps.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ArmyView, NationView, Order } from '../../sim';
import { armyActions, armyClickOrder, livePick, pickOrder, plainOrder, targetsOf, type ArmyAction, type PickAction, type PickState } from './armyActions';

export interface Pick {
  /** the order being aimed, while the army it belongs to is still the selected one */
  picking: PickAction | null;
  /** the provinces it can end on, to light up on the map */
  candidates: ReadonlySet<number> | undefined;
  /** what the army can be told now (nothing when orders are not allowed) */
  actions: ArmyAction[];
  /** a button of the card: an order without a target is sent at once, one with a target starts (or ends) the pick */
  onAction(action: ArmyAction): void;
  /** a click on a province while picking: the order when it is a valid target; either way the pick ends. False when no pick was on. */
  click(province: number): { order: Order | null } | null;
  /** a click on another army while picking: counts as a click on its province. Null when no pick was on (the caller goes on as usual). */
  clickArmy(clicked: ArmyView): { order: Order | null } | null;
  end(): void;
}

export function usePick(view: NationView | null, army: ArmyView | null, canOrder: boolean, send: (o: Order) => unknown): Pick {
  const [pick, setPick] = useState<PickState | null>(null);
  const live = livePick(pick, army);
  const picking = live && view && canOrder && !army!.inBattle ? live.action : null;
  // closing the card, or selecting another army, ends the pick for good: selecting the first again does not resume it
  useEffect(() => {
    if (pick && !live) setPick(null);
  }, [pick, live]);
  const actions = useMemo(() => (view && army && canOrder ? armyActions(view, army) : []), [view, army, canOrder]);
  const candidates = useMemo(() => (view && army && picking ? new Set(targetsOf(view, army, picking)) : undefined), [view, army, picking]);
  const end = useCallback(() => setPick(null), []);

  const onAction = (action: ArmyAction) => {
    if (!view || !army) return;
    if (action === 'dig' || action === 'stopBombard') return void send(plainOrder(view, army, action));
    if (picking === action) return setPick(null);
    const targets = targetsOf(view, army, action);
    if (!targets.length) return;
    // one end of a track to pave: no need to ask
    if (action === 'pave' && targets.length === 1) {
      const order = pickOrder(view, army, 'pave', targets[0]);
      if (order) void send(order);
      return;
    }
    setPick({ army: army.id, action });
  };
  const click = (province: number) => {
    if (!picking || !view || !army) return null;
    setPick(null);
    return { order: pickOrder(view, army, picking, province) };
  };
  const clickArmy = (clicked: ArmyView) => {
    if (!picking || !view || !army) return null;
    setPick(null);
    return { order: armyClickOrder(view, army, picking, clicked) };
  };
  return { picking, candidates, actions, onAction, click, clickArmy, end };
}
