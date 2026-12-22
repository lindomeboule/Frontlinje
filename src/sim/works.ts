// Engineers at work: digging in (field works) and paving a track into a road. A work order stands on the army, never on
// the province, so it ends the moment the army moves; `finishArmyWork` completes what has come due.
import { relationOf } from './relations';
import { hasTrack } from './tracks';
import type { Army, GameState, ProvinceId } from './types';

/** the province the army stands in is its nation's own or an ally's */
export function isFriendlyLand(state: GameState, army: Pick<Army, 'owner' | 'at'>): boolean {
  const owner = state.provinces[army.at].owner;
  return owner === army.owner || relationOf(state, army.owner, owner) === 'alliance';
}

/** the pair of a paved track, lower id first */
export function pairOf(a: ProvinceId, b: ProvinceId): [ProvinceId, ProvinceId] {
  return a < b ? [a, b] : [b, a];
}

/** Completes the work that has come due; an army that moved on, or lost its engineers or its ground, gets nothing. */
export function finishArmyWork(state: GameState): void {
  for (const army of state.armies) {
    const work = army.work;
    if (!work) continue;
    // the order is void when the army is marching, or has no engineer left
    if (army.path.length > 0 || (work.kind !== 'entrench' && army.hp.engineer <= 0)) {
      delete army.work;
      continue;
    }
    // nobody digs under fire
    if (work.kind === 'entrench' && army.inBattle) work.done++;
    if (work.done > state.tick) continue;
    delete army.work;
    if (work.kind === 'entrench') {
      army.dugIn = true;
      continue;
    }
    if (work.kind === 'dig') {
      if (isFriendlyLand(state, army)) state.provinces[army.at].fieldworks = true;
      continue;
    }
    // the track it was paving must still start where the army stands (it may have been sent home)
    if (!hasTrack(state, army.at, work.to)) continue;
    const [a, b] = pairOf(army.at, work.to);
    const paved = state.paved ?? (state.paved = []);
    if (paved.some((p) => p[0] === a && p[1] === b)) continue;
    paved.push([a, b]);
    paved.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  }
}
