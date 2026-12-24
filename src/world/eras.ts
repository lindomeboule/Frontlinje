// The times a map can be set in. An era keeps the rules and changes what things are called and look like, and which units and
// buildings there are; the land of a map set in another time has the names of that time.
import type { Building, Recruit } from '../sim/types';
import { WORLD, type World } from './world';

export type Era = 'modern' | 'viking';

/** what there is not in an era: no flying, no steam, nothing under the water. `heroes`: those there are belong to 1910 */
const MISSING: Record<Era, { units: readonly Recruit[]; buildings: readonly Building[]; heroes: boolean }> = {
  modern: { units: [], buildings: [], heroes: false },
  viking: { units: ['train', 'submarine', 'engineer', 'drone', 'scout', 'fighter', 'bomber'], buildings: ['airfield', 'airdefence'], heroes: true },
};
export const hasUnit = (era: Era, u: Recruit): boolean => !MISSING[era].units.includes(u);
export const hasBuilding = (era: Era, b: Building): boolean => !MISSING[era].buildings.includes(b);
export const hasHeroes = (era: Era): boolean => !MISSING[era].heroes;

/** what the land was called about 878, or what fits: only where today's name would be out of place */
const OLD_NAMES: Record<string, string> = {
  London: 'Kent', Midlands: 'Mercia', Yorkshire: 'Jorvik', Ulster: 'Ulaid', Akershus: 'Viken', Kiruna: 'Torne', Reykjavik: 'Reykjavik',
  Uusimaa: 'Nyland', Hanover: 'Eastphalia', Brandenburg: 'Hevellia', Nuremberg: 'Nordgau', Pomerania: 'Rugia', Danzig: 'Pomerelia', Silesia: 'Slezania', Masuria: 'Galindia', Holland: 'Rijnland',
  Muscovy: 'Novgorod', Vitebsk: 'Polotsk', Mogilev: 'Smolensk', Gomel: 'Radimichia', Minsk: 'Dregovichia', Bobruisk: 'Berezina', Pinsk: 'Turov', Grodno: 'Yotvingia', Lida: 'Black Rus', Poltava: 'Ltava',
  Kharkov: 'Donets', Donbas: 'Azov Steppe', Zaporozhye: 'Dnieper Rapids', Kherson: 'Oleshye', Odessa: 'Tyras', Rostov: 'Tmutarakan', Samara: 'Itil', Tallinn: 'Lindanise', Riga: 'Daugava',
  Ankara: 'Ancyra', Kastamonu: 'Paphlagonia', Amasya: 'Armeniakon', Sivas: 'Sebasteia', Konya: 'Iconium', Trebizond: 'Trebizond', Erzurum: 'Theodosiopolis', Diyarbakir: 'Amida',
  Sofia: 'Serdica', Varna: 'Odessos', Dobrich: 'Karvuna', Ruse: 'Drastar', Plovdiv: 'Philippopolis', Burgas: 'Debeltos', Haskovo: 'Zagora', Salonica: 'Thessalonica',
  Budapest: 'Aquincum', Prague: 'Praha', Belgrade: 'Singidun', Bratislava: 'Devin', Budweis: 'Doudleby', Karlsbad: 'Loket', Liberec: 'Lusatia', 'West Pomerania': 'Wolin', 'Greater Poland': 'Gniezno', 'Lesser Poland': 'Wislania',
  Zagreb: 'Sisak', Ljubljana: 'Emona', Maribor: 'Ptuj', 'Novo Mesto': 'Krka', Sarajevo: 'Vrhbosna', 'Banja Luka': 'Vrbas', Podgorica: 'Ribnica', Pristina: 'Ulpiana', Skopje: 'Skupi', Bitola: 'Heraclea', Stip: 'Astibo', Strumica: 'Tiberiopolis', Kumanovo: 'Zegligovo',
  Tirana: 'Dyrrhachion', Durres: 'Kavaja', Fier: 'Apollonia', Gjirokaster: 'Drynos', Subotica: 'Backa', Zrenjanin: 'Tisia', Kragujevac: 'Morava', Uzice: 'Drina', Nis: 'Naissus', Chisinau: 'Etelkoz', Kecskemet: 'Alfold', Debrecen: 'Hajdu', Gyor: 'Arrabona', Pecs: 'Sopianae',
  Klaipeda: 'Memel', Daugavpils: 'Latgale', Jelgava: 'Zemgale', Vilnius: 'Neris',
};
/** the seats of kings and chieftains, by the province (its name today) */
const OLD_CITIES: Record<string, string> = {
  Zealand: 'Lejre', Hordaland: 'Avaldsnes', Svealand: 'Birka', Wessex: 'Winchester', Yorkshire: 'Jorvik', Lothian: 'Edinburgh', Dublin: 'Dyflin', Reykjavik: 'Reykjavik', Paris: 'Paris', Bavaria: 'Regensburg',
  Kiev: 'Kiev', Thrace: 'Constantinople', Varna: 'Pliska', Samara: 'Itil', Friesland: 'Dorestad', Liege: 'Aachen', Lombardy: 'Pavia', Naples: 'Benevento', Sicily: 'Palermo', Provence: 'Arles',
};
const named = new Map(WORLD.provinces.map((p) => [p.name, p.id]));
const seats = new Map(Object.entries(OLD_CITIES).map(([province, city]) => [named.get(province), city]));

/** The same land with the names of the Viking age: a world of its own, so that whatever is kept by world is kept apart. */
export const VIKING_WORLD: World = { ...WORLD, provinces: WORLD.provinces.map((p) => (OLD_NAMES[p.name] ? { ...p, name: OLD_NAMES[p.name] } : p)), nations: WORLD.nations.map(({ city: _city, ...n }) => n) };
/** the town a country is ruled from there, by the number of the province */
export const oldCity = (province: number): string | undefined => seats.get(province);
/** the number of a province by its name today */
export const provinceToday = (name: string): number | undefined => named.get(name);
