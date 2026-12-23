import { withSurprise } from '../../src/game/map/surprise';
import { noUnits, viewFor, applyOrder, step, type GameState, type Province } from '../../src/sim';
import { STEPS_PER_HOUR } from '../../src/sim/balance';
import { ACTION_LABEL, armyActions, armyClickOrder, bombardTargets, livePick, paveTargets, pickOrder, sailTargets, type PickAction } from '../../src/game/map/armyActions';
import { tiny } from '../sim/helpers';

// sea map as in tests/sim/bombard.test.ts: 0 own coast (the fleet), 1 enemy coast 250 km away (A), 2 enemy coast 400 km away (B),
// 3 inland enemy, 4 coast of a nation at peace, 5 enemy coast 100 km away but not in 0's reach
const A = 1, B = 2, INLAND = 3, PEACE = 4, OUT = 5;
function seaMap(): GameState {
  const g = tiny();
  const xs = [0, 250, 400, 100, 200, 100];
  const owners = [0, 1, 1, 1, 2, 1];
  const sails: Record<number, number[]> = { 0: [A, B, PEACE], [A]: [0, B], [B]: [0, A] };
  g.provinces = xs.map((x, id): Province => ({
    id, name: `S${id}`, center: [x, id === OUT ? 50 : 0],
    polygon: [[x - 15, -15], [x + 15, -15], [x + 15, 15], [x - 15, 15]],
    neighbors: [], terrain: id === INLAND ? 'plain' : 'coast', owner: owners[id], morale: 80, resource: 'food',
    buildings: [], construction: null, recruiting: null,
    ...(sails[id] ? { sails: sails[id] } : {}),
  }));
  g.nations.push({ ...g.nations[1], id: 2, name: 'Tre', capital: PEACE, stock: { ...g.nations[1].stock } });
  g.relations = ['war', 'peace', 'war'];
  g.opinion = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  g.width = 500;
  g.armies = [
    { id: 0, owner: 0, hp: { ...noUnits(), infantry: 100, ship: 20, battleship: 40 }, at: 0, path: [], progressM: 0, inBattle: false },
    { id: 1, owner: 1, hp: { ...noUnits(), infantry: 100 }, at: A, path: [], progressM: 0, inBattle: false },
  ];
  g.nextArmyId = 2;
  return g;
}
// ten infantry (hp 100 = 10 units) and ships: one ship per ten units
const fleet = (g: GameState, hp: Partial<ReturnType<typeof noUnits>>) => { g.armies[0].hp = { ...noUnits(), ...hp }; };
const actions = (g: GameState, id = 0) => { const v = viewFor(g, 0); return armyActions(v, v.armies.find((a) => a.id === id)!); };
const army0 = (g: GameState) => { const v = viewFor(g, 0); return { v, a: v.armies.find((a) => a.id === 0)! }; };

test('labels are the exact copy', () => {
  expect(ACTION_LABEL).toEqual({ sail: 'Sail to…', bombard: 'Bombard', stopBombard: 'Stop bombarding', dig: 'Dig trenches', entrench: 'Dig in', force: 'Forced march', calm: 'Usual pace', pave: 'Build road', patrol: 'Patrol', stopPatrol: 'Stop patrol' });
});

test('sail needs ships enough, a port with a sailing reach and a way in', () => {
  const g = seaMap();
  fleet(g, { infantry: 100, ship: 10 }); // 10 land units, one ship
  expect(actions(g)).toContain('sail');
  fleet(g, { infantry: 110, ship: 10 }); // 11 land units: not enough ships
  expect(actions(g)).not.toContain('sail');
  fleet(g, { infantry: 100 }); // no ships
  expect(actions(g)).not.toContain('sail');
  fleet(g, { infantry: 100, ship: 10 });
  g.provinces[0].sails = [];
  expect(actions(g)).not.toContain('sail');
  delete g.provinces[0].sails;
  expect(actions(g)).not.toContain('sail');
  g.provinces[0].sails = [PEACE]; // a country at peace can be attacked, but not a player's in the peace at the start
  expect(sailTargets(army0(g).v, army0(g).a)).toEqual([PEACE]);
  g.rules = { ...g.rules, peaceDays: 5 };
  g.nations[g.provinces[PEACE].owner].isHuman = true;
  expect(sailTargets(army0(g).v, army0(g).a)).toEqual([]);
  g.provinces[0].sails = [A];
  g.provinces[0].terrain = 'plain'; // not in a port
  expect(actions(g)).not.toContain('sail');
  g.provinces[0].terrain = 'coast';
  g.armies[0].path = [1];
  g.armies[0].routes = ['sail'];
  expect(actions(g)).not.toContain('sail'); // already under way
  g.armies[0].path = [];
  g.armies[0].inBattle = true;
  expect(actions(g)).toEqual([]);
});

