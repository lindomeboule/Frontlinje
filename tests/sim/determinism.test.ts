import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyOrder, createGame, step } from '../../src/sim';
import { allAtWar } from './helpers';

function run(seed: number): string {
  const g = createGame({ seed, nations: 6, humanNation: null });
  allAtWar(g);
  for (let t = 0; t < 2000; t++) {
    if (t % 50 === 0)
      for (const a of [...g.armies]) {
        const nb = g.provinces[a.at].neighbors;
        applyOrder(g, { type: 'move', nation: a.owner, army: a.id, to: nb[(t / 50 + a.id) % nb.length].to });
      }
    step(g);
  }
  return JSON.stringify(g);
}

test('same seed and same orders give identical state after 2000 steps', () => {
  expect(run(7)).toBe(run(7));
});

test('different seeds diverge', () => {
  expect(run(7)).not.toBe(run(8));
});

test('the scripted run actually exercises battles and conquest', () => {
  const g = JSON.parse(run(7));
  expect(g.tick).toBeGreaterThan(0);
  expect(g.provinces.some((p: { morale: number }) => p.morale < 80)).toBe(true);
});

test('sim and ai sources use no forbidden globals', () => {
  const forbidden = /Math\.random|\bDate\b|\bwindow\b|\bdocument\b|localStorage|\bperformance\b|src\/ui|\.\.\/ui|\.\.\/app/;
  for (const dir of ['src/sim', 'src/ai'])
    for (const file of readdirSync(dir))
      if (file.endsWith('.ts')) expect({ file, bad: forbidden.test(readFileSync(join(dir, file), 'utf8')) }).toEqual({ file, bad: false });
});
