import { GameLoop, MAX_STEPS_PER_ADVANCE } from '../../src/app/loop';
import { createGame, STEPS_PER_DAY } from '../../src/sim';

test('paused loop runs nothing', () => {
  const l = new GameLoop(createGame({ seed: 1, nations: 6 }));
  expect(l.speed).toBe(0);
  expect(l.advance(10_000)).toBe(0);
});

test('600x runs one step per real second', () => {
  const l = new GameLoop(createGame({ seed: 1, nations: 6 }));
  l.speed = 600;
  expect(l.advance(1000)).toBe(1);
  expect(l.advance(500)).toBe(0);
  expect(l.advance(500)).toBe(1);
  expect(l.state.tick).toBe(2);
});

test('pausing forgets the fraction of a step that was owed', () => {
  const l = new GameLoop(createGame({ seed: 1, nations: 6 }));
  l.speed = 600;
  l.advance(900);
  l.speed = 0;
  l.advance(0);
  l.speed = 600;
  expect(l.advance(200)).toBe(0);
});

test('a huge gap is capped and the backlog dropped', () => {
  const l = new GameLoop(createGame({ seed: 1, nations: 6 }));
  l.speed = 3600;
  expect(l.advance(3_600_000)).toBe(MAX_STEPS_PER_ADVANCE);
  expect(l.advance(0)).toBe(0);
});

test('bad time values run nothing', () => {
  const l = new GameLoop(createGame({ seed: 1, nations: 6 }));
  l.speed = 600;
  expect(l.advance(NaN)).toBe(0);
  expect(l.advance(-5000)).toBe(0);
  expect(l.advance(1000)).toBe(1);
});

test('submitted orders apply at once, also while paused; rejected ones are reported and returned', () => {
  const rejected: string[] = [];
  const g = createGame({ seed: 1, nations: 6 });
  const l = new GameLoop(g, { onRejected: (_o, r) => rejected.push(r) });
  const mine = g.armies.find((a) => a.owner === 0)!;
  const target = g.provinces[mine.at].neighbors[0].to;
  expect(l.submit({ type: 'move', nation: 0, army: mine.id, to: target })).toEqual({ ok: true });
  expect(mine.path).toEqual([target]);
  expect(l.submit({ type: 'move', nation: 0, army: 999, to: target }).ok).toBe(false);
  expect(rejected.length).toBe(1);
});

test('AI nations act, the human nation does not', () => {
  const g = createGame({ seed: 1, nations: 6 });
  const l = new GameLoop(g);
  l.speed = 3600;
  for (let i = 0; i < 300; i++) l.advance(10_000);
  expect(g.armies.filter((a) => a.owner === 0).every((a) => a.path.length === 0 && a.at === g.nations[0].capital)).toBe(true);
  expect(g.events.some((e) => e.type === 'conquered' && e.nation !== 0)).toBe(true);
});

test('onDay fires once per game day', () => {
  let days = 0;
  const l = new GameLoop(createGame({ seed: 1, nations: 6 }), { onDay: () => days++ });
  l.speed = 3600;
  while (l.state.tick < 2 * STEPS_PER_DAY) l.advance(10_000);
  expect(days).toBe(2);
});

test('the speeds of the top bar: a game day in 4 hours, 40 minutes, 6 minutes and 24 seconds', async () => {
  const { UI_SPEEDS } = await import('../../src/app/loop');
  const { STEPS_PER_DAY } = await import('../../src/sim');
  for (const [gear, seconds] of [[1, 14400], [2, 2400], [3, 360], [4, 24]] as const) {
    const l = new GameLoop(createGame({ seed: 1, nations: 2 }));
    l.speed = UI_SPEEDS[gear];
    let steps = 0;
    for (let i = 0; i < 1200; i++) steps += l.advance((seconds * 1000) / 1200);
    expect(steps).toBe(STEPS_PER_DAY);
  }
});
