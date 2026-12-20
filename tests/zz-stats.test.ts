import { writeFileSync } from 'node:fs';
import { createGame, unitCount } from '../src/sim';
import { runWithAi } from './sim/helpers';
test('stats', () => {
  const out: string[] = [];
  for (const [n, ppn, seeds] of [[6, 7, [1, 2, 3, 4, 5, 6]], [12, 7, [1, 2]], [100, 6, [1]]] as const)
    for (const seed of seeds) {
      const g = createGame({ seed, nations: n, provincesPerNation: ppn, humanNation: null });
      const sizes = g.nations.map((x) => g.provinces.filter((p) => p.owner === x.id).length);
      const t = performance.now();
      runWithAi(g, n === 100 ? 144 * 60 : 144 * 400);
      const units: Record<string, number> = {};
      for (const a of g.armies) for (const [k, v] of Object.entries(a.hp)) units[k] = (units[k] ?? 0) + Math.ceil(v / 10);
      const b: Record<string, number> = {};
      for (const p of g.provinces) for (const x of p.buildings) b[x] = (b[x] ?? 0) + 1;
      out.push(`n=${n} seed=${seed} sizes=${Math.min(...sizes)}-${Math.max(...sizes)} winner=${g.winner} day=${Math.floor(g.tick / 144)} alive=${g.nations.filter((x) => x.alive).length} ms=${Math.round(performance.now() - t)} armies=${g.armies.length} units=${JSON.stringify(units)} b=${JSON.stringify(b)} starv=${g.events.filter((e) => e.type === 'starving').length} upr=${g.events.filter((e) => e.type === 'uprising').length}`);
    }
  writeFileSync('stats.txt', out.join('\n'));
}, 600000);
