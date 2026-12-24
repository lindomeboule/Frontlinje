// Which special orders an army can be given, and the provinces they can be aimed at. Pure, and shared by the desktop card
// and the phone sheet. It mirrors the sim's checks (orders.ts, sea.ts, works.ts) on what a view shows, like mobile/rules.ts `canEnter`.
import { inEra } from '../era';
import { inTime } from '../realTime';
import { PATROL_KM, BOMBARD_KM, ENTRENCH_PERCENT, ENTRENCH_STEPS, FIELDWORKS_DEFENSE, FORCED_LOSS_PERCENT, FORCED_PACE_PERCENT, SHIP_CAPACITY, STEPS_PER_HOUR } from '../../sim/balance';
import { attackable } from './surprise';
import { isPaved } from '../../sim/tracks';
import { LAND_UNIT_TYPES, WARSHIPS, UNIT_TYPES, type ArmyView, type NationView, type Order, type ProvinceId } from '../../sim';

export type ArmyAction = 'sail' | 'bombard' | 'stopBombard' | 'dig' | 'pave' | 'entrench' | 'force' | 'calm' | 'patrol' | 'stopPatrol';

/** the orders given at once, without a target */
export type PlainAction = Exclude<ArmyAction, PickAction>;
export const isPlain = (a: ArmyAction): a is PlainAction => a !== 'sail' && a !== 'bombard' && a !== 'pave';

/** what a button does, where its name does not say it all */
export const ACTION_TIP: Partial<Record<ArmyAction, string>> = inEra<Partial<Record<ArmyAction, string>>>({
  dig: `Engineers dig field works here: ${FIELDWORKS_DEFENSE}% less damage for whoever holds the province.`,
  get entrench() { return `Takes ${inTime(ENTRENCH_STEPS / STEPS_PER_HOUR)}. The army takes ${ENTRENCH_PERCENT}% less damage until it moves.`; },
  get force() { return `${FORCED_PACE_PERCENT - 100}% faster, but the army loses ${FORCED_LOSS_PERCENT}% of its hp for every ${inTime(6)} on the march.`; },
  calm: 'Marches at its usual pace again.',
  patrol: `The warships stay in port and fight every enemy at sea within ${PATROL_KM} km. Submarines are found only by destroyers.`,
  stopPatrol: 'The warships rest in port and fight nobody at sea.',
}, { viking: { patrol: `The ships stay in port and fight every enemy at sea within ${PATROL_KM} km.` } });

/** the orders that need a province picked on the map */
export type PickAction = 'sail' | 'bombard' | 'pave';

export const ACTION_LABEL: Record<ArmyAction, string> = inEra<Record<ArmyAction, string>>({
  sail: 'Sail to…',
  bombard: 'Bombard',
  stopBombard: 'Stop bombarding',
  dig: 'Dig trenches',
  entrench: 'Dig in',
  force: 'Forced march',
  calm: 'Usual pace',
  patrol: 'Patrol',
  stopPatrol: 'Stop patrol',
  pave: 'Build road',
}, { viking: { bombard: 'Plunder', stopBombard: 'Stop plundering' } });

/** what the card says while a province is being picked: desktop clicks, the phone taps */
export const PICK_HINT: Record<PickAction, { click: string; tap: string }> = inEra<Record<PickAction, { click: string; tap: string }>>({
  sail: { click: 'Click the coast to sail to.', tap: 'Tap the coast to sail to' },
  bombard: { click: 'Click the enemy coast to bombard.', tap: 'Tap the enemy coast to bombard' },
  pave: { click: 'Click the other end of the track.', tap: 'Tap the other end of the track' },
}, { viking: { bombard: { click: 'Click the enemy coast to plunder.', tap: 'Tap the enemy coast to plunder' } } });

/** what a tap on a province that is no target says (the phone's target sheet) */
export const PICK_REFUSED: Record<PickAction, string> = inEra<Record<PickAction, string>>({
  sail: "The ships can't sail there.",
  bombard: "The ships can't shell that coast.",
  pave: "There's no track to build a road on there.",
}, { viking: { bombard: "The ships can't plunder that coast." } });

type Pt = [number, number];

const owns = (view: NationView, army: ArmyView): boolean => army.owner === view.me;
const count = (army: ArmyView, type: (typeof UNIT_TYPES)[number]): number => army.composition?.[type] ?? 0;
const landUnits = (army: ArmyView): number => LAND_UNIT_TYPES.reduce((n, t) => n + count(army, t), 0);

const warships = (army: ArmyView): number => WARSHIPS.reduce((n, t) => n + count(army, t), 0);

/** own land, or land it may go to: also that of a country at peace, as an attack without warning (the player is asked first) */
function mayEnter(view: NationView, army: ArmyView, to: ProvinceId): boolean {
  const owner = view.provinces[to].owner;
  return owner === view.me || view.nations[owner]?.relation !== 'peace' || (landUnits(army) > 0 && attackable(view, owner));
}

const near = (a: Pt, b: Pt, km: number): boolean => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 <= km * km;

/** where the fleet is, in whole km (the sim's `armyPosition`): its province, or along the straight line to the next step */
function position(view: NationView, army: ArmyView): Pt {
  const from = view.provinces[army.at].center;
  if (!army.path.length || army.stepM <= 0) return [from[0], from[1]];
  const to = view.provinces[army.path[0]].center;
  const done = Math.min(army.stepM, Math.max(0, army.progressM));
  return [from[0] + Math.round(((to[0] - from[0]) * done) / army.stepM), from[1] + Math.round(((to[1] - from[1]) * done) / army.stepM)];
}

