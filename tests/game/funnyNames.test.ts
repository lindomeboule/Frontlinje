import { gameNames, playerNames } from '../../src/game/lobby/funnyNames';
import { cleanAccountName } from '../../server/accounts';

test('every idea for a player is a name the server takes', () => {
  for (let i = 0; i < 1000; i++) for (const n of playerNames(3)) expect(cleanAccountName(n), n).toBe(n);
});

test('ideas for a game fit in its name, and new ideas are other ones', () => {
  for (let i = 0; i < 300; i++) for (const n of gameNames(3)) {
    expect(n.length, n).toBeLessThanOrEqual(40);
    expect(n).not.toMatch(/^Operation the /);
  }
  for (const make of [playerNames, gameNames]) {
    const first = make(3), next = make(3, first);
    expect(new Set([...first, ...next]).size).toBe(6);
  }
});
