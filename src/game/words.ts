import type { Building, Resource, UnitType } from '../sim';

export const UNIT_NAME: Record<UnitType, string> = { infantry: 'infanteri', cavalry: 'kavalleri', artillery: 'artilleri', armored: 'pansarbil' };
export const BUILDING_NAME: Record<Building, string> = { barracks: 'kasern', factory: 'fabrik', fortress: 'fästning', railway: 'järnväg' };
export const BUILDING_ICON: Record<Building, string> = { barracks: '⚑', factory: '⚙', fortress: '♜', railway: '≡' };
export const BUILDING_HELP: Record<Building, string> = {
  barracks: 'Låter dig rekrytera infanteri och kavalleri här.',
  factory: 'Låter dig rekrytera artilleri och pansarbil här och ger 50 % mer av provinsens resurs.',
  fortress: 'Dina arméer här tar 40 % mindre skada.',
  railway: 'Dina arméer lämnar provinsen dubbelt så fort.',
};
export const STOCK_NAME: Record<Resource | 'money', string> = { food: 'mat', wood: 'virke', iron: 'järn', coal: 'kol', oil: 'olja', money: 'pengar' };
export const STOCK_ICON: Record<Resource | 'money', string> = { food: '🌾', wood: '🪵', iron: '⛏', coal: '⚫', oil: '🛢', money: '💰' };

/** the words used for each kind of proposal or treaty in a sentence */
export const TREATY_NAME: Record<'peace' | 'passage' | 'alliance' | 'trade', string> = {
  peace: 'fred',
  passage: 'genomfartsrätt',
  alliance: 'allians',
  trade: 'handel',
};
export const RELATION_NAME: Record<'war' | 'peace' | 'passage' | 'alliance', string> = {
  war: 'Krig',
  peace: 'Fred',
  passage: 'Genomfartsrätt',
  alliance: 'Allians',
};
