import { ViewThrottle } from '../../src/game/refresh';

test('progress made inside the waiting time is still shown once the time has passed, even if the clock has stopped', () => {
  const t = new ViewThrottle(150);
  expect(t.due(0, 1, false)).toBe(true); // first step: shown
  expect(t.due(40, 1, false)).toBe(false); // the winning step, too soon after
  expect(t.due(80, 0, false)).toBe(false); // the clock has stopped
  expect(t.due(160, 0, false)).toBe(true); // shown anyway once 150 ms have passed
  expect(t.due(400, 0, false)).toBe(false); // and then nothing more to show
});

test('an order is shown at once', () => {
  const t = new ViewThrottle(150);
  t.due(0, 1, false);
  expect(t.due(10, 0, true)).toBe(true);
});
