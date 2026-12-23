// The event of the day: one a day, in one region, the same for everyone who owns land there. It is told when the day
// begins and counts when the day's goods and money come in; then the next one is drawn.
import { pushEvent } from './movement';
import { randInt } from './rng';
import { STEPS_PER_DAY } from './balance';
import type { DayEvent, DayEventKind, GameState, Province } from './types';

/** percent of the usual goods and money of the provinces it touches */
export const DAY_EVENT_PERCENT: Record<DayEventKind, { goods: number; money: number }> = {
  poorHarvest: { goods: 50, money: 100 },
  richHarvest: { goods: 150, money: 100 },
  oilFind: { goods: 200, money: 100 },
  strike: { goods: 50, money: 50 },
};
const KINDS: DayEventKind[] = ['poorHarvest', 'richHarvest', 'oilFind', 'strike'];
const USUAL = { goods: 100, money: 100 };

type Touched = Pick<Province, 'region' | 'resource'>;

export function touches(e: Pick<DayEvent, 'kind' | 'region'>, p: Touched): boolean {
  if (p.region !== e.region) return false;
  return e.kind === 'strike' || p.resource === (e.kind === 'oilFind' ? 'oil' : 'food');
}

/** percent of its usual goods and money a province gives today */
export const dayPercent = (today: DayEvent | undefined, p: Touched): { goods: number; money: number } => (today && touches(today, p) ? DAY_EVENT_PERCENT[today.kind] : USUAL);

/** Draws the event of the day that begins now. The game's own dice are left alone. */
export function drawDayEvent(state: GameState): void {
  if (!state.rules.cards) return;
  const last = state.today;
  delete state.today;
  const day = Math.floor(state.tick / STEPS_PER_DAY);
  const dice = { rng: (state.seed ^ Math.imul(day + 1, 0x85ebca6b)) >>> 0 };
  const kind = KINDS[randInt(dice, 0, KINDS.length - 1)];
  const open = state.provinces.filter((p) => p.region !== undefined && p.region !== last?.region && !p.out && state.nations[p.owner]?.alive && touches({ kind, region: p.region }, p));
  // every other day it happens where a player has land, so that it is news to somebody
  const played = randInt(dice, 0, 1) ? open.filter((p) => state.nations[p.owner].isHuman) : [];
  const from = played.length ? played : open;
  if (!from.length) return;
  const region = from[randInt(dice, 0, from.length - 1)].region!;
  state.today = { kind, region };
  pushEvent(state, { tick: state.tick, type: 'today', kind, region });
}
