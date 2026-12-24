// The words of the lobby screens: create, join and the waiting room. No React.
import type { GameNews } from '../../match/news';
import { dayLength, speedOf, type OpenMatch } from '../../match/settings';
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
/** a game where memberships give no advantage */
export const FAIR_TAG = 'fair game';

export const ACCOUNT = {
  title: 'Account',
  create: 'Create account',
  login: 'Log in',
  logout: 'Log out',
  name: 'Name, shown to other players',
  email: 'Email',
  password: 'Password',
  createNote: 'Your email is only used to log in and to get a new password. Other players never see it.',
  minAge: (years: number): string => `You must be at least ${years} years old.`,
  forgot: 'Forgotten your password?',
  backToLogin: 'Back to log in',
  send: 'Send me a link',
  mailSent: 'If there is an account with that email, a link is on its way. It works for an hour.',
  newPasswordTitle: 'New password',
  newPassword: 'Choose a new password',
  savePassword: 'Save password',
  remove: 'Delete account',
  removeNote: 'Your name, email and password are deleted. The computer takes over your countries.',
  removeButton: 'Delete my account',
  playingAs: 'You play as',
  need: 'You need an account to play with others.',
};

export const NAME_IDEAS = { label: 'Ideas for a name', more: 'Other names' };

export const CREATE = {
  label: 'New game',
  title: 'New game',
  lead: 'Every country without a player is led by the computer.',
  matchName: "The game's name",
  placeholder: 'E.g. The Friday League',
  button: (nation: string): string => `Create game as ${theNation(nation)}`,
  next: 'Choose country',
  nextAs: (nation: string): string => `Lead ${theNation(nation)}`,
  pace: 'Speed, and the length of a game day',
  paceNote: (day: string, days: number): string => `The game runs day and night. A game day is ${day}, and a whole game takes at most about ${days} ${days === 1 ? 'day' : 'days'}. The speed cannot be changed later.`,
  peace: 'Peace at the start',
  noPeace: 'None',
  noPeaceDetail: 'war at once',
  peaceDays: (days: number): string => `${days} game days`,
  peaceNote: "Nobody can go to war with a player's country in that time. Players may go to war with the computer's.",
  teams: 'Teams',
  noTeams: { name: 'None', detail: 'all for themselves' },
  teamsOf: (n: number) => ({ name: `${n} v ${n}`, detail: `${2 * n} players` }),
  teamsNote: (n: number): string => `Each team of ${n} shares what it sees and wins together. You are in team 1. The game can start when both teams are full.`,
  who: 'Who can join',
  openGame: { name: 'Anyone', detail: 'listed on the home page' },
  fair: 'Memberships',
  fairOff: { name: 'Count', detail: 'longer queues, quicker buildings' },
  fairOn: { name: 'Fair game', detail: 'the same for everyone' },
  privateGame: { name: 'Invited only', detail: 'needs your link' },
};

export const JOIN = {
  label: 'Join a match',
  title: 'Join',
  terms: 'The terms of the game',
  team: 'Your team',
  teamPlaces: (left: number): string => (left <= 0 ? 'full' : left === 1 ? '1 place left' : `${left} places left`),
  choose: 'Choose a country',
  fetching: 'Fetching the match…',
  already: "You're already in – keep playing",
  inMatch: (players: { name: string; nation: string }[]): string =>
    `In the match: ${joinNames(players.map((p) => `${p.name} (${theNation(p.nation)})`))}`,
  button: (nation: string): string => `Join as ${theNation(nation)}`,
};

export const NO_KEY = {
  label: 'No key',
  message: 'You are not in this match here. Log in with the account you play with, or join through the invitation.',
  toInvite: 'To the invitation',
};

export const WAITING = {
  badKeyLabel: 'Unknown key',
  badKey: "The key in the link doesn't belong to any player. Log in with the account you play with.",
  label: 'Waiting room',
  title: 'Waiting room',
  lead: (code: string): string => `Match ${code} · waiting to start`,
  inviteLink: 'Invitation link',
  inviteNote: 'Send it to your friends.',
  players: 'Players',
  fetching: 'Fetching…',
  start: 'Start the match',
  openNote: 'Others can find the game on the home page and join until day 20, also after it has started.',
  terms: 'The terms of the game',
  startsBy: (s: { players: number; at: number | null }, joined: number, now: number): string =>
    `Nobody has to start this game: it starts by itself when ${s.players} have joined${joined ? ` (${joined} so far)` : ''}${s.at === null ? ', or a day after the first one' : `, or in ${dayLength(Math.max(60_000, s.at - now))} at the latest`}.`,
  waitForCreator: 'Waiting for whoever created the match to start it.',
  copy: 'Copy',
  copyLabel: (label: string): string => `Copy ${label.toLowerCase()}`,
};

