import { GameLoop } from '../../src/app/loop';
import { missedSteps, SOLO_AWAY_DAYS } from '../../src/app/soloClock';
import { createGame, STEPS_PER_DAY } from '../../src/sim';

const HOUR = 3600_000;

test('at the slow speeds the game goes on while the page is closed, for three game days at most', () => {
  expect(missedSteps({ at: 0, gear: 1 }, 4 * HOUR)).toBe(STEPS_PER_DAY);
  expect(missedSteps({ at: 0, gear: 2 }, (2 * HOUR) / 3)).toBe(STEPS_PER_DAY);
  expect(missedSteps({ at: 0, gear: 1 }, 100 * HOUR)).toBe(SOLO_AWAY_DAYS * STEPS_PER_DAY);
  expect(missedSteps({ at: 0, gear: 1 }, 1000)).toBe(0);
});

test('paused, at the fast speeds, or with a clock that went backwards nothing is missed', () => {
  expect([missedSteps(null, HOUR), missedSteps({ at: 0, gear: 0 }, HOUR), missedSteps({ at: 0, gear: 3 }, HOUR), missedSteps({ at: HOUR, gear: 1 }, 0)]).toEqual([0, 0, 0, 0]);
});

test('what was missed is played bit by bit, and gives the same game as if it had been watched', () => {
  const a = new GameLoop(createGame({ seed: 4, nations: 6 })), b = new GameLoop(createGame({ seed: 4, nations: 6 }));
  a.behind = 200;
  let t = 0, rounds = 0;
  while (a.behind > 0) a.catchUp(5, () => t++), rounds++;
  expect(rounds).toBeGreaterThan(10);
  b.speed = 600;
  for (let i = 0; i < 200; i++) b.advance(1000);
  expect(a.state).toEqual(b.state);
});
