import { JOIN_LAST_DAY, joinOpen } from '../../src/match/joinWindow';
import { STEPS_PER_DAY } from '../../src/sim/balance';

test('the join window is open up to and including displayed day 20', () => {
  expect(JOIN_LAST_DAY).toBe(20);
  expect(joinOpen('waiting', 0)).toBe(true);
  // tick of the last step of 0-based day 19, shown as "Dag 20"
  expect(joinOpen('running', 20 * STEPS_PER_DAY - 1)).toBe(true);
  // first step of 0-based day 20, shown as "Dag 21"
  expect(joinOpen('running', 20 * STEPS_PER_DAY)).toBe(false);
  expect(joinOpen('over', 0)).toBe(false);
});
