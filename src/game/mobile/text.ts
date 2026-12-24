// The words of the phone shell: tabs, sheet titles, the target buttons and the top bar. No React.
export const TAB_LABEL = { map: 'Map', armies: 'To do', realm: 'Realm', paper: 'Paper', post: 'Post' } as const;
export const TABS_LABEL = 'Tabs';

export const SHEET = {
  chooseTarget: 'Choose target',
  move: 'Move',
  undo: 'Undo',
  tapToMove: 'Tap a place on the map to send it there.',
  march: 'March',
  sail: 'Sail',
  bombard: 'Bombard',
  pave: 'Build road',
  cancel: 'Cancel',
  close: 'Close',
  larger: 'Make it larger',
  look: 'Look at it',
  here: 'Your armies here',
  smaller: 'Make it smaller',
  myCountry: 'My country',
  target: 'Target',
  army: 'Army',
  noProposals: 'No proposals are waiting for an answer.',
  money: 'Money',
  menu: 'Menu',
  settings: 'Settings',
  leave: 'Leave the game',
  buildIn: 'Build and recruit in',
  matchClock: "The match's clock",
  gameSpeed: 'Game speed',
  startTime: 'Start time',
  pause: 'Pause',
  mapMode: 'Map mode',
  economy: 'Show my stores',
} as const;

/** the badge on the Post tab, read aloud */
export const postBadgeLabel = (n: number): string => `${n} waiting`;

export const speedLabel = (label: string): string => `A day takes ${label}, tap to change`;
