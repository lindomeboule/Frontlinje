import {
  CAPITAL_UNITS_PER_DAY, CONQUERED_MORALE, MORALE_CAP, MORALE_PER_DAY, UNIT_HP, VICTORY_PERCENT,
} from './balance';
import { pushEvent } from './movement';
import { areAtWar } from './relations';
import type { GameState, Nation } from './types';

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

function checkVictory(state: GameState): void {
  const needed = Math.ceil((state.provinces.length * VICTORY_PERCENT) / 100);
  const owned = new Map<number, number>();
  for (const p of state.provinces) owned.set(p.owner, (owned.get(p.owner) ?? 0) + 1);
  for (const nation of state.nations)
    if (nation.alive && (owned.get(nation.id) ?? 0) >= needed) {
      state.winner = nation.id;
      pushEvent(state, { tick: state.tick, type: 'victory', nation: nation.id });
      return;
    }
}

/** An army standing unopposed in a province of a nation it is at war with takes the province. */
export function resolveConquest(state: GameState): void {
  let changed = false;
  for (const army of [...state.armies]) {
    if (army.path.length || army.inBattle) continue;
    if (!state.armies.includes(army)) continue; // removed when its nation was eliminated this step
    const province = state.provinces[army.at];
    if (province.owner === army.owner || !areAtWar(state, army.owner, province.owner)) continue;
    const from = province.owner;
    province.owner = army.owner;
    province.morale = CONQUERED_MORALE;
    pushEvent(state, { tick: state.tick, type: 'conquered', nation: army.owner, from, province: province.id });
    const loser = state.nations[from];
    if (loser && loser.alive) afterLoss(state, loser);
    changed = true;
  }
  if (changed) checkVictory(state);
}

/** Once per game day: reinforcements in every capital, and morale recovers. */
export function dailyUpdate(state: GameState): void {
  for (const nation of state.nations) {
    if (!nation.alive) continue;
    const here = state.armies.filter((a) => a.at === nation.capital && a.path.length === 0);
    if (here.some((a) => areAtWar(state, a.owner, nation.id))) continue; // capital under attack
    const hp = CAPITAL_UNITS_PER_DAY * UNIT_HP;
    const garrison = here.find((a) => a.owner === nation.id && !a.inBattle);
    if (garrison) garrison.hp.infantry += hp;
    else
      state.armies.push({
        id: state.nextArmyId++,
        owner: nation.id,
        hp: { infantry: hp },
        at: nation.capital,
        path: [],
        progressM: 0,
        inBattle: false,
      });
  }
  for (const p of state.provinces) if (p.morale < MORALE_CAP) p.morale = Math.min(MORALE_CAP, p.morale + MORALE_PER_DAY);
}
