// What a nation uses up every day, good by good: its armies eat, its buildings are kept up, its guns, factories and engines are fed.
import { UNIT_HP } from './balance';
import { RESOURCES, UNIT_TYPES, type Army, type Building, type NationId, type Province, type Resource, type UnitType } from './types';

export type Needs = Record<Resource, number>;

/** what a unit eats a day, where it is not 1 */
export const UNIT_FOOD: Partial<Record<UnitType, number>> = { battleship: 2 };
/** a day's use of each unit, besides its food */
export const UNIT_USE: Partial<Record<UnitType, Partial<Needs>>> = { artillery: { iron: 1 }, armored: { iron: 1, oil: 1 }, tank: { iron: 1, oil: 2 }, machinegun: { iron: 1 }, storm: { iron: 1 }, train: { iron: 1, coal: 2 }, ship: { oil: 1 }, destroyer: { coal: 1 }, submarine: { oil: 1 }, battleship: { coal: 3 } };
/** money a day for each unit */
export const UNIT_PAY: Record<UnitType, number> = { infantry: 1, cavalry: 2, artillery: 3, armored: 4, engineer: 1, mountain: 1, machinegun: 2, tank: 8, storm: 3, train: 8, ship: 3, destroyer: 5, submarine: 6, battleship: 15 };
/** a day's use of each building, besides one timber */
export const BUILDING_USE: Partial<Record<Building, Partial<Needs>>> = { factory: { coal: 2 }, railway: { coal: 2 } };

/** what each good is used for, for the player */
export const USED_BY: Record<Resource, string> = {
  food: 'every unit eats 1 a day, battleships 2',
  wood: 'every building needs 1 a day',
  iron: 'artillery, machine guns, stormtroopers, armoured cars, tanks and trains need 1 a day each',
  coal: 'factories, railways and armoured trains need 2 a day each, destroyers 1, battleships 3',
  oil: 'armoured cars, transport ships and submarines need 1 a day each, tanks 2',
};

/** what a unit takes a day in all */
export const unitKeep = (t: UnitType): Partial<Needs> & { money: number } => ({ food: UNIT_FOOD[t] ?? 1, ...UNIT_USE[t], money: UNIT_PAY[t] });

/** what every nation pays its armies a day; with `only`, just that nation's */
export function dailyPay(state: { nations: readonly unknown[]; armies: readonly Pick<Army, 'owner' | 'hp'>[] }, only?: NationId): number[] {
  const out = state.nations.map(() => 0);
  for (const a of state.armies) if (only === undefined || a.owner === only) for (const t of UNIT_TYPES) out[a.owner] += Math.ceil(a.hp[t] / UNIT_HP[t]) * UNIT_PAY[t];
  return out;
}

const none = (): Needs => ({ food: 0, wood: 0, iron: 0, coal: 0, oil: 0 });
const add = (to: Needs, use: Partial<Needs> | undefined, times: number): void => {
  if (use) for (const g of RESOURCES) to[g] += (use[g] ?? 0) * times;
};

/** every nation's use a day; with `only`, just that nation's (the others' are left at nothing) */
export function dailyNeeds(state: { nations: readonly unknown[]; provinces: readonly Pick<Province, 'owner' | 'buildings'>[]; armies: readonly Pick<Army, 'owner' | 'hp'>[] }, only?: NationId): Needs[] {
  const out = state.nations.map(none);
  const of = (nation: NationId): Needs | undefined => (only === undefined || nation === only ? out[nation] : undefined);
  for (const p of state.provinces) {
    const n = of(p.owner);
    if (!n) continue;
    n.wood += p.buildings.length;
    for (const b of p.buildings) add(n, BUILDING_USE[b], 1);
  }
  for (const a of state.armies) {
    const n = of(a.owner);
    if (!n) continue;
    for (const t of UNIT_TYPES) {
      const count = Math.ceil(a.hp[t] / UNIT_HP[t]);
      n.food += count * (UNIT_FOOD[t] ?? 1);
      add(n, UNIT_USE[t], count);
    }
  }
  return out;
}
