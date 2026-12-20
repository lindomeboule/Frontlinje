// The words of the game screens (single player and match): the dialogs, hints and one-line texts. No React.
import { joinNames, theNation } from '../sim/names';
import { unitsText } from './words';

export const MENU = 'Menu';
export const PAUSED = 'PAUSED';
export const NEW_GAME = 'New game';
export const LOOK_AT_MAP = 'Look at the map';
export const UNKNOWN_NATION = 'Unknown country';
export const SOMETHING_WRONG = 'Something went wrong. Try again.';
export const SOMETHING_WRONG_SHORT = 'Something went wrong.';
export const GAME_BROKE = 'The game ran into an error and could not go on. Start a new one.';
export const TO_START = 'To the start screen';
export const CLICK_TO_MARCH = 'Click to march here.';

/** an army marker's tooltip: "Your army: 3 units", "France: 12 units" */
export const armyTitle = (mine: boolean, ownerName: string | undefined, units: number): string =>
  `${mine ? 'Your army' : (ownerName ?? UNKNOWN_NATION)}: ${unitsText(units)}`;

/** how a province stands to the player, or null when it is neither theirs, at war with them nor allied */
export function relationText(mine: boolean, relation: string | null | undefined): string | null {
  if (mine) return 'Your country';
  return relation === 'war' ? 'At war with you' : relation === 'alliance' ? 'Allied' : null;
}

/** the hover line of a province: relation, terrain and resource, joined with dots */
export const provinceHint = (relation: string | null, terrain: string, resource: string): string =>
  [relation, terrain, resource].filter(Boolean).join(' · ');

/** the hover line of a country on the start map */
export const provincesToChoose = (n: number): string => `${n} ${n === 1 ? 'province' : 'provinces'} · click to choose`;

// ---- the end of a single-player game ----
export type EndKind = 'out' | 'won' | 'lost';
export const END_LABEL = 'Game over';

export function endTitle(kind: EndKind, winnerName = ''): string {
  if (kind === 'out') return 'You are out of the game';
  return kind === 'won' ? 'Victory!' : `${theNation(winnerName, true)} has won`;
}

export const endBody = (winner: { name: string; provinces: number } | null, totalProvinces: number): string =>
  winner ? `${theNation(winner.name, true)} holds ${winner.provinces} of ${totalProvinces} provinces.` : 'Your country is no more.';

// ---- a match ----
export const DISCONNECTED = 'Disconnected';
export const PLAY_HERE = 'Play here instead';
export const CONNECTING = 'Connecting…';
export const CONNECTING_MATCH = 'Connecting to the match…';
export const CONNECTION_LOST = 'Lost contact with the server – trying again…';
export const KEEP_PLAYING = 'Keep playing';
export const SCOREBOARD = 'Scoreboard';
export const THE_PAPER = 'The paper';
export const NO_PAPER_THAT_DAY = 'There is no paper for that day.';
export const FIRST_PAPER_COMES = 'The first paper comes when the first day is over.';

/** the ribbon at the end of a match: "The match is over – France and Italy win" */
export function matchOverText(winners: string[]): string {
  if (!winners.length) return 'The match is over – nobody wins';
  return `The match is over – ${joinNames(winners.map((n) => theNation(n)))} ${winners.length > 1 ? 'win' : 'wins'}`;
}

// ---- the start screen ----
export const savedGameText = (nation: string, date: string): string => `Continue as ${theNation(nation)} (${date})`;
export const START_LEAD = 'The world in 1910. Choose your country; the computer leads all the others.';
export const SEARCH_COUNTRIES = 'Search countries…';
export const SEARCH_LABEL = 'Search countries';
export const COUNTRIES_LABEL = 'Countries';
export const NO_SUCH_COUNTRY = 'No country goes by that name.';
export const PLAY_WITH_FRIENDS = 'Play with friends';
export const REPLACES_SAVE = 'A new game replaces the saved one. ';
export const HOW_TO_WIN = "Win by owning 60% of the world's provinces, alone or with allies.";
export const playAs = (name: string): string => `Play as ${theNation(name)}`;
export const provincesShort = (n: number): string => `${n} prov.`;

// ---- the first hint ----
export const YOU_LEAD = 'You lead';
export const HINT_DESKTOP = 'Click your army, then a province, to march. Click a country to open its file. Start time with ▶ or the space bar.';
export const HINT_PHONE = 'Tap your army, then Choose target, to march. Tap a country to open its file. Start time with ▶.';

// ---- the map ----
export const MAP_LABEL = 'World map';
export const ZOOM_IN = 'Zoom in';
export const ZOOM_OUT = 'Zoom out';
export const ZOOM_RESET = 'Show the whole world';
