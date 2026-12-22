import { WORLD } from '../../src/world/world';
import { eliminatedText, rejoinChoices } from '../../src/game/rejoin';
import { STEPS_PER_DAY } from '../../src/sim/balance';

test('choices are alive, computer-run nations nobody has, by name', () => {
  const big = WORLD.nations.flatMap((n, i) => (n.provinces.length >= 8 ? [i] : [])), small = WORLD.nations.findIndex((n) => n.provinces.length === 6);
  const nations = [
    { id: big[0], name: 'Sweden', alive: false, isHuman: true },
    { id: big[1], name: 'Norway', alive: true, isHuman: true },
    { id: big[2], name: 'Denmark', alive: true, isHuman: false },
    { id: big[3], name: 'Finland', alive: false, isHuman: false },
    { id: big[4], name: 'Albania', alive: true, isHuman: false },
    { id: big[5], name: 'Estonia', alive: true, isHuman: false },
    { id: small, name: 'Belize', alive: true, isHuman: false }, // always the computer's
  ];
  expect(rejoinChoices(nations, [big[5]])).toEqual([
    { id: big[4], name: 'Albania' },
    { id: big[2], name: 'Denmark' },
  ]);
});

test('the banner offers a new nation only while the join window is open', () => {
  expect(eliminatedText('running', 20 * STEPS_PER_DAY - 1)).toEqual({ text: 'Your nation has been eliminated. Pick a new nation, run by the computer.', canChoose: true });
  expect(eliminatedText('running', 20 * STEPS_PER_DAY)).toEqual({ text: 'Your nation has been eliminated. You can follow the match to the end.', canChoose: false });
  expect(eliminatedText('over', 0).canChoose).toBe(false);
});