/** "Countries taken: Sweden, Norway. The computer leads the rest." */
export const takenText = (names: string[]): string => `Countries taken: ${joinNames(names.map((n) => theNation(n))) || 'none'}. The computer leads the rest.`;

/** shown while fewer than two players are in */
export const NEED_TWO = 'At least two players are needed. Send the invitation link to a friend.';

export const NEED_TEAMS = 'The game can start when both teams are full. Send the invitation link to your friends.';

export const SITE = { nav: 'Pages', games: 'Games', create: 'New game', solo: 'Practise', help: 'Guide', privacy: 'How we handle your information' };

export const WELCOME = {
  title: 'Lead a country. Shape the world.',
  lead: 'Frontlinje is a strategy game of nations and armies around 1910, played by many at the same time on real maps.',
  picture: 'A part of the map in the game, with flags, towns and armies',
  play: 'Play now',
  practise: 'Practise against the computer',
  points: [
    ['Real countries', 'Choose among countries on seven maps, from the whole world to the states of America. The computer leads those without a player.'],
    ['A game goes on for days', 'It runs day and night. You give orders, and your armies carry them out while you are away.'],
    ['A few visits a day', 'Look in, build, march and make allies. It costs nothing, on a computer or a phone.'],
  ],
};

export const HOME = {
  mine: 'My games',
  noneMine: 'You are not in any game yet. Join one below, or create your own. New here? Practise against the computer first.',
  details: (name: string): string => `The terms of ${name}`,
  open: 'Open games',
  noneOpen: 'No open games right now. Create one and others can join.',
  create: 'Create a game',
  search: 'Search by name or code',
  noneFound: 'No open game matches that.',
  filter: 'Which games to show',
  map: 'Map',
  allMaps: 'All maps',
  speed: 'Speed',
  allSpeeds: 'All speeds',
  showAll: 'Show all games',
  join: 'Join',
  play: 'Play',
  news: 'What waits in the game',
  ended: 'Ended',
  notNow: 'Could not be fetched right now',
  fetching: 'Fetching…',
};

/** "4× speed, a day is 4 h" */
export const paceTag = (dayMs: number): string => {
  const speed = speedOf(dayMs), day = `day is ${dayLength(dayMs)}`;
  return speed ? `${speed} speed, a ${day}` : `a ${day}`;
};
export const openLine = (m: Pick<OpenMatch, 'status' | 'day' | 'players' | 'maxPlayers' | 'fair' | 'teams'>): string =>
  `${m.players} of ${m.maxPlayers} players${m.teams ? ` · ${m.teams} v ${m.teams}` : ''} · ${m.status === 'waiting' ? 'not started' : `day ${m.day + 1}`}${m.fair ? ` · ${FAIR_TAG}` : ''}`;
/** why an open game cannot be joined */
export const cannotJoin = (m: Pick<OpenMatch, 'players' | 'maxPlayers'>): string => (m.players >= m.maxPlayers ? 'Full' : 'Under way');
/** what waits in a game, the most urgent first; `now` tells it is urgent */
export function newsLines(n: GameNews): { text: string; now: boolean }[] {
  const out: { text: string; now: boolean }[] = [];
  if (n.battles.length) out.push({ text: n.battles.length === 1 ? `Battle in ${n.battles[0]}` : `${n.battles.length} battles`, now: true });
  if (n.proposals) out.push({ text: n.proposals === 1 ? 'A proposal waits' : `${n.proposals} proposals wait`, now: true });
  out.push({ text: `New day in ${dayLength(n.nextDayMs)}`, now: false });
  return out;
}
export function myLine(m: { status: 'waiting' | 'running' | 'over'; day: number; you?: { points: number; alive: boolean } }, nation: string): string {
  const when = m.status === 'waiting' ? 'waiting to start' : m.status === 'over' ? HOME.ended.toLowerCase() : `day ${m.day + 1}`;
  return `${nation} · ${when}${m.status !== 'waiting' && m.you ? ` · ${m.you.alive ? `${m.you.points} points` : 'eliminated'}` : ''}`;
}
/** for the corner of a card, where there is little room: the length of the day is among the terms */
export const cardTag = (dayMs: number): string => {
  const speed = speedOf(dayMs);
  return speed ? `${speed} speed` : `A day is ${dayLength(dayMs)}`;
};
