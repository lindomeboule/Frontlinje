// The world in regions of two or three neighbouring countries: whoever owns every province of one earns more there (see sim/regions.ts).
import { WORLD } from './world';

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

export interface Region {
  id: number;
  name: string;
  nations: number[];
}

const nationId = new Map(WORLD.nations.map((n, i) => [n.name, i]));
export const REGIONS: Region[] = LIST.map(([name, nations], id) => ({ id, name, nations: nations.flatMap((n) => nationId.get(n) ?? []) }));

/** the region of every province of the world map (-1: none) */
export const REGION_OF_PROVINCE: number[] = (() => {
  const of = new Map(REGIONS.flatMap((r) => r.nations.map((n) => [n, r.id] as const)));
  return WORLD.provinces.map((p) => of.get(p.nation) ?? -1);
})();

export const regionName = (id: number): string => REGIONS[id]?.name ?? '';
