// The world in regions of two or three neighbouring countries: whoever owns every province of one earns more there (see sim/regions.ts).
import { STATES, WORLD, type World } from './world';

/** name, and the countries in it by their name on the world map; the order is what a game's `region` numbers mean, so add at the end only */
const LIST: [string, string[]][] = [
  // Europe
  ['Scandinavia', ['Norway', 'Sweden']],
  ['The Baltic', ['Estonia', 'Latvia', 'Lithuania']],
  ['The British Isles', ['United Kingdom', 'Ireland', 'Iceland']],
  ['The Low Countries', ['Netherlands', 'Belgium', 'Luxembourg']],
  ['The North Sea Coast', ['Germany', 'Denmark']],
  ['Iberia', ['Spain', 'Portugal']],
  ['Gaul and the Alps', ['France', 'Switzerland']],
  ['The Vistula', ['Poland', 'Czechia', 'Slovakia']],
  ['The Danube', ['Austria', 'Hungary']],
  ['The Adriatic', ['Italy', 'Slovenia', 'Croatia']],
  ['Western Balkans', ['Bosnia and Herzegovina', 'Serbia', 'Montenegro']],
  ['Southern Balkans', ['Albania', 'Kosovo', 'North Macedonia']],
  ['The Aegean', ['Greece', 'Bulgaria']],
  ['The Carpathians', ['Romania', 'Moldova']],
  ['The Dnieper', ['Ukraine', 'Belarus']],
  // Asia
  ['Anatolia', ['Turkey', 'Cyprus', 'Northern Cyprus']],
  ['The Caucasus', ['Georgia', 'Armenia', 'Azerbaijan']],
  ['Northern Asia', ['Russia', 'Kazakhstan']],
  ['Turkestan', ['Uzbekistan', 'Turkmenistan']],
  ['The Pamirs', ['Kyrgyzstan', 'Tajikistan', 'Turania']],
  ['The Levant', ['Syria', 'Lebanon', 'Israel']],
  ['Sinai', ['Egypt', 'Palestine', 'Jordan']],
  ['Mesopotamia', ['Iraq', 'Kuwait', 'Iran']],
  ['The Gulf', ['Saudi Arabia', 'Qatar', 'United Arab Emirates']],
  ['Southern Arabia', ['Yemen', 'Oman']],
  ['The Indus', ['Pakistan', 'Afghanistan']],
  ['India and Ceylon', ['India', 'Deccania', 'Sri Lanka']],
  ['The Himalayas', ['Nepal', 'Bhutan']],
  ['The Bay of Bengal', ['Bangladesh', 'Myanmar', 'Thailand']],
  ['China and Formosa', ['China', 'Taiwan']],
  ['The Sea of Japan', ['North Korea', 'South Korea', 'Japan']],
  ['Indochina', ['Vietnam', 'Laos', 'Cambodia']],
  ['The South China Sea', ['Malaysia', 'Brunei', 'Philippines']],
  ['The East Indies', ['Indonesia', 'Timor-Leste']],
  // Oceania
  ['Melanesia', ['Papua New Guinea', 'Solomon Islands']],
  ['The Coral Sea', ['Vanuatu', 'Fiji', 'New Caledonia']],
  ['Australasia', ['Australia', 'Westralia', 'New Zealand']],
  // Africa
  ['The Maghreb', ['Morocco', 'Algeria', 'Western Sahara']],
  ['Tripolitania', ['Tunisia', 'Libya', 'Saharia']],
  ['The Upper Nile', ['Sudan', 'South Sudan']],
  ['The Horn of Africa', ['Somalia', 'Somaliland', 'Djibouti']],
  ['Abyssinia', ['Ethiopia', 'Eritrea']],
  ['The Sahel', ['Mali', 'Niger', 'Burkina Faso']],
  ['Lake Chad', ['Chad', 'Cameroon', 'Central African Republic']],
  ['Senegambia', ['Senegal', 'Gambia', 'Mauritania']],
  ['Upper Guinea', ['Guinea', 'Guinea-Bissau', 'Sierra Leone']],
  ['The Pepper Coast', ['Liberia', 'Ivory Coast']],
  ['The Gold Coast', ['Ghana', 'Togo']],
  ['The Bight of Benin', ['Benin', 'Nigeria']],
  ['The Gulf of Guinea', ['Gabon', 'Equatorial Guinea', 'Congo']],
  ['The Congo Basin', ['DR Congo', 'Angola', 'Kasavia']],
  ['The Great Lakes', ['Uganda', 'Rwanda', 'Burundi']],
  ['East Africa', ['Kenya', 'Tanzania']],
  ['The Zambezi', ['Zambia', 'Malawi', 'Zimbabwe']],
  ['The Mozambique Channel', ['Mozambique', 'Madagascar']],
  ['The Kalahari', ['Botswana', 'Namibia']],
  ['The Cape', ['South Africa', 'Lesotho', 'Eswatini']],
  // the Americas
  ['The Arctic North', ['Canada', 'Greenland', 'Rupertia']],
  ['The Gulf Stream', ['USA', 'Bahamas', 'Cascadia']],
  ['Mesoamerica', ['Mexico', 'Belize', 'Guatemala']],
  ['Central America', ['Honduras', 'El Salvador', 'Nicaragua']],
  ['The Isthmus', ['Costa Rica', 'Panama']],
  ['The Greater Antilles', ['Cuba', 'Jamaica']],
  ['Hispaniola', ['Haiti', 'Dominican Republic', 'Puerto Rico']],
  ['The Orinoco', ['Venezuela', 'Trinidad and Tobago']],
  ['The Guianas', ['Guyana', 'Suriname']],
  ['The Northern Andes', ['Colombia', 'Ecuador']],
  ['The Andes', ['Peru', 'Bolivia', 'Chile']],
  ['Brazil and Paraguay', ['Brazil', 'Paraguay', 'Amazonia']],
  ['The River Plate', ['Argentina', 'Uruguay']],
  // with the countries made up for the game
  ['The Gulf of Bothnia', ['Finland', 'Lapponia']],
  ['The Far East', ['Sibiria', 'Amuria', 'Mongolia']],
  ['The Far South', ['Patagonia', 'Falkland Islands']],
];

