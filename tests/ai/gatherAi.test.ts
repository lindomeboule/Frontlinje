import { AI_FIELD_ARMY_MIN, decideOrders } from '../../src/ai/simpleAi';
import { createWorldGame, noUnits, UNIT_HP, viewFor } from '../../src/sim';
import { setRelation } from '../../src/sim/relations';
import { WORLD } from '../../src/world/world';

test('a few soldiers alone gather in the capital; an army sets out for the front', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: null });
  const id = (name: string) => g.nations.find((n) => n.name === name)!.id;
  const me = id('Finland'), capital = g.nations[me].capital, foe = id('Lapponia');
  // a province next to the capital, and not next to the enemy
  const next = g.provinces[capital].neighbors.map((e) => e.to).find((p) => g.provinces[p].owner === me && g.provinces[p].neighbors.every((e) => g.provinces[e.to].owner !== foe))!;
  setRelation(g, me, foe, 'war');
  const template = g.armies.find((a) => a.owner === me)!;
  const orderFor = (men: number) => {
    const army = { ...structuredClone(template), id: 9999, at: next, hp: { ...noUnits(), infantry: men * UNIT_HP.infantry } };
    return decideOrders(viewFor({ ...g, armies: [...g.armies, army] }, me)).find((o) => 'army' in o && o.army === 9999);
  };
  expect(orderFor(1)).toEqual({ type: 'move', nation: me, army: 9999, to: capital });
  const many = orderFor(AI_FIELD_ARMY_MIN);
  expect(many).toBeDefined();
  expect(many).not.toMatchObject({ to: capital });
});
