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
  // at the fastest speed a game day lasts 3 s of real time; the sim must take well under that
  expect(ms).toBeLessThan(3000);
}, 60000);