test('bombard needs a battleship and an enemy coast on the same sea within 300 km', () => {
  const g = seaMap();
  expect(actions(g)).toContain('bombard');
  expect(bombardTargets(army0(g).v, army0(g).a)).toEqual([A]); // B is 400 km off, the rest are not at war, inland or out of reach
  fleet(g, { infantry: 100 });
  expect(actions(g)).not.toContain('bombard');
  fleet(g, { ship: 10, destroyer: 14 });
  expect(actions(g)).not.toContain('bombard');
  fleet(g, { battleship: 40 });
  expect(actions(g)).toContain('bombard');
  g.relations = ['peace', 'peace', 'war'];
  expect(actions(g)).not.toContain('bombard');
});

test('stopBombard shows while the order stands, and in battle too', () => {
  const g = seaMap();
  expect(actions(g)).not.toContain('stopBombard');
  g.armies[0].bombard = A;
  expect(actions(g)).toContain('stopBombard');
  g.armies[0].inBattle = true;
  expect(actions(g)).toEqual(['stopBombard']);
  const { v, a } = army0(g);
  expect(applyOrder(g, { type: 'bombard', nation: 0, army: a.id, target: null }).ok).toBe(true);
  expect(v.me).toBe(0);
});

test('dig needs an engineer, standing, friendly ground and no field works', () => {
  const g = tiny();
  g.armies.pop();
  g.armies[0].hp = { ...noUnits(), infantry: 50 };
  expect(armyActions(viewFor(g, 0), viewFor(g, 0).armies[0])).not.toContain('dig');
  g.armies[0].hp.engineer = 10;
  expect(actions(g)).toContain('dig');
  g.provinces[0].fieldworks = true;
  expect(actions(g)).not.toContain('dig');
  delete g.provinces[0].fieldworks;
  g.armies[0].at = 2; // an enemy province
  expect(actions(g)).not.toContain('dig');
  g.relations = ['alliance']; // an ally's province
  expect(actions(g)).toContain('dig');
  g.armies[0].at = 0;
  g.armies[0].path = [1];
  expect(actions(g)).not.toContain('dig');
});

