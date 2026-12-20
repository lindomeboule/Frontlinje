// The words of the lobby screens: create, join and the waiting room. No React.
import { joinNames, theNation } from '../../sim/names';
import { COUNTRIES_LABEL, SEARCH_COUNTRIES, SEARCH_LABEL } from '../screenText';

export { SOMETHING_WRONG as SENDING_ERROR, SOMETHING_WRONG_SHORT as LOAD_ERROR, TO_START, UNKNOWN_NATION as UNKNOWN_COUNTRY } from '../screenText';

export const CLOSED_TEXT = 'The match is not taking more players.';
export const playPath = (code: string): string => `/m/${code}/play`;

export const ALREADY_TAKEN = 'Already taken';
export const NO_FREE_COUNTRY = 'No free country goes by that name.';
export const PICKER = { placeholder: SEARCH_COUNTRIES, label: SEARCH_LABEL, list: COUNTRIES_LABEL };

export const BACK = 'Back';
export const YOUR_NAME = 'Your name';

export const CREATE = {
  label: 'New match',
  title: 'New match',
  lead: 'Create a match and invite your friends. Every country without a player is led by the computer.',
  matchName: "The match's name",
  placeholder: 'E.g. The Friday League',
  button: (nation: string): string => `Create match as ${theNation(nation)}`,
};

export const JOIN = {
  label: 'Join a match',
  title: 'Join',
  lead: (name: string, code: string): string => `You are invited to the match ${name} (${code}).`,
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
  waitForCreator: 'Waiting for whoever created the match to start it.',
  copy: 'Copy',
  copyLabel: (label: string): string => `Copy ${label.toLowerCase()}`,
};

/** "Countries taken: Sweden, Norway. The computer leads the rest." */
export const takenText = (names: string[]): string => `Countries taken: ${joinNames(names.map((n) => theNation(n))) || 'none'}. The computer leads the rest.`;

/** shown while fewer than two players are in */
export const NEED_TWO = 'At least two players are needed. Send the invitation link to a friend.';
