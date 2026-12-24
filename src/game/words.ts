import { eraNow, inEra } from './era';
import { hasUnit } from '../world/eras';
import { inTime } from './realTime';
import { joinNames } from '../sim/names';
import { AIR_DEFENCE_PERCENT, DRONE_RANGE_KM, FACTORY_COUNTRY_PERCENT, FACTORY_PERCENT, FORTRESS_PERCENT, HOSPITAL_MORALE, RAILWAY_PERCENT, RECRUIT_PERCENT, STRONG_AGAINST, TRADE_PERCENT, WORKS_PERCENT, WARSHIPS, isPlane, type PlaneType, type HeroId, type SpyMission, type Building, type Recruit, type Resource, type UnitType } from '../sim';
import { SABOTAGE_PERCENT, SPY_MORALE, HERO_PERCENT, AIRFIELD_PLANES, PLANES, SCOUTED_HOURS, BOMBARD_KM, STORM_PERCENT } from '../sim/balance';
import { ATTACK_PER_UNIT, DEFENSE_PER_UNIT } from '../sim/balance';

export const UNIT_NAME: Record<Recruit, string> = inEra({ hero: 'hero', machinegun: 'machine gun', tank: 'tank', storm: 'stormtrooper', train: 'armoured train', drone: 'drone', infantry: 'infantry', cavalry: 'cavalry', artillery: 'artillery', armored: 'armoured car', engineer: 'engineer', mountain: 'mountain trooper', ship: 'transport ship', destroyer: 'destroyer', submarine: 'submarine', battleship: 'battleship', scout: 'scout plane', fighter: 'fighter', bomber: 'bomber' }, { viking: { infantry: 'warrior', cavalry: 'rider', mountain: 'hunter', machinegun: 'archer', storm: 'berserker', artillery: 'catapult', armored: 'mailed rider', tank: 'housecarl', ship: 'knarr', destroyer: 'longship', battleship: 'dragon ship' } });
export const BUILDING_NAME: Record<Building, string> = inEra({ barracks: 'barracks', factory: 'factory', fortress: 'fortress', railway: 'railway', harbour: 'harbour', works: 'farm or mine', trade: 'trading house', hospital: 'hospital', airdefence: 'air defence', airfield: 'airfield' }, { viking: { barracks: 'longhouse', factory: 'smithy', fortress: 'ring fort', railway: 'stable', harbour: 'boathouse', trade: 'market', hospital: 'healer' } });
const WORKS_NAME: Record<Resource, string> = inEra({ food: 'farm', wood: 'sawmill', iron: 'iron mine', coal: 'coal mine', oil: 'oil well' }, { viking: { wood: 'woodcutter', iron: 'bog iron pit', coal: 'quarry', oil: 'trapper' } });
/** what a building is called where it stands: a farm on farmland, a mine where there is ore */
export const buildingName = (b: Building, land: Resource): string => (b === 'works' ? WORKS_NAME[land] : BUILDING_NAME[b]);
export const BUILDING_ICON: Record<Building, string> = { barracks: '⚑', factory: '⚙', fortress: '♜', railway: '≡', harbour: '⚓', works: '⚒', trade: '⚖', hospital: '✚', airdefence: '⌃', airfield: '✈' };
const UNLOCKS = inEra<Record<'airfield' | 'harbour' | 'factory' | 'barracks', string[]>>({ airfield: ['', 'fighters', 'bombers', ''], harbour: ['', 'destroyers', 'submarines', 'battleships'], factory: ['', 'armoured cars', 'tanks', 'drones'], barracks: ['', 'machine guns', '', ''] }, { viking: { harbour: ['', 'longships', '', 'dragon ships'], factory: ['', 'mailed riders', 'housecarls', ''], barracks: ['', 'archers', '', ''] } });
/** what a building gives at a level (1–4) */
const unlocks = (b: 'factory' | 'barracks' | 'harbour' | 'airfield', i: number): string => (UNLOCKS[b][i] ? ` Unlocks ${UNLOCKS[b][i]}.` : '');
export function buildingHelp(b: Building, level: number): string {
  const i = level - 1, faster = level > 1 ? `${100 - RECRUIT_PERCENT[i]}% faster` : '';
  switch (b) {
    case 'barracks': return level === 1 ? `Lets you recruit ${UNIT_PLURAL.infantry}, ${UNIT_PLURAL.cavalry} and ${UNIT_PLURAL.mountain} here.` : `Its units are recruited ${faster}.${unlocks('barracks', i)}`;
    case 'factory': return `${FACTORY_PERCENT[i]}% more goods here and ${FACTORY_COUNTRY_PERCENT * level}% in the whole country.${level === 1 ? ` Lets you recruit ${UNIT_PLURAL.artillery} here.` : ` Its units are made ${faster}.${unlocks('factory', i)}`}`;
    case 'fortress': return `Your armies here take ${FORTRESS_PERCENT[i]}% less damage.`;
    case 'railway': return `Your armies leave the province ${level === 1 ? 'twice' : `${RAILWAY_PERCENT[i] / 100} times`} as fast.`;
    case 'harbour': return faster ? `Ships are built ${faster}.${unlocks('harbour', i)}` : `Lets you build ${UNIT_PLURAL.ship} here.`;
    case 'works': return `${WORKS_PERCENT[i]}% more goods from the land.`;
    case 'trade': return `${TRADE_PERCENT[i]}% more money from the province.`;
    case 'airdefence': return `Shoots down ${AIR_DEFENCE_PERCENT[i]}% of the drones sent here, and about half as many planes.`;
    case 'airfield': return `Room for ${AIRFIELD_PLANES * level} planes, mended every day. ${faster ? `Planes are built ${faster}.${unlocks('airfield', i)}` : 'Lets you build scout planes here.'}`;
    case 'hospital': return `Morale here can rise to ${HOSPITAL_MORALE[i]}%, and wounded units that rest here are healed.`;
  }
}
/** what each unit is for, in a few words */
export const UNIT_HELP: Record<Recruit, string> = inEra({
  machinegun: 'Slow, but holds its ground.',
  tank: 'The strongest there is. Slow, dear and thirsty.',
  storm: 'Gets past half of a fortress or trench.',
  train: 'Strong and quick, but only between your own provinces with a railway.',
  hero: 'Strong and quick on its own. Takes towns too.',
  drone: `Flies once, up to ${DRONE_RANGE_KM} km, and damages a building in an enemy province.`,
  infantry: 'Cheap and steady. Good at holding land.',
  cavalry: 'Fast. Good for quick attacks.',
  artillery: 'Hits hard, moves slowly.',
  armored: 'Strong and quick, but dear.',
  engineer: 'Bridges rivers, digs in and builds roads.',
  mountain: 'Best in mountains and forests.',
  ship: 'Carries 10 units over the sea.',
  destroyer: 'Fast. Finds submarines and guards your transports.',
  submarine: 'Hidden until it is close. Sinks transports and battleships.',
  battleship: 'Rules the sea and shells the coast.',
  scout: 'Shows what is hidden in the fog.',
  fighter: 'Shoots down planes and drones, and escorts your bombers.',
  bomber: 'Hits troops and buildings, and comes home again.',
}, { viking: { tank: 'The strongest there is. Slow and dear.', battleship: 'Rules the sea and plunders the coast.', destroyer: 'Fast. Guards your cargo ships and hunts others.' } });
/** one short line about a unit, for what its values do not say */
export const UNIT_NOTE: Partial<Record<Recruit, string>> = inEra<Partial<Record<Recruit, string>>>({
  cavalry: 'Twice as fast on the march',
  artillery: 'Slow',
  armored: 'The fastest on roads',
  engineer: 'Bridges rivers, digs in, builds roads',
  mountain: 'Twice as strong in mountains and forests',
  machinegun: 'Slow',
  tank: 'Slow',
  storm: `Gets past ${STORM_PERCENT}% of the cover of forts and trenches`,
  train: 'Only between your own provinces with a railway',
  ship: 'Carries 10 units over the sea',
  destroyer: 'Fast. Finds submarines',
  submarine: 'Hidden until it is close',
  battleship: `Shells coasts within ${BOMBARD_KM} km`,
  get scout() { return `Shows the land round its target for ${inTime(SCOUTED_HOURS)}. Reaches ${PLANES.scout.km} km`; },
  fighter: `Can patrol from its airfield. Reaches ${PLANES.fighter.km} km`,
  bomber: `Hits troops and buildings. Reaches ${PLANES.bomber.km} km`,
  drone: `Damages an enemy building within ${DRONE_RANGE_KM} km. Flies once.`,
}, { viking: { destroyer: 'Fast', battleship: `Plunders coasts within ${BOMBARD_KM} km` } });
export const STOCK_NAME: Record<Resource | 'money', string> = inEra({ food: 'food', wood: 'timber', iron: 'iron', coal: 'coal', oil: 'oil', money: 'money' }, { viking: { coal: 'stone', oil: 'furs' } });
export const STOCK_ICON: Record<Resource | 'money', string> = { food: '🌾', wood: '🪵', iron: '⛏', coal: '⚫', oil: '🛢', money: '💰' };

