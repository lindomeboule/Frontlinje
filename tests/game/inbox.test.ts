import { viewFor } from '../../src/sim';
import { inboxCount, postBadgeCount } from '../../src/game/ui/inboxCount';
import { tiny } from '../sim/helpers';

const proposal = (id: number, from: number, to: number, rejected = false) => ({
  id, from, to, kind: 'peace' as const, trade: null, expires: 1000, rejected,
});

test('the Post badge counts proposals waiting for my answer', () => {
  const g = tiny();
  g.proposals = [proposal(0, 1, 0), proposal(1, 1, 0), proposal(2, 0, 1)];
  expect(inboxCount(viewFor(g, 0))).toBe(2);
});

test('a proposal I turned down no longer counts', () => {
  const g = tiny();
  g.proposals = [proposal(0, 1, 0, true), proposal(1, 1, 0)];
  expect(inboxCount(viewFor(g, 0))).toBe(1);
});

test('nothing waiting gives zero', () => {
  expect(inboxCount(viewFor(tiny(), 0))).toBe(0);
});

test('a pending away summary counts as one more Post item', () => {
  const g = tiny();
  g.proposals = [proposal(0, 1, 0)];
  expect(postBadgeCount(viewFor(g, 0), true)).toBe(2);
  expect(postBadgeCount(viewFor(g, 0), false)).toBe(1);
  expect(postBadgeCount(viewFor(tiny(), 0), true)).toBe(1);
});
