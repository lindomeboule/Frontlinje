// Special places: one province in every country is worth more than the others, so that there is something to fight for. They are
// drawn when a game begins, everyone sees them, and they are their owner's for as long as the province is held.
import { playableOn } from '../world/scenarios';
import { randInt } from './rng';
import type { GameState, NationId, PlaceKind, Province } from './types';

export const PLACE_KINDS: readonly PlaceKind[] = ['riches', 'stronghold', 'port', 'warriors', 'seat'];
/** percent of the usual goods from a rich find */
export const RICHES_PERCENT = 200;
/** percent less damage to the owner's armies in a stronghold, whatever else covers them */
export const STRONGHOLD_PERCENT = 30;
/** percent of the usual time to build a ship in a great port, and of the usual pace when sailing from it */
export const PORT_BUILD_PERCENT = 50, PORT_SPEED_PERCENT = 125;
/** points a day for a seat of power, and the most a country can get that way in a game */
export const SEAT_POINTS = 2, SEAT_MOST = 150;

/** what is drawn from: the two that decide most lie in countries nobody can choose, so that no player begins with one */
const FOR_PLAYERS: readonly PlaceKind[] = ['riches', 'stronghold', 'port'];
const FOR_THE_REST: readonly PlaceKind[] = ['seat', 'warriors', 'seat', 'riches', 'seat', 'warriors', 'stronghold', 'port'];

const mayBePort = (p: Province): boolean => p.terrain === 'coast' && (p.sails?.length ?? 0) > 0;

/** Draws the places of a game that begins. The game's own dice are left alone. */
export function drawPlaces(state: GameState): void {
  const dice = { rng: (state.seed ^ 0x6c8e9cf5) >>> 0 };
  const land = new Map<NationId, Province[]>();
  for (const p of state.provinces) if (!p.out) land.set(p.owner, [...(land.get(p.owner) ?? []), p]);
  // each list is gone through in turn, from a place the dice say, so that every kind there is comes up about as often as it should
  const turn = { players: randInt(dice, 0, FOR_PLAYERS.length - 1), rest: randInt(dice, 0, FOR_THE_REST.length - 1) };
  const order = [...land.keys()].sort((a, b) => a - b);
  for (let i = order.length - 1; i > 0; i--) {
    const j = randInt(dice, 0, i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (const nation of order) {
    const all = land.get(nation)!, capital = state.nations[nation].capital, open = all.length > 1 ? all.filter((p) => p.id !== capital) : all;
    const player = playableOn(nation, state.map), kinds = player ? FOR_PLAYERS : FOR_THE_REST;
    let kind = kinds[(player ? turn.players++ : turn.rest++) % kinds.length];
    const shores = open.filter(mayBePort);
    if (kind === 'port' && !shores.length) kind = 'riches';
    const from = kind === 'port' ? shores : open;
    from[randInt(dice, 0, from.length - 1)].place = kind;
  }
}

/** Daily: whoever holds a seat of power gets points for it. */
export function countSeats(state: GameState): void {
  for (const p of state.provinces) {
    const n = p.place === 'seat' ? state.nations[p.owner] : undefined;
    if (n?.alive) n.seats = Math.min(SEAT_MOST, (n.seats ?? 0) + SEAT_POINTS);
  }
}
