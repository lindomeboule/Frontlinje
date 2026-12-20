import { eliminatedText, rejoinChoices } from '../../src/game/rejoin';
import { STEPS_PER_DAY } from '../../src/sim/balance';

test('choices are alive, computer-run nations nobody has, by name', () => {
  const nations = [
    { id: 0, name: 'Sverige', alive: false, isHuman: true },
    { id: 1, name: 'Norge', alive: true, isHuman: true },
    { id: 2, name: 'Danmark', alive: true, isHuman: false },
    { id: 3, name: 'Finland', alive: false, isHuman: false },
    { id: 4, name: 'Albanien', alive: true, isHuman: false },
    { id: 5, name: 'Estland', alive: true, isHuman: false },
  ];
  expect(rejoinChoices(nations, [5])).toEqual([
    { id: 4, name: 'Albanien' },
    { id: 2, name: 'Danmark' },
  ]);
});

test('the banner offers a new nation only while the join window is open', () => {
  expect(eliminatedText('running', 20 * STEPS_PER_DAY - 1)).toEqual({ text: 'Ditt land är utslaget. Välj ett nytt land som styrs av datorn.', canChoose: true });
  expect(eliminatedText('running', 20 * STEPS_PER_DAY)).toEqual({ text: 'Ditt land är utslaget. Du kan följa matchen till slutet.', canChoose: false });
  expect(eliminatedText('over', 0).canChoose).toBe(false);
});
