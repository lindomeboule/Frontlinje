import { applyOrder, createGame, viewFor } from '../../src/sim';
import { setRelation } from '../../src/sim/relations';
import { actionsFor, armyStance, attitude, diplomacyKey, proposalText } from '../../src/game/diplomacy';
import { armyClicked } from '../../src/game/input';
import { place, tiny } from '../sim/helpers';

const kinds = (g: ReturnType<typeof tiny>, other = 1) => actionsFor(viewFor(g, 0), other).map((a) => a.action);

test('what can be done with a nation depends on how we stand', () => {
  const g = tiny();
  expect(kinds(g)).toEqual(['peace']);
  setRelation(g, 0, 1, 'peace');
  expect(kinds(g)).toEqual(['passage', 'alliance', 'trade', 'declareWar']);
  setRelation(g, 0, 1, 'passage');
  expect(kinds(g)).toEqual(['alliance', 'trade', 'cancelTreaty', 'declareWar']);
  setRelation(g, 0, 1, 'alliance');
  expect(kinds(g)).toEqual(['trade', 'cancelTreaty', 'declareWar']);
});

test('nothing can be done with yourself or with a nation that is out', () => {
  const g = tiny();
  expect(kinds(g, 0)).toEqual([]);
  g.nations[1].alive = false;
  expect(kinds(g)).toEqual([]);
});

test('a proposal already made, or just turned down, cannot be made again', () => {
  const g = tiny();
  setRelation(g, 0, 1, 'peace');
  applyOrder(g, { type: 'propose', nation: 0, target: 1, kind: 'alliance' });
  expect(actionsFor(viewFor(g, 0), 1).find((a) => a.action === 'alliance')).toMatchObject({ disabled: 'Waiting for an answer.' });
  applyOrder(g, { type: 'respond', nation: 1, proposal: 0, accept: false });
  expect(actionsFor(viewFor(g, 0), 1).find((a) => a.action === 'alliance')).toMatchObject({ disabled: expect.stringContaining('Turned down') });
  expect(actionsFor(viewFor(g, 0), 1).find((a) => a.action === 'passage')!.disabled).toBeNull();
});

test('attitude in words', () => {
  expect(attitude(40)).toBe('friendly');
  expect(attitude(-40)).toBe('hostile');
  expect(attitude(0)).toBe('neutral');
});

test('armies are marked as own, enemy, ally or neutral', () => {
  const g = createGame({ seed: 3, nations: 4 });
  setRelation(g, 0, 1, 'war');
  setRelation(g, 0, 2, 'alliance');
  const v = viewFor(g, 0);
  expect([0, 1, 2, 3].map((n) => armyStance(v, n))).toEqual(['mine', 'enemy', 'ally', 'neutral']);
});

test('proposals in words', () => {
  const g = tiny();
  setRelation(g, 0, 1, 'peace');
  applyOrder(g, { type: 'propose', nation: 1, target: 0, kind: 'trade', trade: { give: 'money', giveAmount: 48, get: 'food', getAmount: 20 } });
  applyOrder(g, { type: 'propose', nation: 1, target: 0, kind: 'alliance' });
  const v = viewFor(g, 0);
  expect(v.proposals.map((p) => proposalText(v, p))).toEqual([
    'Ett offers 48 money for 20 food.',
    'Ett proposes an alliance.',
  ]);
});

test('a proposal from an unknown nation falls back to the shared wording', () => {
  const g = tiny();
  const v = viewFor(g, 0);
  expect(proposalText(v, { from: 99, kind: 'peace' } as never)).toBe('Unknown country proposes peace.');
});

test('the diplomacy key changes with relations, proposals and feelings, not with time', () => {
  const g = tiny();
  setRelation(g, 0, 1, 'peace');
  const key = diplomacyKey(viewFor(g, 0));
  g.tick += 50;
  expect(diplomacyKey(viewFor(g, 0))).toBe(key);
  applyOrder(g, { type: 'propose', nation: 1, target: 0, kind: 'alliance' });
  const k2 = diplomacyKey(viewFor(g, 0));
  expect(k2).not.toBe(key);
  g.opinion[1][0] = 50;
  expect(diplomacyKey(viewFor(g, 0))).not.toBe(k2);
});

test('clicking an army of a nation you are not at war with only selects it', () => {
  const g = tiny();
  setRelation(g, 0, 1, 'alliance');
  place(g, 1, 1);
  const sel = { army: 0, province: null };
  expect(armyClicked(viewFor(g, 0), sel, 1, true)).toEqual({ selection: { army: 1, province: null } });
});
