import { MAX_EVENTS } from '../../src/sim/balance';
import { pushEvent } from '../../src/sim/movement';
import { applyOrder } from '../../src/sim/orders';
import { step } from '../../src/sim/step';
import { tiny } from './helpers';

test('army covers 30 km in 23 steps and reports arrival', () => {
  const g = tiny();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  for (let i = 0; i < 22; i++) step(g);
  expect(g.armies[0].at).toBe(0);
  step(g);
  expect(g.armies[0]).toMatchObject({ at: 1, path: [], progressM: 0 });
  expect(g.events.at(-1)).toMatchObject({ type: 'arrived', army: 0, province: 1 });
  expect(g.tick).toBe(23);
});

test('passing through a province gives no arrival event until the end', () => {
  const g = tiny();
  g.provinces[2].owner = 0;
  g.armies.pop();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
  for (let i = 0; i < 45; i++) step(g);
  expect(g.events.filter((e) => e.type === 'arrived')).toEqual([]);
  step(g);
  expect(g.events.filter((e) => e.type === 'arrived').length).toBe(1);
  expect(g.armies[0].at).toBe(2);
});

test('halt on the march stops at the next province', () => {
  const g = tiny();
  g.provinces[2].owner = 0;
  g.armies.pop();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
  step(g);
  applyOrder(g, { type: 'halt', nation: 0, army: 0 });
  for (let i = 0; i < 200; i++) step(g);
  expect(g.armies[0].at).toBe(1);
});

test('called back on the march it turns round where it is', () => {
  const g = tiny();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  step(g);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 0 });
  expect(g.armies[0]).toMatchObject({ at: 1, path: [0], returning: true });
});

test('events are capped at MAX_EVENTS', () => {
  const g = tiny();
  for (let i = 0; i < 300; i++) pushEvent(g, { tick: i, type: 'eliminated', nation: 0 });
  expect(g.events.length).toBe(MAX_EVENTS);
  expect(g.events[0].tick).toBe(100);
});

test('step does nothing once there is a winner', () => {
  const g = tiny();
  g.winner = 0;
  step(g);
  expect(g.tick).toBe(0);
});

test('a railway doubles the pace out of your own province, but not out of anybody else\'s', () => {
  const walk = (prep: (g: ReturnType<typeof tiny>) => void) => {
    const g = tiny();
    prep(g);
    applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
    let n = 0;
    while (g.armies[0].at !== 1 && n < 500) {
      step(g);
      n++;
    }
    return n;
  };
  const plain = walk(() => {});
  const rail = walk((g) => (g.provinces[0].buildings = ['railway']));
  const foreign = walk((g) => {
    g.provinces[0].buildings = ['railway'];
    g.provinces[0].owner = 1;
    g.provinces[1].owner = 1;
    g.armies = g.armies.filter((a) => a.id === 0);
  });
  expect(plain).toBe(23);
  expect(rail).toBe(12);
  expect(foreign).toBe(23);
});

test("a world of many nations keeps more events, so a player's own news is not pushed out by everyone else's", async () => {
  const { EVENTS_PER_NATION, createWorldGame } = await import('../../src/sim');
  const { WORLD } = await import('../../src/world/world');
  const { pushEvent } = await import('../../src/sim/movement');
  const g = createWorldGame(WORLD, { seed: 1, human: 0 });
  for (let i = 0; i < 5000; i++) pushEvent(g, { tick: 0, type: 'arrived', nation: 1, army: 0, province: 0 });
  expect(g.events.length).toBe(g.nations.length * EVENTS_PER_NATION);
});
