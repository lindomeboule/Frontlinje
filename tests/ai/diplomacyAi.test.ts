import { noUnits } from '../../src/sim';
import { decideOrders } from '../../src/ai/simpleAi';
import { AI_PEACEFUL_DAYS } from '../../src/ai/diplomacyAi';
import { applyOrder, createGame, step, STEPS_PER_DAY, viewFor, type GameState, type Order } from '../../src/sim';
import { relationOf, setRelation } from '../../src/sim/relations';
import { runWithAi, tiny } from '../sim/helpers';
import { pushEvent } from '../../src/sim/movement';

const ordersOf = (g: GameState, n: number) => decideOrders(viewFor(g, n));
const ofType = <T extends Order['type']>(orders: Order[], type: T) => orders.filter((o) => o.type === type) as Extract<Order, { type: T }>[];

/** tiny() at peace, with a quiet start behind it. */
function peaceful(): GameState {
  const g = tiny();
  setRelation(g, 0, 1, 'peace');
  g.tick = AI_PEACEFUL_DAYS * STEPS_PER_DAY;
  g.nations[0].isHuman = false;
  return g;
}

describe('war', () => {
  test('keeps the peace for the first days of a game', () => {
    const g = peaceful();
    g.tick = 0;
    expect(ofType(ordersOf(g, 0), 'declareWar')).toEqual([]);
  });

  test('declares war on a neighbour that is no stronger when it is at war with nobody', () => {
    const g = peaceful();
    expect(ofType(ordersOf(g, 0), 'declareWar')).toEqual([{ type: 'declareWar', nation: 0, target: 1 }]);
  });

  test('does not attack a stronger neighbour, an ally, or while already at war', () => {
    const stronger = peaceful();
    stronger.provinces[1].owner = 1;
    expect(ofType(ordersOf(stronger, 0), 'declareWar')).toEqual([]);
    const ally = peaceful();
    setRelation(ally, 0, 1, 'alliance');
    expect(ofType(ordersOf(ally, 0), 'declareWar')).toEqual([]);
    const busy = createGame({ seed: 3, nations: 3, humanNation: null });
    busy.tick = AI_PEACEFUL_DAYS * STEPS_PER_DAY;
    setRelation(busy, 0, 2, 'war');
    expect(ofType(ordersOf(busy, 0), 'declareWar')).toEqual([]);
  });

  test('does not march into the land of a nation it is at peace with', () => {
    const g = peaceful();
    g.tick = 0;
    g.armies[0].hp.infantry = 200;
    expect(ofType(ordersOf(g, 0), 'move')).toEqual([]);
  });
});

describe('answers', () => {
  const answerOf = (g: GameState) => ofType(ordersOf(g, 1), 'respond');

  test('a losing side asks for peace, and the winner says no while it is ahead', () => {
    const g = tiny(); // at war
    g.nations[0].isHuman = false;
    g.provinces[2].owner = 0; // nation 1 is down to one province
    expect(ofType(ordersOf(g, 1), 'propose')).toContainEqual({ type: 'propose', nation: 1, target: 0, kind: 'peace' });
    applyOrder(g, { type: 'propose', nation: 1, target: 0, kind: 'peace' });
    expect(ofType(ordersOf(g, 0), 'respond')).toEqual([{ type: 'respond', nation: 0, proposal: 0, accept: false }]);
  });

  test('accepts peace when the war goes badly', () => {
    const g = tiny();
    g.provinces[1].owner = 1; // nation 0 is down to one province
    applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'peace' });
    g.provinces[1].owner = 0;
    g.provinces[2].owner = 0; // and now nation 1 is
    expect(answerOf(g)).toEqual([{ type: 'respond', nation: 1, proposal: 0, accept: true }]);
  });

  test('allies with a nation it likes, or that fights the same enemy; not with one it dislikes', () => {
    const g = peaceful();
    applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'alliance' });
    expect(answerOf(g)[0].accept).toBe(false);
    g.opinion[1][0] = 40;
    expect(answerOf(g)[0].accept).toBe(true);
  });

  test('takes a trade that gives it more than it costs, and only if it can spare the goods', () => {
    const g = peaceful();
    applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'trade', trade: { give: 'money', giveAmount: 600, get: 'food', getAmount: 200 } });
    expect(answerOf(g)[0].accept).toBe(true);
    g.nations[1].stock.food = 250; // would leave too little to feed its army
    expect(answerOf(g)[0].accept).toBe(false);
    const cheap = peaceful();
    applyOrder(cheap, { type: 'propose', nation: 0, target: 1, kind: 'trade', trade: { give: 'money', giveAmount: 200, get: 'food', getAmount: 200 } });
    expect(ofType(ordersOf(cheap, 1), 'respond')[0].accept).toBe(false);
  });

  test('turns down what no longer fits instead of giving an order the game refuses', () => {
    const g = peaceful();
    applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'passage' });
    g.opinion[1][0] = 50;
    setRelation(g, 0, 1, 'war');
    expect(answerOf(g)).toEqual([{ type: 'respond', nation: 1, proposal: 0, accept: false }]);
  });
});

