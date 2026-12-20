import { eliminatedText, rejoinChoices } from '../../src/game/rejoin';
import { STEPS_PER_DAY } from '../../src/sim/balance';

test('choices are alive, computer-run nations nobody has, by name', () => {
  const nations = [
    { id: 0, name: 'Sweden', alive: false, isHuman: true },
    { id: 1, name: 'Norway', alive: true, isHuman: true },
    { id: 2, name: 'Denmark', alive: true, isHuman: false },
    { id: 3, name: 'Finland', alive: false, isHuman: false },
    { id: 4, name: 'Albania', alive: true, isHuman: false },
    { id: 5, name: 'Estonia', alive: true, isHuman: false },
  ];
  expect(rejoinChoices(nations, [5])).toEqual([
    { id: 4, name: 'Albania' },
    { id: 2, name: 'Denmark' },
  ]);
});

test('the banner offers a new nation only while the join window is open', () => {
  expect(eliminatedText('running', 20 * STEPS_PER_DAY - 1)).toEqual({ text: 'Your nation has been eliminated. Pick a new nation, run by the computer.', canChoose: true });
  expect(eliminatedText('running', 20 * STEPS_PER_DAY)).toEqual({ text: 'Your nation has been eliminated. You can follow the match to the end.', canChoose: false });
  expect(eliminatedText('over', 0).canChoose).toBe(false);
});