/** the regions of the map of the states and Central America, numbered on after the world's */
const STATE_LIST: [string, string[]][] = [
  ['New England', ['Maine', 'New Hampshire', 'Vermont', 'Massachusetts', 'Rhode Island', 'Connecticut']],
  ['The Mid-Atlantic', ['New York', 'New Jersey', 'Pennsylvania']],
  ['The Chesapeake', ['Delaware', 'Maryland', 'Virginia', 'West Virginia']],
  ['The Atlantic South', ['North Carolina', 'South Carolina', 'Georgia', 'Florida']],
  ['The Deep South', ['Alabama', 'Mississippi', 'Louisiana']],
  ['The Upper South', ['Tennessee', 'Kentucky', 'Arkansas']],
  ['The Ohio Country', ['Ohio', 'Indiana', 'Illinois']],
  ['The Lake States', ['Michigan', 'Wisconsin', 'Minnesota']],
  ['The Corn Belt', ['Iowa', 'Missouri']],
  ['The Northern Plains', ['North Dakota', 'South Dakota']],
  ['The Central Plains', ['Nebraska', 'Kansas']],
  ['The Southern Plains', ['Oklahoma', 'Texas']],
  ['The Big Sky', ['Montana', 'Wyoming', 'Idaho']],
  ['The Rockies', ['Colorado', 'Utah']],
  ['The Desert Southwest', ['Arizona', 'New Mexico']],
  ['The Golden Coast', ['California', 'Nevada']],
  ['The Pacific Northwest', ['Washington', 'Oregon']],
  ['The Maya Lands', ['Mexico', 'Guatemala', 'Belize']],
  ['The Volcano Coast', ['Honduras', 'El Salvador', 'Nicaragua']],
  ['The Canal', ['Costa Rica', 'Panama']],
];

export interface Region {
  id: number;
  name: string;
  /** on its own map */
  nations: number[];
}

const nationId = new Map(WORLD.nations.map((n, i) => [n.name, i]));
const WORLD_REGIONS: Region[] = LIST.map(([name, nations], id) => ({ id, name, nations: nations.flatMap((n) => nationId.get(n) ?? []) }));
const STATE_REGIONS: Region[] = STATE_LIST.map(([name, nations], i) => ({ id: LIST.length + i, name, nations: nations.map((n) => STATES.nations.findIndex((s) => s.name === n)) }));
/** every region of every map; the id is the place in the list */
export const REGIONS: Region[] = [...WORLD_REGIONS, ...STATE_REGIONS];

/** the region of every province of the world map (-1: none) */
const regionsOn = (world: World, regions: Region[]): number[] => {
  const of = new Map(regions.flatMap((r) => r.nations.map((n) => [n, r.id] as const)));
  return world.provinces.map((p) => of.get(p.nation) ?? -1);
};
export const REGION_OF_PROVINCE: number[] = regionsOn(WORLD, WORLD_REGIONS);
/** the same on the map of the states and Central America */
export const REGION_OF_STATE_PROVINCE: number[] = regionsOn(STATES, STATE_REGIONS);

export const regionName = (id: number): string => REGIONS[id]?.name ?? '';