describe('proposals', () => {
  test('when one nation grows too big, the others seek allies against it', () => {
    const g = createGame({ seed: 3, nations: 4, humanNation: null });
    g.tick = AI_PEACEFUL_DAYS * STEPS_PER_DAY;
    const big = 3;
    for (const p of g.provinces) if (p.owner === 2) p.owner = big; // nation 3 swallowed nation 2
    g.nations[2].alive = false;
    g.armies = g.armies.filter((a) => a.owner !== 2);
    setRelation(g, 0, big, 'war');
    setRelation(g, 1, big, 'war');
    const asks = ofType(ordersOf(g, 0), 'propose').filter((o) => o.kind === 'alliance');
    expect(asks.map((o) => o.target)).toContain(1);
  });

  test('a nation short of food offers money for it', () => {
    const g = peaceful();
    g.tick = 0; // still the peaceful days: no war in the way
    g.nations[0].stock = { food: 40, wood: 0, iron: 0, coal: 0, oil: 0, money: 3000 };
    g.provinces[0].resource = 'wood';
    g.provinces[1].resource = 'wood';
    const trades = ofType(ordersOf(g, 0), 'propose').filter((o) => o.kind === 'trade');
    expect(trades).toEqual([expect.objectContaining({ target: 1, trade: expect.objectContaining({ give: 'money', get: 'food' }) })]);
    expect(applyOrder(g, trades[0]).ok).toBe(true);
  });

  test('does not make the same proposal again while one is open or was just turned down', () => {
    const g = peaceful();
    g.tick = 0;
    g.nations[0].stock = { food: 40, wood: 0, iron: 0, coal: 0, oil: 0, money: 3000 };
    g.provinces[0].resource = 'wood';
    g.provinces[1].resource = 'wood';
    for (const o of ordersOf(g, 0)) expect(applyOrder(g, o).ok).toBe(true);
    expect(ofType(ordersOf(g, 0), 'propose').filter((o) => o.kind === 'trade')).toEqual([]);
    applyOrder(g, { type: 'respond', nation: 1, proposal: g.proposals[0].id, accept: false });
    expect(ofType(ordersOf(g, 0), 'propose').filter((o) => o.kind === 'trade')).toEqual([]);
  });
});

describe('whole games', () => {
  test('wars break out, treaties are made, and computer games still end with a winner', () => {
    let wars = 0, treaties = 0, winners = 0;
    for (const seed of [1, 2, 3, 4]) {
      const g = createGame({ seed, nations: 6, humanNation: null });
      g.rules = { ...g.rules, challenge: true }; // filler countries stop growing, these fight it out
      for (let i = 0; i < 300 * STEPS_PER_DAY && g.winner === null; i += STEPS_PER_DAY) {
        const from = g.tick;
        runWithAi(g, STEPS_PER_DAY);
        for (const e of g.events.filter((x) => x.tick >= from)) {
          if (e.type === 'warDeclared') wars++;
          if (e.type === 'treaty') treaties++;
        }
      }
      if (g.winner !== null) winners++;
      for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) if (a !== b) expect(relationOf(g, a, b)).toBe(relationOf(g, b, a));
    }
    expect(wars).toBeGreaterThan(4);
    expect(treaties).toBeGreaterThan(0);
    expect(winners).toBe(4);
  }, 120_000);
});

