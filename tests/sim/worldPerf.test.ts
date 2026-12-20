import { createWorldGame, STEPS_PER_DAY } from '../../src/sim';
import { WORLD } from '../../src/world/world';
import { runWithAi } from './helpers';

test('two game days of the whole world with every nation played by the computer run in a few seconds', () => {
  // at the fastest speed a game day lasts 3 s of real time, so two days must fit in 6 s. Alone this takes about 1.4 s
  // with eight provinces per nation; while the rest of the suite runs in parallel one run can be slow, so the best of three counts
  let best = Infinity;
  for (let run = 0; run < 3 && best >= 6000; run++) {
    const g = createWorldGame(WORLD, { seed: 9, human: null });
    const t0 = performance.now();
    runWithAi(g, STEPS_PER_DAY * 2);
    best = Math.min(best, performance.now() - t0);
    expect(g.tick).toBe(STEPS_PER_DAY * 2);
  }
  console.log(`two world days: ${Math.round(best)} ms`);
  expect(best).toBeLessThan(6000);
}, 60000);
