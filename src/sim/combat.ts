import {
  ATTACK_PER_UNIT, DAMAGE_ROLL_MAX, DAMAGE_ROLL_MIN, DEFENSE_PER_UNIT, FIELDWORKS_DEFENSE, FORTRESS_DEFENSE, MOUNTAIN_STRENGTH_PERCENT,
  MOUNTAIN_TERRAIN_PERCENT, RIVER_ATTACK_PERCENT, STEPS_PER_HOUR, TERRAIN_DEFENSE, UNIT_HP,
} from './balance';
import { pushEvent, routeAt, stepM } from './movement';
import { areAtWar } from './relations';
import { randInt } from './rng';
import { project } from './statecraft';
import { LAND_UNIT_TYPES, type Army, type GameState, type NationId, type ProvinceId } from './types';

export interface Battle {
  /** the province, or for a road battle the lower province id of the road */
  province: ProvinceId;
  /** true when fought inside a province (owner gets terrain and morale effects) */
  inProvince: boolean;
  armies: Army[];
}

/** All places where armies of nations at war are in contact, in a fixed order. */
function findBattles(state: GameState): Battle[] {
  const standing = new Map<ProvinceId, Army[]>();
  const onRoad = new Map<string, { a: ProvinceId; b: ProvinceId; armies: Army[] }>();
  for (const army of state.armies) {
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
  for (const province of [...standing.keys()].sort((x, y) => x - y)) {
    const armies = standing.get(province)!;
    // only armies with an enemy here take part; a nation at peace with everyone present stands aside
    const fighters = armies.filter((x) => armies.some((y) => areAtWar(state, x.owner, y.owner)));
    if (fighters.length) battles.push({ province, inProvince: true, armies: fighters });
  }
  const roads = [...onRoad.values()].sort((x, y) => x.a - y.a || x.b - y.b);
  for (const road of roads) {
    // armies heading in opposite directions have met once the shares of the road they have covered add up to the whole
    // (a river can make the same road longer for one of them than for the other)
    const len = (x: Army) => stepM(state, x, x.at, x.path[0], routeAt(x, 0));
    const met = road.armies.filter((x) =>
      road.armies.some((y) => {
        if (y.at === x.at || !areAtWar(state, x.owner, y.owner)) return false;
        const xl = len(x), yl = len(y);
        return x.progressM * yl + y.progressM * xl >= xl * yl;
      }),
    );
    if (met.length) battles.push({ province: road.a, inProvince: false, armies: met });
  }
  return battles;
}

/** Hit points of the land units: an army with none left is destroyed, ships and all. */
function landHp(army: Army): number {
  let hp = 0;
  for (const t of LAND_UNIT_TYPES) hp += army.hp[t];
  return hp;
}

/**
 * One army's fighting strength in a round, before the defender's morale and the nation's spending: the unit powers, mountain
 * troops stronger (and stronger or weaker with the ground, inside a province), then the surprise of a track and the river
 * penalty of a crossing. Summed in hundredths and floored once, so small armies do not lose to rounding. Ships add nothing.
 */
export function armyStrength(state: GameState, battle: Battle, army: Army, atHome: boolean): number {
  const power = atHome ? DEFENSE_PER_UNIT : ATTACK_PER_UNIT;
  const terrain = battle.inProvince ? MOUNTAIN_TERRAIN_PERCENT[state.provinces[battle.province].terrain] : 100;
  let sum = 0; // in ten-thousandths
  for (const t of LAND_UNIT_TYPES) {
    const base = Math.ceil(army.hp[t] / UNIT_HP) * power[t] * 10000;
    sum += t === 'mountain' ? Math.floor((base * MOUNTAIN_STRENGTH_PERCENT * terrain) / 10000) : base;
  }
  let strength = Math.floor(sum / 10000);
  if (army.surprise) strength = Math.floor((strength * 125) / 100);
  if (army.riverRounds) strength = Math.floor((strength * RIVER_ATTACK_PERCENT) / 100);
  return strength;
}

function fightRound(state: GameState, battle: Battle): void {
  const province = state.provinces[battle.province];
  const nations = [...new Set(battle.armies.map((a) => a.owner))].sort((x, y) => x - y);
  const incoming = new Map<NationId, number>(nations.map((n) => [n, 0]));

  for (const nation of nations) {
    const atHome = battle.inProvince && province.owner === nation;
    let strength = 0;
    for (const army of battle.armies) if (army.owner === nation) strength += armyStrength(state, battle, army, atHome);
    if (atHome)
      strength = Math.floor((strength * (100 + province.morale)) / 200);
    // a nation that spends on its military fights harder
    const sc = state.nations[nation]?.statecraft;
    if (sc) strength = Math.floor((strength * project(sc, { baseMoney: 0, wars: 0, starving: false }).combat) / 100);
    const damage = Math.floor((strength * randInt(state, DAMAGE_ROLL_MIN, DAMAGE_ROLL_MAX)) / 100);
    const enemies = nations.filter((other) => areAtWar(state, nation, other));
    if (enemies.length === 0) continue;
    const share = Math.max(1, Math.floor(damage / enemies.length));
    for (const enemy of enemies) incoming.set(enemy, incoming.get(enemy)! + share);
  }

  for (const nation of nations) {
    let damage = incoming.get(nation)!;
    if (damage <= 0) continue;
    if (battle.inProvince && province.owner === nation) {
      // a fortress and field works do not add up: the larger cut applies
      const cut = Math.max(province.buildings.includes('fortress') ? FORTRESS_DEFENSE : 0, province.fieldworks ? FIELDWORKS_DEFENSE : 0);
      const fortress = 100 - cut;
      damage = Math.max(1, Math.floor((damage * (100 - TERRAIN_DEFENSE[province.terrain]) * fortress) / 10000));
    }
    for (const army of battle.armies) {
      if (army.owner !== nation || damage <= 0) continue;
      // ships take no part on land: they are not hit, and go down with the army if its land units are gone
      for (const t of LAND_UNIT_TYPES) {
        const hit = Math.min(damage, army.hp[t]);
        army.hp[t] -= hit;
        damage -= hit;
      }
    }
  }

  for (const army of battle.armies) {
    // a river penalty runs three rounds of the fighting, whoever is hit
    if (army.riverRounds) {
      army.riverRounds -= 1;
      if (army.riverRounds <= 0) delete army.riverRounds;
    }
    if (landHp(army) > 0) continue;
    state.armies.splice(state.armies.indexOf(army), 1);
    pushEvent(state, { tick: state.tick, type: 'armyDestroyed', nation: army.owner, province: army.at });
  }
}

/** Marks who is fighting, and once per game hour lets every battle run one round. */
export function resolveCombat(state: GameState): void {
  const battles = findBattles(state);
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
    if (!army.inBattle) delete army.riverRounds;
  }

  if (state.tick % STEPS_PER_HOUR !== 0) return;
  for (const battle of battles) fightRound(state, battle);
  // the surprise is spent with the first round (or was never needed)
  for (const army of state.armies) delete army.surprise;
}