test('pave needs an engineer and an unpaved track', () => {
  const g = tiny();
  g.armies.pop();
  g.armies[0].hp = { ...noUnits(), infantry: 50 };
  const track = () => { for (const [x, y] of [[0, 1], [1, 0]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true; };
  track();
  expect(actions(g)).not.toContain('pave');
  g.armies[0].hp.engineer = 10;
  expect(actions(g)).toContain('pave');
  expect(paveTargets(army0(g).v, army0(g).a)).toEqual([1]);
  g.paved = [[0, 1]];
  expect(actions(g)).not.toContain('pave');
  g.paved = [];
  delete g.provinces[0].neighbors.find((e) => e.to === 1)!.track;
  expect(actions(g)).not.toContain('pave');
});

test('other nations armies have no actions', () => {
  const g = seaMap();
  const { v, a } = army0(g);
  expect(armyActions(v, { ...a, owner: 1 })).toEqual([]);
});

/** every province, for every pick: pickOrder gives an order exactly when the sim would take it */
function mirror(g: GameState, picks: PickAction[]): number {
  let ok = 0;
  const { v, a } = army0(g);
  for (const action of picks)
    for (const p of g.provinces) {
      const picked = pickOrder(v, a, action, p.id), order = picked && withSurprise(v, picked);
      const sim = order ? applyOrder(structuredClone(g), order).ok : false;
      if (order) {
        expect(sim, `${action} ${p.id}`).toBe(true);
        ok++;
      } else {
        // the same order made by hand is refused
        const hand = action === 'sail' ? { type: 'sail' as const, nation: 0, army: 0, to: p.id } : action === 'bombard' ? { type: 'bombard' as const, nation: 0, army: 0, target: p.id } : { type: 'pave' as const, nation: 0, army: 0, to: p.id };
        expect(applyOrder(structuredClone(g), hand).ok, `${action} ${p.id} refused`).toBe(false);
      }
    }
  return ok;
}

test('pickOrder is the sim order for a target and null for another province', () => {
  const g = seaMap();
  const { v, a } = army0(g);
  fleet(g, { infantry: 100, ship: 20, battleship: 40 });
  expect(pickOrder(viewFor(g, 0), army0(g).a, 'sail', A)).toEqual({ type: 'sail', nation: 0, army: 0, to: A });
  expect(pickOrder(v, a, 'bombard', A)).toEqual({ type: 'bombard', nation: 0, army: 0, target: A });
  expect(pickOrder(v, a, 'bombard', B)).toBeNull();
  expect(pickOrder(v, a, 'sail', 3)).toBeNull();
  expect(pickOrder(v, a, 'pave', 1)).toBeNull();
});

test('every pick mirrors the sim, on land and at sea', () => {
  const g = seaMap();
  fleet(g, { infantry: 100, ship: 20, battleship: 40 });
  expect(mirror(g, ['sail', 'bombard', 'pave'])).toBeGreaterThan(2);
  // a track and engineers
  const t = tiny();
  t.armies.pop();
  t.armies[0].hp = { ...noUnits(), infantry: 50, engineer: 10 };
  for (const [x, y] of [[0, 1], [1, 0]]) t.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
  expect(mirror(t, ['sail', 'bombard', 'pave'])).toBe(1);
  // a fleet under way shells what is within 300 km of where it is
  const s = seaMap();
  fleet(s, { battleship: 40 });
  expect(applyOrder(s, { type: 'sail', nation: 0, army: 0, to: B }).ok).toBe(true);
  s.relations = ['war', 'war', 'war'];
  for (let i = 0; i < STEPS_PER_HOUR * 6; i++) step(s);
  expect(s.armies.find((a) => a.id === 0)!.path.length).toBe(1);
  expect(mirror(s, ['bombard'])).toBeGreaterThan(0);
});

test('no dig or road is offered while the same work is under way', () => {
  const g = tiny();
  g.armies.pop();
  g.armies[0].hp = { ...noUnits(), infantry: 50, engineer: 10 };
  for (const [x, y] of [[0, 1], [1, 0]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
  expect(actions(g)).toEqual(['dig', 'entrench', 'force', 'pave']);
  g.armies[0].work = { kind: 'dig', done: 99 };
  expect(actions(g)).toEqual(['entrench', 'force', 'pave']);
  g.armies[0].work = { kind: 'pave', to: 1, done: 99 };
  expect(actions(g)).toEqual(['dig', 'entrench', 'force']);
});

test('a click on an army during a pick is a click on its province, and never a march', () => {
  const g = seaMap();
  const { v, a } = army0(g);
  const enemy = { ...v.armies[0], id: 1, owner: 1, at: A };
  expect(armyClickOrder(v, a, 'bombard', enemy)).toEqual({ type: 'bombard', nation: 0, army: 0, target: A });
  // an army on a province that is no target: no order at all
  expect(armyClickOrder(v, a, 'bombard', { ...enemy, at: B })).toBeNull();
  expect(armyClickOrder(v, a, 'sail', { ...enemy, at: INLAND })).toBeNull();
});

test('a pick lives only while its army is the selected one', () => {
  const g = seaMap();
  const { a } = army0(g);
  const pick = { army: 0, action: 'sail' as const };
  expect(livePick(pick, a)).toBe(pick);
  expect(livePick(pick, null)).toBeNull();
  expect(livePick(pick, { ...a, id: 5 })).toBeNull();
  expect(livePick(null, a)).toBeNull();
});
