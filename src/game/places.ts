// The special places as the player sees them: a name, what each gives, and a sign for the map and the panels. No React.
import { PORT_BUILD_PERCENT, PORT_SPEED_PERCENT, RICHES_PERCENT, SEAT_MOST, SEAT_POINTS, STRONGHOLD_PERCENT } from '../sim/places';
import type { PlaceKind } from '../sim/types';

export const PLACE_NAME: Record<PlaceKind, string> = { riches: 'Rich find', stronghold: 'Stronghold', port: 'Great port', warriors: 'Land of warriors', seat: 'Seat of power' };
export const PLACE_TEXT: Record<PlaceKind, string> = {
  riches: `Gives ${RICHES_PERCENT / 100} times as much of its goods.`,
  stronghold: `The owner's armies take ${STRONGHOLD_PERCENT}% less damage here, on top of a fortress.`,
  port: `Ships are built in ${PORT_BUILD_PERCENT === 50 ? 'half the time' : `${PORT_BUILD_PERCENT}% of the time`} and sail ${PORT_SPEED_PERCENT - 100}% faster from here.`,
  warriors: 'Troops recruited here have a star from the start.',
  seat: `Gives its owner ${SEAT_POINTS} points every day, at most ${SEAT_MOST} in a game.`,
};
export const PLACE_COLOR: Record<PlaceKind, string> = { riches: '#2f7d6a', stronghold: '#5d6874', port: '#2f5f8f', warriors: '#a63c31', seat: '#6c3f8f' };
/** signs in a box of 48 round the origin */
export const PLACE_SIGN: Record<PlaceKind, string> = {
  riches: 'M-9 -17H9L20 -5L0 19L-20 -5Z',
  stronghold: 'M-15 -20H-9V-14H-3V-20H3V-14H9V-20H15V-7H11V13H16V20H5V9A5 5 0 0 0 -5 9V20H-16V13H-11V-7H-15Z',
  port: 'M-3 -12H-10V-17H-4A5 5 0 1 1 4 -17H10V-12H3V13C10 12 14 8 15 3L10 5L17 -5L22 5L19 4C18 14 10 20 0 21C-10 20 -18 14 -19 4L-22 5L-17 -5L-10 5L-15 3C-14 8 -10 12 -3 13Z',
  warriors: 'M0 -22L5.2 -7.1L20.9 -6.8L8.4 2.7L12.9 17.8L0 8.9L-12.9 17.8L-8.4 2.7L-20.9 -6.8L-5.2 -7.1Z',
  seat: 'M-20 14V-10L-10 0L0 -16L10 0L20 -10V14ZM-20 17H20V21H-20Z',
};
