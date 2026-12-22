// The words of the lobby screens: create, join and the waiting room. No React.
import { dayLength, type OpenMatch, type Pace } from '../../match/settings';
import { mapInfo, type MapId } from '../../world/scenarios';
import { joinNames, theNation } from '../../sim/names';
import { COUNTRIES_LABEL, SEARCH_COUNTRIES, SEARCH_LABEL } from '../screenText';

export { SOMETHING_WRONG as SENDING_ERROR, SOMETHING_WRONG_SHORT as LOAD_ERROR, TO_START, UNKNOWN_NATION as UNKNOWN_COUNTRY } from '../screenText';

/** "The Great War, 1914" */
export const mapTitle = (map: MapId | undefined): string => `${mapInfo(map).name}, ${mapInfo(map).start[0]}`;

export const CLOSED_TEXT = 'The match is not taking more players.';
export const FULL_TEXT = 'The match is full.';
export const playPath = (code: string): string => `/m/${code}/play`;

export const ALREADY_TAKEN = 'Already taken';
export const NO_FREE_COUNTRY = 'No free country goes by that name.';
export const PICKER = { placeholder: SEARCH_COUNTRIES, label: SEARCH_LABEL, list: COUNTRIES_LABEL };

export const BACK = 'Back';
export const YOUR_NAME = 'Your name';

export const CREATE = {
  label: 'New game',
  title: 'New game',
  lead: 'Every country without a player is led by the computer.',
  matchName: "The game's name",
  placeholder: 'E.g. The Friday League',
  button: (nation: string): string => `Create game as ${theNation(nation)}`,
  next: 'Choose country',
  nextAs: (nation: string): string => `Lead ${theNation(nation)}`,
  pace: 'Pace',
  paceName: { fast: 'Fast', normal: 'Normal', calm: 'Calm' } as Record<Pace, string>,
  dayIs: (length: string): string => `a day is ${length}`,
  paceNote: (days: number): string => `Runs day and night and cannot be changed later. A whole game takes at most about ${days} days.`,
  who: 'Who can join',
  openGame: { name: 'Anyone', detail: 'listed on the home page' },
  privateGame: { name: 'Invited only', detail: 'needs your link' },
};

export const JOIN = {
  label: 'Join a match',
  title: 'Join',
  lead: (code: string, map: MapId, players: number, max: number, day: string): string => `${mapTitle(map)} · match ${code} · ${players} of ${max} players · a game day is ${day}`,
  fetching: 'Fetching the match…',
  already: "You're already in – keep playing",
  inMatch: (players: { name: string; nation: string }[]): string =>
    `In the match: ${joinNames(players.map((p) => `${p.name} (${theNation(p.nation)})`))}`,
  button: (nation: string): string => `Join as ${theNation(nation)}`,
};

export const NO_KEY = {
  label: 'No key',
  message: "This browser has no key to the match. Open your personal link, or join through the invitation.",
  toInvite: 'To the invitation',
};

export const WAITING = {
  badKeyLabel: 'Unknown key',
  badKey: "The key in the link doesn't belong to any player. Check your personal link.",
  label: 'Waiting room',
  title: 'Waiting room',
  lead: (code: string): string => `Match ${code} · waiting to start`,
  inviteLink: 'Invitation link',
  inviteNote: 'Send it to your friends.',
  personalLink: 'Your personal link',
  personalNote: 'Keep your personal link – it is your key to the match.',
  players: 'Players',
  fetching: 'Fetching…',
  start: 'Start the match',
  openNote: 'Others can find the game on the home page and join until day 20, also after it has started.',
  about: (map: MapId, open: boolean, players: number, max: number, day: string): string => `${mapTitle(map)} · ${open ? 'Open to anyone' : 'Invited only'} · ${players} of ${max} players · a game day is ${day}`,
  waitForCreator: 'Waiting for whoever created the match to start it.',
  copy: 'Copy',
  copyLabel: (label: string): string => `Copy ${label.toLowerCase()}`,
};

/** "Countries taken: Sweden, Norway. The computer leads the rest." */
export const takenText = (names: string[]): string => `Countries taken: ${joinNames(names.map((n) => theNation(n))) || 'none'}. The computer leads the rest.`;

/** shown while fewer than two players are in */
export const NEED_TWO = 'At least two players are needed. Send the invitation link to a friend.';

export const SITE = { nav: 'Pages', games: 'Games', create: 'New game', solo: 'Practise', help: 'Guide' };

export const HOME = {
  mine: 'My games',
  noneMine: 'You are not in any game yet. Join one below, or create your own. New here? Practise against the computer first.',
  open: 'Open games',
  noneOpen: 'No open games right now. Create one and others can join.',
  create: 'Create a game',
  search: 'Search by name or code',
  noneFound: 'No open game matches that.',
  join: 'Join',
  play: 'Play',
  ended: 'Ended',
  notNow: 'Could not be fetched right now',
  fetching: 'Fetching…',
};

export const paceTag = (dayMs: number): string => `A day is ${dayLength(dayMs)}`;
export const openLine = (m: Pick<OpenMatch, 'status' | 'day' | 'players' | 'maxPlayers'>): string =>
  `${m.players} of ${m.maxPlayers} players · ${m.status === 'waiting' ? 'not started' : `day ${m.day + 1}`}`;
/** why an open game cannot be joined */
export const cannotJoin = (m: Pick<OpenMatch, 'players' | 'maxPlayers'>): string => (m.players >= m.maxPlayers ? 'Full' : 'Under way');
export function myLine(m: { status: 'waiting' | 'running' | 'over'; day: number; you?: { points: number; alive: boolean } }, nation: string): string {
  const when = m.status === 'waiting' ? 'waiting to start' : m.status === 'over' ? HOME.ended.toLowerCase() : `day ${m.day + 1}`;
  return `${nation} · ${when}${m.status !== 'waiting' && m.you ? ` · ${m.you.alive ? `${m.you.points} points` : 'eliminated'}` : ''}`;
}
