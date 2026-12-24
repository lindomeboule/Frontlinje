import { closeBattles, countUnits, followBattles, noteCauses, noteLoss } from './battles';
import { defensePercent } from './buildings';
import { STRONGHOLD_PERCENT } from './places';
import {
  HERO_PERCENT, ATTACK_PER_UNIT, DAMAGE_ROLL_MAX, DAMAGE_ROLL_MIN, DEFENSE_PER_UNIT, MOUNTAIN_STRENGTH_PERCENT,
  MOUNTAIN_TERRAIN_PERCENT, NO_SHIP_SEA_PERCENT, RIVER_ATTACK_PERCENT, SHIP_SEA_PERCENT, SUBMARINES_FOUND, STEPS_PER_HOUR, TERRAIN_DEFENSE, UNIT_HP, ENTRENCH_PERCENT, STORM_PERCENT,
} from './balance';
import { isHolding } from './march';
import { pushEvent, routeAt, stepM, stepSpeed } from './movement';
import { areAtWar } from './relations';
import { randInt } from './rng';
import { drown, onPatrol, seaBattles } from './sea';
import { edgePercent } from './power';
import { afterRound, rankPercent } from './veterans';
import { LAND_UNIT_TYPES, landUnits, noUnits, SEA_UNIT_TYPES, UNIT_TYPES, unitCount, type Army, type GameState, type NationId, type ProvinceId, type UnitType } from './types';

export interface Battle {
  /** the province, or for a road battle the lower province id of the road */
  province: ProvinceId;
  /** true when fought inside a province (owner gets terrain and morale effects) */
  inProvince: boolean;
  /** fought at sea, between fleets and armies on the water: ships count, nothing of the land does */
  atSea?: true;
  armies: Army[];
}

/** All places where armies of nations at war are in contact, in a fixed order. */
function findBattles(state: GameState): Battle[] {
  const standing = new Map<ProvinceId, Army[]>();
  const onRoad = new Map<string, { a: ProvinceId; b: ProvinceId; armies: Army[] }>();
  // armies at sea are grouped by distance, not by road
  const water = new Set<Army>();
  const seas = seaBattles(state, water);
  for (const army of state.armies) {
    if (water.has(army)) continue;
    if (army.path.length === 0) {
      const list = standing.get(army.at);
      if (list) list.push(army);
      else standing.set(army.at, [army]);
    } else {
      const a = Math.min(army.at, army.path[0]), b = Math.max(army.at, army.path[0]);
      const key = `${a}-${b}-${routeAt(army, 0)}`;
      const road = onRoad.get(key);
      if (road) road.armies.push(army);
      else onRoad.set(key, { a, b, armies: [army] });
    }
  }

  const battles: Battle[] = [];
  for (const sea of seas) battles.push({ province: sea.province, inProvince: false, atSea: true, armies: sea.armies });
  for (const province of [...standing.keys()].sort((x, y) => x - y)) {
    const armies = standing.get(province)!;
    // only armies with an enemy here take part; a nation at peace with everyone present stands aside
    const fighters = armies.filter((x) => armies.some((y) => areAtWar(state, x.owner, y.owner)));
    if (!fighters.length) continue;
    // ships alone, on both sides: a fight at sea
    if (fighters.every((x) => landUnits(x) === 0)) battles.push({ province, inProvince: false, atSea: true, armies: fighters });
    else battles.push({ province, inProvince: true, armies: fighters });
  }
  const roads = [...onRoad.values()].sort((x, y) => x.a - y.a || x.b - y.b);
  for (const road of roads) {
    // armies heading in opposite directions have met once the shares of the road they have covered add up to the whole
    // (a river can make the same road longer for one of them than for the other)
    const len = (x: Army) => stepM(state, x, x.at, x.path[0], routeAt(x, 0));
    const met = road.armies.filter((x) =>
      road.armies.some((y) => {
        if (!areAtWar(state, x.owner, y.owner)) return false;
        // going the same way: the one that comes up with another has met it
        if (y.at === x.at) return overtakes(state, x, y) || overtakes(state, y, x);
        const xl = len(x), yl = len(y);
        return x.progressM * yl + y.progressM * xl >= xl * yl;
      }),
    );
    if (met.length) battles.push({ province: road.a, inProvince: false, armies: met });
  }
  return battles;
}

