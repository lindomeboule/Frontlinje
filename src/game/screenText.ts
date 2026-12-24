// The words of the game screens (single player and match): the dialogs, hints and one-line texts. No React.
import { sizeBand, type ArmySize } from '../sim/view';
import { ALLIANCE_WIN, SOLO_WIN } from '../sim/balance';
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
export const PICK_HERE = 'Click to give the order here.';
/** hover text on a track line leaving the selected army (desktop) */
export const TRACK_TITLE = 'Click to march by the track.';

/** "A small army" — how a distant army is described when its exact size is not known */
export const sizeText = (size: ArmySize): string => `A ${size} army`;

/** an army marker's tooltip: "Your army: 3 units", "France: 12 units", "France: a small army" */
export const armyTitle = (mine: boolean, ownerName: string | undefined, units: number | undefined, size?: ArmySize, name?: string): string => {
  const who = name ? name : mine ? 'Your army' : (ownerName ?? UNKNOWN_NATION);
  return units === undefined ? `${who}: ${sizeText(size ?? 'small').toLowerCase()}` : `${who}: ${unitsText(units)}`;
};

/** the text on an army pill: the number of units, or S / M / L for a distant army */
export const pillLabel = (units: number | undefined, size?: ArmySize): string =>
  units !== undefined ? String(units) : size === 'large' ? 'L' : size === 'medium' ? 'M' : 'S';

/** "2 small, 1 large" for the visible armies of a foreign nation, by size band */
export function sizesText(units: (number | undefined)[], sizes: (ArmySize | undefined)[]): string {
  const count = { small: 0, medium: 0, large: 0 };
  units.forEach((u, i) => count[u !== undefined ? sizeBand(u) : (sizes[i] ?? 'small')]++);
  return (['small', 'medium', 'large'] as const).filter((b) => count[b] > 0).map((b) => `${count[b]} ${b}`).join(', ');
}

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

/** the winner's points; with allies, the points of the whole alliance */
export function endBody(winner: { name: string } | null, allyNames: string[], points: number): string {
  if (!winner) return 'Your country is no more.';
  const who = theNation(winner.name, true);
  if (!allyNames.length) return `${who} has reached ${points} points.`;
  return `${who} and its ${allyNames.length === 1 ? 'ally' : 'allies'} ${joinNames(allyNames)} have reached ${points} points together.`;
}

// ---- a match ----
export const DISCONNECTED = 'Disconnected';
export const PLAY_HERE = 'Play here instead';
export const CONNECTING = 'Connecting…';
export const CONNECTING_MATCH = 'Connecting to the match…';
export const CONNECTION_LOST = 'Lost contact with the server – trying again…';
export const KEEP_PLAYING = 'Keep playing';
export const SCOREBOARD = 'Scoreboard';
/** the whole-path toggle: march by the track wherever there is one */
export const PREFER_TRACKS = 'Prefer tracks';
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
export const START_LEAD = 'Play against the computer. Choose your country; the computer leads all the others.';
export const SEARCH_COUNTRIES = 'Search countries…';
export const SEARCH_LABEL = 'Search countries';
export const COUNTRIES_LABEL = 'Countries';
export const NO_SUCH_COUNTRY = 'No country goes by that name.';
export const REPLACES_SAVE = 'A new game replaces the saved one. ';
export const HOW_TO_WIN = `Win by reaching ${SOLO_WIN} points alone, or ${ALLIANCE_WIN} together with allies.`;
export const playAs = (name: string): string => `Play as ${theNation(name)}`;
/** a small country cannot be chosen */
export const COMPUTER_ONLY = 'Always led by the computer';
export const KEPT_FOR_COMPUTER = 'Kept for the computer, as a neighbour to a player';
export const provincesShort = (n: number): string => `${n} prov.`;

// ---- the first hint ----
export const YOU_LEAD = 'You lead';
/** the part of the hints that is left out where there are no heroes */
export const HINT_HERO = 'You may send out one hero, to an army or a province. ';
export const HINT_DESKTOP = 'Drag your army along a road or to a town to march, or click it and then a province. Click a country to open its file. You may send out one hero, to an army or a province. Start time with ▶ or the space bar.';
export const HINT_PHONE = 'Tap your army, then drag it along a road, or use Choose target. Tap a country to open its file. You may send out one hero, to an army or a province. Start time with ▶.';

// ---- the map ----
export const MAP_LABEL = 'World map';
export const ZOOM_IN = 'Zoom in';
export const ZOOM_OUT = 'Zoom out';
export const CHOOSE_SEVERAL = 'Choose several armies';
export const ZOOM_RESET = 'Show the whole world';