test('an army cut off by a nation at peace is not ordered home along a road it may not take', () => {
  // 0-1-2-3: nation 1 owns 0 (an enclave), 2 and 3 (capital); nation 0 owns 1 and is at peace with nation 1
  const g = tiny();
  g.nations[1].isHuman = false;
  g.provinces[0].owner = 1;
  g.provinces[1].owner = 0;
  g.nations[0].capital = 1;
  g.armies[0].at = 1;
  // nation 2 is at war with nation 1 and stands next to its capital
  g.nations.push({ ...g.nations[1], id: 2, name: 'Två', capital: 1, stock: { ...g.nations[1].stock } });
  g.relations = ['peace', 'peace', 'war'];
  g.peaceMade = [-1, -1, -1];
  g.opinion = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  g.armies.push({ id: 2, owner: 1, hp: { ...noUnits(), infantry: 30, cavalry: 0, artillery: 0, armored: 0 }, at: 0, path: [], progressM: 0, inBattle: false });
  g.armies.push({ id: 3, owner: 2, hp: { ...noUnits(), infantry: 200, cavalry: 0, artillery: 0, armored: 0 }, at: 2, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 4;
  const orders = ordersOf(g, 1);
  for (const o of orders) expect({ o, r: applyOrder(g, o) }).toEqual({ o, r: { ok: true } });
});

/** Five provinces in a row owned by nations 0, 1, 2, 2, 3; nation 2 is the computer deciding. */
function row5(): GameState {
  const g = tiny();
  g.provinces.push({ ...g.provinces[3], id: 4, name: 'P4', center: [120, 0], polygon: [[105, -15], [135, -15], [135, 15], [105, 15]], neighbors: [{ to: 3, km: 30 }] });
  g.provinces[3].neighbors.push({ to: 4, km: 30 });
  [0, 1, 2, 2, 3].forEach((owner, i) => (g.provinces[i].owner = owner));
  g.nations = [0, 1, 2, 3].map((id) => ({ ...g.nations[1], id, name: `N${id}`, capital: [0, 1, 2, 4][id], isHuman: id === 0, stock: { ...g.nations[1].stock } }));
  g.armies = [{ id: 0, owner: 2, hp: { ...noUnits(), infantry: 50, cavalry: 0, artillery: 0, armored: 0 }, at: 2, path: [], progressM: 0, inBattle: false }];
  g.nextArmyId = 1;
  g.relations = new Array(6).fill('peace');
  g.peaceMade = new Array(6).fill(-1);
  g.opinion = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  g.tick = AI_PEACEFUL_DAYS * STEPS_PER_DAY;
  return g;
}

test('between equally weak neighbours it picks one that is not already fighting, not simply the lowest number', () => {
  const g = row5();
  setRelation(g, 0, 1, 'war'); // nation 1 already has a war on its hands
  expect(ofType(ordersOf(g, 2), 'declareWar')).toEqual([{ type: 'declareWar', nation: 2, target: 3 }]);
});

test('does not declare war again on a nation it made peace with in the last ten days, however busy the log', () => {
  const g = row5();
  g.provinces[0].owner = 2;
  g.provinces[1].owner = 2; // only nation 3 is left as a neighbour
  setRelation(g, 2, 3, 'war');
  expect(applyOrder(g, { type: 'propose', nation: 3, target: 2, kind: 'peace' }).ok).toBe(true);
  expect(applyOrder(g, { type: 'respond', nation: 2, proposal: g.proposals[0].id, accept: true }).ok).toBe(true);
  for (let i = 0; i < 300; i++) pushEvent(g, { tick: g.tick, type: 'arrived', nation: 0, army: 0, province: 0 });
  expect(ofType(ordersOf(g, 2), 'declareWar')).toEqual([]);
  g.tick += 10 * STEPS_PER_DAY;
  expect(ofType(ordersOf(g, 2), 'declareWar')).toEqual([{ type: 'declareWar', nation: 2, target: 3 }]);
});

test('offered both alliance and passage by a friend, it answers so that the game refuses none of its orders', () => {
  const g = tiny();
  g.relations = ['peace'];
  g.opinion[1][0] = 60;
  expect(applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'alliance' }).ok).toBe(true);
  expect(applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'passage' }).ok).toBe(true);
  const orders = ordersOf(g, 1);
  expect(orders.filter((o) => o.type === 'respond').length).toBeGreaterThan(0);
  for (const o of orders) expect(applyOrder(g, o)).toEqual({ ok: true });
  expect(relationOf(g, 0, 1)).toBe('alliance');
});

test('goods coming in from a trade it accepts are not spent before they arrive', () => {
  const g = tiny();
  g.relations = ['peace'];
  g.nations[1].stock = { food: 5000, wood: 5000, iron: 0, coal: 5000, oil: 5000, money: 20000 };
  g.nations[0].stock.iron = 4000;
  expect(applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'trade', trade: { give: 'iron', giveAmount: 3000, get: 'food', getAmount: 100 } }).ok).toBe(true);
  const orders = ordersOf(g, 1);
  expect(orders).toContainEqual(expect.objectContaining({ type: 'respond', accept: true }));
  g.nations[0].stock.iron = 0; // the offer can no longer be paid
  for (const o of orders) if (o.type !== 'respond') expect(applyOrder(g, o)).toEqual({ ok: true });
});
