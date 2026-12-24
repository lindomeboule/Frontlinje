import {
  CAPITAL_BACK_MORALE, CAPITAL_LOST_MORALE, CAPITAL_MORALE_FLOOR, CONQUERED_MORALE, VICTORY_OWN_PERCENT, VICTORY_PERCENT,
} from './balance';
import { strikeProvince } from './plan';
import { giveBounty } from './bounty';
import { earnSlots } from './heroes';
import { pushEvent } from './movement';
import { OPINION_PROVINCE_TAKEN } from './balance';
import { regionStandings } from './regions';
import { alliesOf, areAtWar, remember, sendHomeFrom } from './relations';
import { landUnits, type GameState, type Nation, type ProvinceId } from './types';

/** A nation that lost its capital rules from its province with the highest morale; with no provinces it is out. */
function afterLoss(state: GameState, loser: Nation): void {
  let best = -1;
  for (const p of state.provinces)
    if (p.owner === loser.id && (best === -1 || p.morale > state.provinces[best].morale)) best = p.id;
  if (best === -1) {
    loser.alive = false;
    state.armies = state.armies.filter((a) => a.owner !== loser.id);
    pushEvent(state, { tick: state.tick, type: 'eliminated', nation: loser.id });
  } else if (state.provinces[loser.capital].owner !== loser.id) {
    loser.capital = best;
  }
}

/** The capital has fallen, or is back: morale in the whole country. Only the true capital counts, not a town it is ruled from meanwhile. */
function capitalChanged(state: GameState, province: ProvinceId, from: Nation | undefined, to: Nation): void {
  if (from?.alive && from.capital === province && from.lostCapital === undefined) {
    from.lostCapital = province;
    for (const p of state.provinces) if (p.owner === from.id && p.morale > CAPITAL_MORALE_FLOOR) p.morale = Math.max(CAPITAL_MORALE_FLOOR, p.morale - CAPITAL_LOST_MORALE);
    pushEvent(state, { tick: state.tick, type: 'capital', nation: from.id, by: to.id, province, what: 'lost' });
  }
  if (to.lostCapital === province) {
    delete to.lostCapital;
    to.capital = province;
    for (const p of state.provinces) if (p.owner === to.id && p.id !== province) p.morale = Math.min(100, p.morale + CAPITAL_BACK_MORALE);
    pushEvent(state, { tick: state.tick, type: 'capital', nation: to.id, by: from?.id ?? to.id, province, what: 'back' });
  }
}

function checkVictory(state: GameState): void {
  if (state.rules.victory === 'score') return;
  const inPlay = state.provinces.reduce((n, p) => n + (p.out ? 0 : 1), 0);
  const needed = Math.ceil((inPlay * VICTORY_PERCENT) / 100);
  const owned = new Map<number, number>();
  for (const p of state.provinces) owned.set(p.owner, (owned.get(p.owner) ?? 0) + 1);
  const ownNeeded = Math.ceil((inPlay * VICTORY_OWN_PERCENT) / 100);
  // a nation wins together with its allies, when it holds a good part itself
  for (const nation of state.nations) {
    if (!nation.alive || (owned.get(nation.id) ?? 0) < ownNeeded) continue;
    const allies = alliesOf(state, nation.id);
    let held = owned.get(nation.id) ?? 0;
    for (const a of allies) held += owned.get(a) ?? 0;
    if (held >= needed) {
      state.winner = nation.id;
      pushEvent(state, { tick: state.tick, type: 'victory', nation: nation.id, allies });
      return;
    }
  }
}

/** An army standing unopposed in a province of a nation it is at war with takes the province. */
export function resolveConquest(state: GameState): void {
  let changed = false;
  for (const army of [...state.armies]) {
    if (army.path.length || army.inBattle) continue;
    if (landUnits(army) === 0) continue; // ships alone take no land
    if (!state.armies.includes(army)) continue; // removed when its nation was eliminated this step
    const province = state.provinces[army.at];
    if (province.owner === army.owner || !areAtWar(state, army.owner, province.owner)) continue;
    const from = province.owner;
    const lost = province.region !== undefined && regionStandings(state.provinces).get(province.region)?.holder === from;
    province.owner = army.owner;
    (state.changes ??= []).push(state.tick, province.id, army.owner);
    remember(state, from, army.owner, OPINION_PROVINCE_TAKEN);
    province.morale = CONQUERED_MORALE;
    delete province.fieldworks;
    province.construction = null;
    province.recruiting = null;
    delete province.buildQueue;
    delete province.recruitQueue;
    strikeProvince(state.nations[from], province.id);
    delete province.drones;
    delete province.planes; // what stands on the field is lost
    delete province.airPatrol;
    delete province.rally;
    delete province.hero;
    sendHomeFrom(state, province.id);
    const bounty = giveBounty(state, army.owner, from, province.id);
    pushEvent(state, { tick: state.tick, type: 'conquered', nation: army.owner, from, province: province.id, ...(bounty ? { bounty } : {}) });
    if (province.region !== undefined) {
      if (lost) pushEvent(state, { tick: state.tick, type: 'region', nation: from, region: province.region, held: false });
      if (regionStandings(state.provinces).get(province.region)?.holder === army.owner) {
        pushEvent(state, { tick: state.tick, type: 'region', nation: army.owner, region: province.region, held: true });
        earnSlots(state);
      }
    }
    const loser = state.nations[from];
    capitalChanged(state, province.id, loser, state.nations[army.owner]);
    if (loser && loser.alive) afterLoss(state, loser);
    changed = true;
  }
  if (changed) checkVictory(state);
}

