// Measures the daily score of a computers-only world game (npx tsx scripts/probe-score.ts).
import { decideOrders } from '../src/ai/simpleAi';
import { AI_INTERVAL_STEPS } from '../src/app/loop';
import { SCORE_RULES } from '../src/sim/balance';
import { applyOrder, createWorldGame, step, STEPS_PER_DAY, viewFor } from '../src/sim';
import { candidateGroups, scoreAll } from '../src/sim/score';
import { WORLD } from '../src/world/world';

const DAYS = 80;
const seeds = process.argv.slice(2).map(Number).filter((n) => n > 0);

for (const seed of seeds.length ? seeds : [1, 2, 3]) {
  const state = createWorldGame(WORLD, { seed, human: null, rules: SCORE_RULES });
  console.log(`=== seed ${seed} ===`);
  while (state.tick < DAYS * STEPS_PER_DAY) {
    for (const nation of state.nations) {
      if (!nation.alive || nation.isHuman || (state.tick + nation.id) % AI_INTERVAL_STEPS !== 0) continue;
      for (const order of decideOrders(viewFor(state, nation.id))) applyOrder(state, order);
    }
    step(state);
    if (state.tick % STEPS_PER_DAY !== 0) continue;
    const day = state.tick / STEPS_PER_DAY;
    if (day % 10 !== 0) continue;
    const scores = scoreAll(state);
    const top = state.nations
      .map((n) => ({ id: n.id, c: scores[n.id] }))
      .sort((a, b) => b.c.total - a.c.total)
      .slice(0, 5)
      .map(({ id, c }) => `#${id}=${c.total}[L${c.land} B${c.building} A${c.army} M${c.morale} R${c.rule} E${c.economy}]`);
    const groups = candidateGroups(state, scores, { requirePlayer: false })
      .filter((g) => g.members.length > 1)
      .sort((a, b) => b.total - a.total)
      .slice(0, 3)
      .map((g) => `{${g.members.join('+')}}=${g.total}`);
    console.log(`day ${day}: ${top.join(' ')} | groups ${groups.join(' ') || '-'} | winner ${state.winner}`);
  }
}
