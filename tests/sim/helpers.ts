import { CONQUEST_RULES } from '../../src/sim/balance';
import { START_STATECRAFT } from '../../src/sim/statecraft';
import { noUnits, type ArmyId, type GameState, type Province, type ProvinceId } from '../../src/sim/types';

const statecraft = () => ({ ...START_STATECRAFT, budget: { ...START_STATECRAFT.budget } });

/** Four provinces in a row 0–1–2–3, 30 km apart. Nation 0 owns 0–1, nation 1 owns 2–3, at war. One 5-unit army each. */
export function tiny(): GameState {
  const provinces: Province[] = [0, 1, 2, 3].map((id) => ({
    id,
    name: `P${id}`,
    center: [id * 30, 0] as [number, number],
    polygon: [[id * 30 - 15, -15], [id * 30 + 15, -15], [id * 30 + 15, 15], [id * 30 - 15, 15]] as [number, number][],
    neighbors: [id - 1, id + 1].filter((n) => n >= 0 && n <= 3).map((to) => ({ to, km: 30 })),
    terrain: 'plain' as const,
    owner: id < 2 ? 0 : 1,
    morale: 80,
    resource: 'food' as const,
    buildings: [],
    construction: null,
    recruiting: null,
  }));
  const stock = () => ({ food: 1000, wood: 1000, iron: 1000, coal: 1000, oil: 1000, money: 1000 });
  return {
    version: 7,
    seed: 1,
    rng: 1,
    tick: 0,
    width: 120,
    height: 30,
    provinces,
    nations: [
      { id: 0, name: 'Noll', color: '#c33', capital: 0, isHuman: true, alive: true, stock: stock(), statecraft: statecraft() },
      { id: 1, name: 'Ett', color: '#33c', capital: 3, isHuman: false, alive: true, stock: stock(), statecraft: statecraft() },
    ],
    armies: [
      { id: 0, owner: 0, hp: { ...noUnits(), infantry: 50, cavalry: 0, artillery: 0, armored: 0 }, at: 0, path: [], progressM: 0, inBattle: false },
      { id: 1, owner: 1, hp: { ...noUnits(), infantry: 50, cavalry: 0, artillery: 0, armored: 0 }, at: 3, path: [], progressM: 0, inBattle: false },
    ],
    nextArmyId: 2,
    events: [],
    winner: null,
    relations: ['war'],
    peaceMade: [-1],
    proposals: [],
    nextProposalId: 0,
    opinion: [[0, 0], [0, 0]],
    rules: CONQUEST_RULES,
    scores: [],
  };
}

/** Every nation at war with every other (as in stage 1); also sizes the opinion table to the nations. */
export function allAtWar(g: GameState): void {
  const n = g.nations.length;
  g.relations = new Array((n * (n - 1)) / 2).fill('war');
  g.peaceMade = new Array((n * (n - 1)) / 2).fill(-1);
  g.opinion = g.nations.map(() => new Array<number>(n).fill(0));
}

/** Put an army standing still in a province. */
export function place(g: GameState, army: ArmyId, province: ProvinceId): void {
  const a = g.armies.find((x) => x.id === army)!;
  a.at = province;
  a.path = [];
  a.progressM = 0;
}

import { decideOrders } from '../../src/ai/simpleAi';
import { applyOrder, step, viewFor } from '../../src/sim';

/** Run the game with the AI playing every living nation, the same schedule GameLoop uses. Stops at a winner. */
export function runWithAi(g: GameState, steps: number): void {
  for (let i = 0; i < steps && g.winner === null; i++) {
    for (const n of g.nations)
      if (n.alive && (g.tick + n.id) % 36 === 0) for (const o of decideOrders(viewFor(g, n.id))) applyOrder(g, o);
    step(g);
  }
}
