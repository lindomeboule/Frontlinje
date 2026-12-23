import { OLD_FLAGS } from '../../src/world/scenarios';
import { readFileSync } from 'node:fs';
import { FLAG_COLS, FLAG_H, FLAG_W, flagCell } from '../../src/game/art/flags';
import { WORLD } from '../../src/world/world';

test('theSheetHasAPlaceForEveryCountry', () => {
  const png = readFileSync('public/art/flags.png'), w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  expect([w, h]).toEqual([FLAG_COLS * FLAG_W, Math.ceil((WORLD.nations.length + OLD_FLAGS.length + 48) / FLAG_COLS) * FLAG_H]);
  const [x, y] = flagCell(WORLD.nations.length - 1);
  expect(x + FLAG_W <= w && y + FLAG_H <= h).toBe(true);
});