/** `mover` has come up, from behind, with `holder`, who stands on the road or marches there more slowly */
function overtakes(state: GameState, mover: Army, holder: Army): boolean {
  const ahead = mover.progressM - holder.progressM, pace = stepSpeed(state, mover, routeAt(mover, 0));
  if (isHolding(holder)) return ahead >= 0 && ahead <= pace;
  // both march: as near as it gains in one step counts, or it would pass between two steps
  const gains = pace - stepSpeed(state, holder, routeAt(holder, 0));
  return gains > 0 && Math.abs(ahead) <= gains;
}

/** Hit points of the land units: an army with none left is destroyed on land, ships and all. */
function landHp(army: Army): number {
  let hp = 0;
  for (const t of LAND_UNIT_TYPES) hp += army.hp[t];
  return hp;
}

/** Hit points of every unit, ships too: what an army at sea has left. */
function allHp(army: Army): number {
  let hp = 0;
  for (const t of UNIT_TYPES) hp += army.hp[t];
  return hp;
}

/** who is hit first at sea: the escort shields the transports, and the troops come last (they go down with their ships) */
const SEA_HIT_ORDER: readonly UnitType[] = ['battleship', 'destroyer', 'submarine', 'ship', ...LAND_UNIT_TYPES];

/**
 * Strength at sea. Warships fight with their attack, or on patrol with their defence; a submarine strikes from hiding, but one that a
 * destroyer has found has only its defence left. Troops hardly count: least aboard ships, a quarter when they cross a strait without any.
 */
function seaStrength(state: GameState, battle: Battle, army: Army): number {
  const count = (a: Army, t: UnitType) => Math.ceil(a.hp[t] / UNIT_HP[t]);
  const foes = noUnits();
  let hunters = 0;
  for (const other of battle.armies)
    if (areAtWar(state, army.owner, other.owner)) {
      for (const t of SEA_UNIT_TYPES) foes[t] += other.hp[t];
      hunters += count(other, 'destroyer');
    }
  const patrol = onPatrol(state, army);
  let sum = 0; // in ten-thousandths
  for (const t of LAND_UNIT_TYPES) sum += count(army, t) * ATTACK_PER_UNIT[t] * (army.hp.ship > 0 ? SHIP_SEA_PERCENT : NO_SHIP_SEA_PERCENT) * (100 + rankPercent(army.xp?.[t]));
  for (const t of SEA_UNIT_TYPES) {
    const n = count(army, t);
    const defending = t === 'submarine' ? Math.min(n, hunters * SUBMARINES_FOUND) : patrol ? n : 0;
    sum += (defending * DEFENSE_PER_UNIT[t] + (n - defending) * ATTACK_PER_UNIT[t]) * edgePercent(t, foes, null) * (100 + rankPercent(army.xp?.[t]));
  }
  return Math.floor((sum * (army.hero === 'hale' ? HERO_PERCENT.hale : 100)) / 1000000);
}

/** percent of its strength a kind of unit fights at under the army's hero */
function ledPercent(army: Army, t: UnitType): number {
  if (army.hero === 'orlov' && t === 'cavalry') return HERO_PERCENT.orlov;
  if (army.hero === 'brandt' && t === 'artillery') return HERO_PERCENT.brandt;
  if (army.hero === 'moreau' && t === 'infantry') return HERO_PERCENT.moreau;
  return 100;
}