/** the words used for each kind of proposal or treaty in a sentence ("proposes an alliance", "agreed on peace") */
export const TREATY_NAME: Record<'peace' | 'passage' | 'alliance' | 'trade' | 'pact', string> = {
  pact: 'a promise of peace',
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

/** "Attack 5 · defence 2 · strong against infantry, armoured cars and tanks" */
export function strengthText(u: Recruit): string {
  if (u === 'drone') return 'Air defence can shoot it down';
  if (isPlane(u)) return `Attack ${PLANES[u].attack} · defence ${PLANES[u].defence}${u === 'fighter' ? ' · strong against scout planes, bombers and drones' : ''}`;
  const good = STRONG_AGAINST[u].filter((t) => hasUnit(eraNow(), t)).map((t) => UNIT_PLURAL[t]);
  const against = good.length ? ` · strong against ${joinNames(good)}${u === 'mountain' ? ' in mountains' : ''}` : '';
  return u === 'ship' ? 'Carries, does not fight on land' : `${WARSHIPS.includes(u) ? 'At sea: attack' : 'Attack'} ${ATTACK_PER_UNIT[u]} · defence ${DEFENSE_PER_UNIT[u]}${u === 'mountain' ? ', twice that in mountains and forests' : ''}${against}`;
}

/** "1 unit", "3 units" */
export const unitsText = (n: number): string => `${n} ${n === 1 ? 'unit' : 'units'}`;

const UNIT_PLURAL: Record<UnitType, string> = inEra({ hero: 'heroes', machinegun: 'machine guns', tank: 'tanks', storm: 'stormtroopers', train: 'armoured trains', infantry: 'infantry', cavalry: 'cavalry', artillery: 'artillery', armored: 'armoured cars', engineer: 'engineers', mountain: 'mountain troops', ship: 'transport ships', destroyer: 'destroyers', submarine: 'submarines', battleship: 'battleships' }, { viking: { infantry: 'warriors', cavalry: 'riders', mountain: 'hunters', machinegun: 'archers', storm: 'berserkers', artillery: 'catapults', armored: 'mailed riders', tank: 'housecarls', ship: 'knarrs', destroyer: 'longships', battleship: 'dragon ships' } });

export const MISSION_NAME: Record<SpyMission, string> = { watch: 'Watch the armies', books: 'Read the books', sabotage: 'Sabotage', unrest: 'Stir up unrest' };
export const MISSION_HELP: Record<SpyMission, string> = {
  watch: 'Shows all its armies on the map, and what they are made of.',
  books: 'Shows its stores, income, heroes and what it is making, under Economy.',
  sabotage: `${SABOTAGE_PERCENT}% chance each day that a building loses a level.`,
  unrest: `Morale falls by ${SPY_MORALE} each day in one of its provinces.`,
};
const more = (percent: number): number => percent - 100;
export const HERO_NAME: Record<HeroId, string> = {
  falk: 'Marshal Falk', orlov: 'Count Orlov', brandt: 'Colonel Brandt', moreau: 'Captain Moreau', lindqvist: 'Engineer Lindqvist', hale: 'Admiral Hale', stahl: 'Major Stahl',
  clara: 'Sister Clara', shadow: 'The Shadow', varga: 'Commandant Varga', finch: 'Mayor Finch', okoye: 'Master Builder Okoye', ruiz: 'Sergeant Ruiz', vega: 'Lieutenant Vega',
};
/** the one thing each is good at */
export const HERO_BONUS: Record<HeroId, string> = {
  falk: `The army marches ${more(HERO_PERCENT.falk)}% faster`,
  orlov: `Cavalry fights ${more(HERO_PERCENT.orlov)}% harder`,
  brandt: `Artillery fights ${more(HERO_PERCENT.brandt)}% harder`,
  moreau: `Infantry fights ${more(HERO_PERCENT.moreau)}% harder`,
  lindqvist: 'Rivers neither slow the army nor weaken its attack',
  hale: `The fleet sails ${more(HERO_PERCENT.haleSpeed)}% faster and fights ${more(HERO_PERCENT.hale)}% harder`,
  stahl: `Armoured cars and tanks take ${more(HERO_PERCENT.stahl)}% more damage before they are lost`,
  clara: 'Wounded units are healed every day, in the field too',
  shadow: 'Enemies do not see the army until it stops or fights',
  varga: `Your armies defend the province ${more(HERO_PERCENT.varga)}% harder`,
  finch: 'The province gives twice as much goods and money',
  okoye: 'What you start to build here takes half the time',
  ruiz: 'What you start to recruit here takes half the time',
  vega: `Planes from the airfield here strike ${more(HERO_PERCENT.vega)}% harder`,
};

/** "1 bomber", "3 scout planes" */
export const planesNamed = (type: PlaneType, n: number): string => `${n} ${UNIT_NAME[type]}${n === 1 ? '' : 's'}`;

/** "1 armoured car", "3 armoured cars", "40 infantry" */
export const unitNamed = (type: UnitType, n: number): string => `${n} ${n === 1 ? UNIT_NAME[type] : UNIT_PLURAL[type]}`;
