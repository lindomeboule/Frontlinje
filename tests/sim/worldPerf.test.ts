import { createWorldGame, STEPS_PER_DAY } from '../../src/sim';
import { WORLD } from '../../src/world/world';
import { runWithAi } from './helpers';

test('two game days of the whole world with every nation played by the computer run in a few seconds', () => {
  const g = createWorldGame(WORLD, { seed: 9, human: null });
  const t0 = performance.now();
  runWithAi(g, STEPS_PER_DAY * 2);
  const ms = performance.now() - t0;
  console.log(`two world days: ${Math.round(ms)} ms`);
  expect(g.tick).toBe(STEPS_PER_DAY * 2);
  // at the fastest speed a game day lasts 3 s of real time, so two days must fit in 6 s; alone this takes about
  // 1.4 s with eight provinces per nation, and the limit leaves room for the rest of the suite running in parallel
  expect(ms).toBeLessThan(9000);
}, 60000);