/**
 * One army's fighting strength in a round, before the defender's morale and the nation's spending: the unit powers, mountain
 * troops stronger (and stronger or weaker with the ground, inside a province), each kind more against what it is good against, then the surprise of a track and the river
 * penalty of a crossing. Summed in hundredths and floored once, so small armies do not lose to rounding. Ships add nothing.
 */
export function armyStrength(state: GameState, battle: Battle, army: Army, atHome: boolean): number {
  if (battle.atSea) return seaStrength(state, battle, army);
  const power = atHome ? DEFENSE_PER_UNIT : ATTACK_PER_UNIT;
  const terrain = battle.inProvince ? MOUNTAIN_TERRAIN_PERCENT[state.provinces[battle.province].terrain] : 100;
  const ground = battle.inProvince ? state.provinces[battle.province].terrain : null;
  const foes = noUnits();
  for (const other of battle.armies) if (areAtWar(state, army.owner, other.owner)) for (const t of LAND_UNIT_TYPES) foes[t] += other.hp[t];
  let sum = 0; // in hundred-millionths
  for (const t of LAND_UNIT_TYPES) {
    const base = Math.ceil(army.hp[t] / UNIT_HP[t]) * power[t] * 100 * ledPercent(army, t) * edgePercent(t, foes, ground);
    sum += (t === 'mountain' ? Math.floor((base * MOUNTAIN_STRENGTH_PERCENT * terrain) / 10000) : base) * (100 + rankPercent(army.xp?.[t]));
  }
  let strength = Math.floor(sum / 100000000);
  if (army.surprise) strength = Math.floor((strength * 125) / 100);
  if (army.riverRounds) strength = Math.floor((strength * RIVER_ATTACK_PERCENT) / 100);
  return strength;
}

/** percent of its cover a nation loses here to the storm troops among its attackers, by their share of the attack */
function stormed(state: GameState, battle: Battle, nation: NationId): number {
  let all = 0, storm = 0;
  for (const a of battle.armies) {
    if (!areAtWar(state, a.owner, nation)) continue;
    for (const t of LAND_UNIT_TYPES) {
      const power = Math.ceil(a.hp[t] / UNIT_HP[t]) * ATTACK_PER_UNIT[t];
      all += power;
      if (t === 'storm') storm += power;
    }
  }
  return all > 0 ? Math.floor((STORM_PERCENT * storm) / all) : 0;
}

