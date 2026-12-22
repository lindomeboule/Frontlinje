import type { Building, Resource, UnitType } from '../sim';

export const UNIT_NAME: Record<UnitType, string> = { infantry: 'infantry', cavalry: 'cavalry', artillery: 'artillery', armored: 'armoured car', engineer: 'engineer', mountain: 'mountain trooper', ship: 'transport ship' };
export const BUILDING_NAME: Record<Building, string> = { barracks: 'barracks', factory: 'factory', fortress: 'fortress', railway: 'railway', harbour: 'harbour' };
export const BUILDING_ICON: Record<Building, string> = { barracks: '⚑', factory: '⚙', fortress: '♜', railway: '≡', harbour: '⚓' };
export const BUILDING_HELP: Record<Building, string> = {
  barracks: 'Lets you recruit infantry, cavalry, engineers and mountain troops here.',
  factory: "Lets you recruit artillery and armoured cars here and gives 50% more of the province's resource.",
  fortress: 'Your armies here take 40% less damage.',
  railway: 'Your armies leave the province twice as fast.',
  harbour: 'Lets you build transport ships here. Coastal provinces only.',
};
/** what each unit is for, in a few words */
export const UNIT_HELP: Record<UnitType, string> = {
  infantry: 'Cheap and steady. Good at holding land.',
  cavalry: 'Fast. Good for quick attacks.',
  artillery: 'Hits hard, moves slowly.',
  armored: 'Strong and quick, but dear.',
  engineer: 'Bridges rivers, digs in and builds roads.',
  mountain: 'Best in mountains and forests.',
  ship: 'Carries 10 units over the sea.',
};
export const STOCK_NAME: Record<Resource | 'money', string> = { food: 'food', wood: 'timber', iron: 'iron', coal: 'coal', oil: 'oil', money: 'money' };
export const STOCK_ICON: Record<Resource | 'money', string> = { food: '🌾', wood: '🪵', iron: '⛏', coal: '⚫', oil: '🛢', money: '💰' };

/** the words used for each kind of proposal or treaty in a sentence ("proposes an alliance", "agreed on peace") */
export const TREATY_NAME: Record<'peace' | 'passage' | 'alliance' | 'trade', string> = {
  peace: 'peace',
  passage: 'right of passage',
  alliance: 'an alliance',
  trade: 'trade',
};
export const RELATION_NAME: Record<'war' | 'peace' | 'passage' | 'alliance', string> = {
  war: 'War',
  peace: 'Peace',
  passage: 'Right of passage',
  alliance: 'Alliance',
};

/** "1 unit", "3 units" */
export const unitsText = (n: number): string => `${n} ${n === 1 ? 'unit' : 'units'}`;

const UNIT_PLURAL: Record<UnitType, string> = { infantry: 'infantry', cavalry: 'cavalry', artillery: 'artillery', armored: 'armoured cars', engineer: 'engineers', mountain: 'mountain troops', ship: 'transport ships' };

/** "1 armoured car", "3 armoured cars", "40 infantry" */
export const unitNamed = (type: UnitType, n: number): string => `${n} ${n === 1 ? UNIT_NAME[type] : UNIT_PLURAL[type]}`;
