import { expect, test } from 'vitest';
import { deserialize, serialize } from '../../src/app/save';
import { setDayLength, rate, rateUnit } from '../../src/game/realTime';
import { applyOrder, step, STOCK_KEYS } from '../../src/sim';
import { tiny } from '../sim/helpers';

test('a game saved when amounts were a tenth of what they are now goes on with as much as it had', () => {
  const g = tiny();
  g.relations = ['peace'];
  expect(applyOrder(g, { type: 'propose', nation: 1, target: 0, kind: 'trade', trade: { give: 'money', giveAmount: 30, get: 'food', getAmount: 20 } })).toEqual({ ok: true });
  for (let i = 0; i < 5; i++) step(g);
  const text = serialize(g), same = deserialize(text);
  expect(same.nations.map((n) => n.stock)).toEqual(g.nations.map((n) => n.stock));
  expect(serialize(same)).toBe(text);

  const { amounts, ...old } = JSON.parse(text);
  expect(amounts).toBe(10);
  const now = deserialize(JSON.stringify(old));
  now.nations.forEach((n, i) => {
    for (const k of STOCK_KEYS) {
      expect(n.stock[k]).toBe(g.nations[i].stock[k] * 10);
      expect(n.today!.sum[k]).toBe(g.nations[i].today!.sum[k] * 10);
    }
  });
  expect(now.proposals.find((p) => p.kind === 'trade')?.trade).toMatchObject({ giveAmount: 300, getAmount: 200 });
  // once: saved again it says how it counts
  expect(deserialize(serialize(now)).nations[0].stock).toEqual(now.nations[0].stock);
  expect(() => deserialize(JSON.stringify({ ...old, amounts: 7 }))).toThrow();
});

test('what comes in is told by the hour, and by the minute when the day is short', () => {
  setDayLength(24 * 3_600_000);
  expect([rate(980), rate(100), rate(-98), rateUnit()]).toEqual([41, 4.2, -4.1, '/h']);
  setDayLength(4 * 3_600_000);
  expect([rate(980), rateUnit()]).toEqual([245, '/h']);
  setDayLength(6 * 60_000);
  expect([rate(980), rateUnit()]).toEqual([163, '/min']);
  setDayLength(24_000);
  expect([rate(9950), rateUnit()]).toEqual([415, '/s']);
  setDayLength(0);
});