/** One round of a battle: everyone strikes at once, and what is destroyed leaves the state. */
export function fightRound(state: GameState, battle: Battle): void {
  const province = state.provinces[battle.province];
  const sea = battle.atSea === true;
  const nations = [...new Set(battle.armies.map((a) => a.owner))].sort((x, y) => x - y);
  const incoming = new Map<NationId, number>(nations.map((n) => [n, 0]));

  for (const nation of nations) {
    const atHome = battle.inProvince && province.owner === nation;
    let strength = 0;
    for (const army of battle.armies) if (army.owner === nation) strength += armyStrength(state, battle, army, atHome);
    if (atHome)
      strength = Math.floor((strength * (100 + province.morale) * (province.hero === 'varga' ? HERO_PERCENT.varga : 100)) / 20000);
    const damage = Math.floor((strength * randInt(state, DAMAGE_ROLL_MIN, DAMAGE_ROLL_MAX)) / 100);
    const enemies = nations.filter((other) => areAtWar(state, nation, other));
    if (enemies.length === 0) continue;
    const share = Math.max(1, Math.floor(damage / enemies.length));
    for (const enemy of enemies) incoming.set(enemy, incoming.get(enemy)! + share);
  }

  // how many each stands against, for what the survivors learn
  const against = new Map(battle.armies.map((a) => [a, battle.armies.reduce((n, b) => n + (areAtWar(state, a.owner, b.owner) ? unitCount(b) : 0), 0)]));

  for (const nation of nations) {
    let damage = incoming.get(nation)!;
    if (damage <= 0) continue;
    if (battle.inProvince && province.owner === nation) {
      const fortress = 100 - Math.floor((defensePercent(province) * (100 - stormed(state, battle, nation))) / 100);
      damage = Math.max(1, Math.floor((damage * (100 - TERRAIN_DEFENSE[province.terrain]) * fortress * (province.place === 'stronghold' ? 100 - STRONGHOLD_PERCENT : 100)) / 1000000));
    }
    for (const army of battle.armies) {
      if (army.owner !== nation || damage <= 0) continue;
      // on land ships are not hit, and go down with the army if its land units are gone; at sea every unit can be hit,
      // the ships first (ships alone are an army still)
      // an army that has dug itself in takes less; field works by engineers are better cover, and the two do not add up
      const cover = army.dugIn && battle.inProvince && !(province.owner === nation && province.fieldworks) ? 100 - Math.floor((ENTRENCH_PERCENT * (100 - stormed(state, battle, nation))) / 100) : 100;
      let own = Math.max(1, Math.floor((damage * cover) / 100));
      for (const t of sea ? SEA_HIT_ORDER : LAND_UNIT_TYPES) {
        // under their hero armoured cars and tanks take more before they are out of it
        const tough = army.hero === 'stahl' && (t === 'armored' || t === 'tank') ? HERO_PERCENT.stahl : 100;
        const all = Math.floor((army.hp[t] * tough) / 100), hit = Math.min(own, all);
        army.hp[t] = hit === all ? 0 : army.hp[t] - Math.ceil((hit * 100) / tough);
        own -= hit;
      }
      damage = Math.floor((own * 100) / cover);
    }
  }

  for (const army of battle.armies) {
    if (sea && army.path.length && routeAt(army, 0) === 'sail') drown(army);
    // a river penalty runs three rounds of the fighting, whoever is hit
    if (army.riverRounds) {
      army.riverRounds -= 1;
      if (army.riverRounds <= 0) delete army.riverRounds;
    }
    if ((sea ? allHp(army) : landHp(army)) > 0) continue;
    state.armies.splice(state.armies.indexOf(army), 1);
    const where = battle.inProvince ? battle.province : army.at;
    state.fallen = { ...state.fallen, [where]: (state.fallen?.[where] ?? 0) + 1 };
    pushEvent(state, { tick: state.tick, type: 'armyDestroyed', nation: army.owner, province: army.at });
  }
  const left = battle.armies.filter((a) => state.armies.includes(a));
  for (const army of left) afterRound(army, against.get(army) ?? 0, left.some((b) => areAtWar(state, army.owner, b.owner)));
}

/** Marks who is fighting, and once per game hour lets every battle run one round. */
export function resolveCombat(state: GameState): void {
  const battles = findBattles(state);
  followBattles(state, battles);
  const fighting = new Set<Army>();
  for (const battle of battles) {
    if (!battle.armies.some((a) => a.inBattle))
      pushEvent(state, {
        tick: state.tick,
        type: 'battle',
        nations: [...new Set(battle.armies.map((a) => a.owner))].sort((x, y) => x - y),
        province: battle.inProvince ? battle.province : battle.armies.reduce((m, a) => (a.id < m.id ? a : m)).at,
      });
    for (const army of battle.armies) fighting.add(army);
  }
  for (const army of state.armies) {
    army.inBattle = fighting.has(army);
    // a crossing nobody contests costs nothing: the penalty goes the moment it is clear there is no battle
    if (!army.inBattle) {
      delete army.riverRounds;
      delete army.met;
    }
  }

  if (state.tick % STEPS_PER_HOUR !== 0) return;
  for (const battle of battles) {
    noteCauses(state, battle);
    const before = state.battles ? battle.armies.map(countUnits) : [];
    fightRound(state, battle);
    if (state.battles) battle.armies.forEach((a, i) => noteLoss(state, a, before[i]));
  }
  if (state.battles) closeBattles(state, battles);
  // the surprise is spent with the first round (or was never needed)
  for (const army of state.armies) delete army.surprise;
}