/** the coasts the fleet can reach or shell (the sim's `seaReach`) */
function reach(view: NationView, army: ArmyView): Set<ProvinceId> {
  const out = new Set<ProvinceId>();
  const add = (id: ProvinceId) => {
    const p = view.provinces[id];
    if (p?.terrain !== 'coast') return;
    out.add(id);
    for (const s of p.sails ?? []) out.add(s);
  };
  if (!army.path.length) add(army.at);
  else if (army.atSea) {
    add(army.at);
    add(army.path[0]);
  }
  return out;
}

/** the coasts a fleet standing in port can sail to: the port's `sails`, where the ships can carry every land unit and the land may be entered */
export function sailTargets(view: NationView, army: ArmyView): ProvinceId[] {
  if (!owns(view, army) || army.inBattle || army.path.length) return [];
  const ships = count(army, 'ship');
  if (count(army, 'train') > 0) return []; // a train goes nowhere by sea
  if (ships + warships(army) < 1 || ships * SHIP_CAPACITY < landUnits(army)) return [];
  const port = view.provinces[army.at];
  if (port.terrain !== 'coast') return [];
  return (port.sails ?? []).filter((to) => view.provinces[to] && mayEnter(view, army, to));
}

/** the enemy coasts the fleet can shell from where it is: on its sea, within BOMBARD_KM */
export function bombardTargets(view: NationView, army: ArmyView): ProvinceId[] {
  if (!owns(view, army) || army.inBattle || count(army, 'battleship') < 1) return [];
  const at = position(view, army);
  return [...reach(view, army)]
    .filter((id) => {
      const p = view.provinces[id];
      return p.terrain === 'coast' && view.nations[p.owner]?.relation === 'war' && near(p.center, at, BOMBARD_KM);
    })
    .sort((a, b) => a - b);
}

/** the neighbours reached by a track from where the army stands that is not yet a road */
export function paveTargets(view: NationView, army: ArmyView): ProvinceId[] {
  if (!owns(view, army) || army.inBattle || army.path.length || count(army, 'engineer') < 1) return [];
  return view.provinces[army.at].neighbors.filter((e) => e.track && !e.sea && !isPaved(view.paved, army.at, e.to)).map((e) => e.to);
}

/** the special orders the army can be given now; only for an own army (a bombardment can be stopped in battle too) */
export function armyActions(view: NationView, army: ArmyView): ArmyAction[] {
  if (!owns(view, army)) return [];
  const out: ArmyAction[] = [];
  if (army.bombard !== undefined) out.push('stopBombard');
  if (army.inBattle || army.retreating) return out;
  if (sailTargets(view, army).length) out.push('sail');
  if (bombardTargets(view, army).length) out.push('bombard');
  const here = view.provinces[army.at];
  if (!army.path.length && here.terrain === 'coast' && !landUnits(army) && warships(army)) out.push(army.patrol ? 'stopPatrol' : 'patrol');
  const friendly = here.owner === view.me || view.nations[here.owner]?.relation === 'alliance';
  // the work under way is not offered again: a second order would restart its clock
  if (!army.path.length && count(army, 'engineer') > 0 && friendly && !here.fieldworks && army.work?.kind !== 'dig') out.push('dig');
  if (!army.path.length && landUnits(army) > 0 && !army.dugIn && army.work?.kind !== 'entrench') out.push('entrench');
  if (landUnits(army) > 0) out.push(army.forced ? 'calm' : 'force');
  if (paveTargets(view, army).length && army.work?.kind !== 'pave') out.push('pave');
  return out;
}

/** the provinces a pick can end on */
export function targetsOf(view: NationView, army: ArmyView, action: PickAction): ProvinceId[] {
  return action === 'sail' ? sailTargets(view, army) : action === 'bombard' ? bombardTargets(view, army) : paveTargets(view, army);
}

/** the order for picking `province` with `action`, or null when it is not a valid target */
export function pickOrder(view: NationView, army: ArmyView, action: PickAction, province: ProvinceId): Order | null {
  if (!targetsOf(view, army, action).includes(province)) return null;
  const base = { nation: view.me, army: army.id };
  return action === 'sail' ? { type: 'sail', ...base, to: province } : action === 'bombard' ? { type: 'bombard', ...base, target: province } : { type: 'pave', ...base, to: province };
}

/** the order for an action that needs no pick (`dig`, `stopBombard`) */
export function plainOrder(view: NationView, army: ArmyView, action: PlainAction): Order {
  const base = { nation: view.me, army: army.id };
  if (action === 'force' || action === 'calm') return { type: 'pace', ...base, forced: action === 'force' };
  if (action === 'patrol' || action === 'stopPatrol') return { type: 'patrol', ...base, on: action === 'patrol' };
  if (action === 'entrench') return { type: 'entrench', ...base };
  return action === 'dig' ? { type: 'dig', ...base } : { type: 'bombard', ...base, target: null };
}

/** an aim in progress: the order and the army it was started for */
export interface PickState {
  army: number;
  action: PickAction;
}

/** the pick, if its army is still the selected one; a pick never outlives a deselection or another selection */
export function livePick(pick: PickState | null, army: Pick<ArmyView, 'id'> | null): PickState | null {
  return pick && army && pick.army === army.id ? pick : null;
}

/** a click on an army while aiming counts as a click on the province it stands in: the order if that is a target, else none (never a march) */
export function armyClickOrder(view: NationView, army: ArmyView, action: PickAction, clicked: Pick<ArmyView, 'at'>): Order | null {
  return pickOrder(view, army, action, clicked.at);
}
