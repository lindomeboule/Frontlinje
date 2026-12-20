import { FULL_LAND_PERCENT, SCORE_ARMY_UNITS, SCORE_BUILDINGS_PER_PROVINCE, SCORE_INCOME, SCORE_PART_MAX } from './balance';
import { dailyYield } from './economy';
import { areAtWar } from './relations';
import { project, type Projection } from './statecraft';
import { unitCount, type GameState, type NationId, type ScoreCard } from './types';

/** provinces that give a full land score: 10 % of all, rounded up */
export function fullLand(provinceCount: number): number {
  return Math.ceil((provinceCount * FULL_LAND_PERCENT) / 100);
}

const part = (value: number, goal: number): number => Math.min(SCORE_PART_MAX, Math.floor((SCORE_PART_MAX * Math.max(0, value)) / goal));

/** the nation's projected daily money from its provinces, tax, budget, government and wars (as in viewFor) */
export function dailyProjection(state: GameState, nation: NationId): Projection | null {
  const self = state.nations[nation];
  if (!self) return null;
  let baseMoney = 0;
  for (const p of state.provinces) if (p.owner === nation) baseMoney += dailyYield(p)[1];
  let wars = 0;
  for (const n of state.nations) if (n.alive && n.id !== nation && areAtWar(state, nation, n.id)) wars++;
  return project(self.statecraft, { baseMoney, wars, starving: false });
}

/** the nation's net money a day */
export function dailyNet(state: GameState, nation: NationId): number {
  return dailyProjection(state, nation)?.net ?? 0;
}

export function scoreNation(state: GameState, nation: NationId): ScoreCard {
  const self = state.nations[nation];
  if (!self || !self.alive) return { land: 0, building: 0, army: 0, morale: 0, rule: 0, economy: 0, total: 0 };
  const m = fullLand(state.provinces.length);
  let owned = 0;
  let buildings = 0;
  let morale = 0;
  for (const p of state.provinces)
    if (p.owner === nation) {
      owned++;
      buildings += p.buildings.length;
      morale += p.morale;
    }
  let units = 0;
  for (const a of state.armies) if (a.owner === nation) units += unitCount(a);
  const { stability, discontent } = self.statecraft;
  const land = part(owned, m);
  const building = part(buildings, SCORE_BUILDINGS_PER_PROVINCE * m);
  const army = part(units, SCORE_ARMY_UNITS);
  const moraleScore = part(morale, m * 80);
  const rule = Math.min(SCORE_PART_MAX, Math.floor((SCORE_PART_MAX * Math.max(0, stability - discontent) * Math.min(owned, m)) / (100 * m)));
  const economy = part(dailyNet(state, nation), SCORE_INCOME);
  return { land, building, army, morale: moraleScore, rule, economy, total: land + building + army + moraleScore + rule + economy };
}

export function scoreAll(state: GameState): ScoreCard[] {
  return state.nations.map((n) => scoreNation(state, n.id));
}
