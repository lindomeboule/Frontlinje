import { noUnits } from '../../src/sim';
import { applyOrder, viewFor } from '../../src/sim';
import { marchOdds } from '../../src/game/map/odds';
import { unitsText } from '../../src/game/words';
import { armyButtonCount, armyLine, armyPeekNeed, armyTitle, armyRows, armyStatus, homeProvince, mayChooseTarget, routeTap, sentBy, sentLine } from '../../src/game/mobile/shell';
import { sentText } from '../../src/game/map/sent';
import type { TargetMode } from '../../src/game/mobile/rules';
import { tiny } from '../sim/helpers';

// tiny(): provinces 0-1 are mine (nation 0), 2-3 are nation 1's, at war. Army 0 is mine at 0, army 1 is theirs at 3.
const mine = () => viewFor(tiny(), 0);
const OFF: TargetMode = { kind: 'off' };

test('army status words', () => {
  const v = mine();
  const a = v.armies.find((x) => x.id === 0)!;
  expect(armyStatus(a)).toBe('Standing still');
  expect(armyStatus({ ...a, dugIn: true })).toBe('Dug in');
  expect(armyStatus({ ...a, path: [1] })).toBe('Marching');
  expect(armyStatus({ ...a, path: [1], inBattle: true })).toBe('In battle');
});

test('armyRows lists only own armies with place and status', () => {
  const g = tiny();
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 20, cavalry: 0, artillery: 0, armored: 0 }, at: 1, path: [], progressM: 0, inBattle: true });
  const rows = armyRows(viewFor(g, 0));
  expect(rows.map((r) => r.id)).toEqual([0, 2]);
  expect(rows[0]).toMatchObject({ id: 0, place: 'P0', status: 'Standing still' });
  expect(rows[0].units).toBeGreaterThan(0);
  expect(rows[1]).toMatchObject({ id: 2, place: 'P1', status: 'In battle' });
});

test('homeProvince is the capital while it is held', () => {
  expect(homeProvince(mine())).toBe(0);
});
test('homeProvince falls back to the first own province when the capital is lost', () => {
  const g = tiny();
  g.provinces[0].owner = 1;
  expect(homeProvince(viewFor(g, 0))).toBe(1);
});

test('mayChooseTarget needs an own free army and the right to give orders', () => {
  const v = mine();
  const own = v.armies.find((a) => a.id === 0)!;
  const theirs = { ...own, id: 1, owner: 1 };
  expect(mayChooseTarget(v, own, true)).toBe(true);
  expect(mayChooseTarget(v, own, false)).toBe(false);
  expect(mayChooseTarget(v, { ...own, inBattle: true }, true)).toBe(false);
  expect(mayChooseTarget(v, theirs, true)).toBe(false);
});

test('a province tap with target mode off selects the province and opens the card', () => {
  const r = routeTap(OFF, { kind: 'province', province: 2 }, mine());
  expect(r).toEqual({ mode: OFF, select: { army: null, province: 2 }, sheet: 'peek' });
});
test('with an own army chosen, a tap on a place it can go to sends it there at once', () => {
  const v = mine(), a = v.armies.find((x) => x.id === 0)!;
  const go = (to: number) => ({ mode: OFF, order: { type: 'move', nation: 0, army: 0, to }, sheet: 'closed' });
  expect(routeTap(OFF, { kind: 'province', province: 1 }, v, a)).toEqual(go(1));
  expect(routeTap(OFF, { kind: 'province', province: 1 }, v, a, true).order).toEqual({ type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  // an enemy army there means the same; its own province, and the sea, are as before
  expect(routeTap(OFF, { kind: 'army', army: 1 }, { ...v, armies: [a, { ...a, id: 1, owner: 1, at: 2 }] }, a).order ?? routeTap(OFF, { kind: 'army', army: 1 }, { ...v, armies: [a, { ...a, id: 1, owner: 1, at: 2 }] }, a).mode).toMatchObject({ army: 0, to: 2 });
  expect(routeTap(OFF, { kind: 'province', province: 0 }, v, a).select).toEqual({ army: null, province: 0 });
  expect(routeTap(OFF, { kind: 'sea' }, v, a).sheet).toBe('closed');
});
test('a march that is likely to end badly is asked about first', () => {
  const g = tiny();
  g.armies[0].at = 1;
  g.armies[1].at = 2;
  g.armies[1].hp.infantry = 2000;
  const v = viewFor(g, 0), a = v.armies.find((x) => x.id === 0)!;
  expect(marchOdds(v, a, 2, false)?.odds).toBe('poor');
  expect(routeTap(OFF, { kind: 'province', province: 2 }, v, a)).toEqual({ mode: { kind: 'confirm', army: 0, to: 2 }, sheet: 'peek' });
});
test('an army just sent can be called back, and the line about it goes when it is not on its way', () => {
  const g = tiny(), v = viewFor(g, 0), order = { type: 'move', nation: 0, army: 0, to: 1 } as const;
  const sent = sentBy(v, order)!;
  expect(sent).toEqual({ army: 0, to: 1, undo: { type: 'move', nation: 0, army: 0, to: 0 } });
  expect(sentLine(v, sent)).toBeNull();
  applyOrder(g, order);
  expect(sentLine(viewFor(g, 0), sent)).toMatch(/^To P1 · /);
  expect(applyOrder(g, sent.undo!).ok).toBe(true);
  expect(g.armies[0]).toMatchObject({ at: 0, path: [] });
  expect(sentLine(viewFor(g, 0), sent)).toBeNull();
});
test('several armies just sent are counted, and the line names where they go', () => {
  const g = tiny();
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 20 }, at: 0, path: [], progressM: 0, inBattle: false });
  const v = viewFor(g, 0), orders = [0, 2].map((army) => ({ type: 'move', nation: 0, army, to: 1 }) as const), sent = orders.map((o) => sentBy(v, o)!);
  expect(sentText(v, sent)).toBeNull();
  applyOrder(g, orders[0]);
  expect(sentText(viewFor(g, 0), sent)).toMatch(/^To P1 · /);
  applyOrder(g, orders[1]);
  expect(sentText(viewFor(g, 0), sent)).toBe('2 armies to P1');
});
test('an army tap with target mode off selects the army and opens the card', () => {
  const r = routeTap(OFF, { kind: 'army', army: 0 }, mine());
  expect(r).toEqual({ mode: OFF, select: { army: 0, province: null }, sheet: 'peek' });
});
test('a sea tap with target mode off lets go and closes the sheet', () => {
  const r = routeTap(OFF, { kind: 'sea' }, mine());
  expect(r).toEqual({ mode: OFF, select: { army: null, province: null }, sheet: 'closed' });
});
test('while choosing, a sea tap is refused through targetStep', () => {
  const choosing: TargetMode = { kind: 'choosing', army: 0, hint: 'Tap where the army should go' };
  const r = routeTap(choosing, { kind: 'sea' }, mine());
  expect(r.mode).toEqual({ kind: 'choosing', army: 0, hint: "The army can't go there" });
  expect(r.select).toBeUndefined();
  expect(r.sheet).toBeUndefined();
});
test('while choosing, a province tap sends the army', () => {
  const choosing: TargetMode = { kind: 'choosing', army: 0, hint: 'Tap where the army should go' };
  const r = routeTap(choosing, { kind: 'province', province: 1 }, mine());
  expect(r.mode).toEqual(OFF);
  expect(r.select).toBeUndefined();
  expect(r.order).toEqual({ type: 'move', nation: 0, army: 0, to: 1 });
});

test('the army list highlights a battle by the shared status constant and counts units', async () => {
  const { ARMY_STATUS } = await import('../../src/game/mobile/shell');
  const { unitsText } = await import('../../src/game/words');
  expect(ARMY_STATUS.battle).toBe('In battle');
  expect(unitsText(1)).toBe('1 unit');
  expect(unitsText(3)).toBe('3 units');
  const src = (await import('node:fs')).readFileSync('src/game/mobile/ArmyList.tsx', 'utf8');
  expect(src).toContain('ARMY_STATUS.battle');
  expect(src).toContain('unitsText(r.units)');
});

test('the army card peek grows with its rows of buttons, so no order hides behind a scroll', () => {
  const v = mine();
  const a = v.armies.find((x) => x.id === 0)!;
  expect(armyButtonCount(v, a, [])).toBe(1); // split
  expect(armyButtonCount(v, a, ['sail', 'dig', 'pave'])).toBe(4);
  expect(armyButtonCount(v, { ...a, owner: 1 }, ['sail'])).toBe(0);
  const one = armyPeekNeed(v, a, ['dig']);
  const two = armyPeekNeed(v, a, ['sail']);
  const three = armyPeekNeed(v, a, ['sail', 'dig', 'pave']);
  expect(two).toBe(one); // split, sail and the hero share a row of five
  expect(three).toBe(one);
  expect(armyPeekNeed(v, a, ['sail', 'dig', 'pave', 'force'])).toBe(one + 50);
  expect(one).toBeLessThanOrEqual(150); // the map keeps the rest
});

test('the small army card says who and where in its title row', () => {
  const v = mine(), a = v.armies.find((x) => x.id === 0)!, at = v.provinces[a.at].name;
  expect(armyTitle(v, a)).toBe(unitsText(a.units!));
  expect(armyTitle(v, { ...a, name: 'Iron Guard' })).toBe('Iron Guard');
  expect(armyTitle(v, { ...a, owner: 1 })).toBe(v.nations[1].name);
  expect(armyLine(v, a)).toBe(at);
  expect(armyLine(v, { ...a, dugIn: true })).toBe(at + ' · dug in');
  expect(armyLine(v, { ...a, inBattle: true })).toBe('In battle at ' + at);
  expect(armyLine(v, { ...a, path: [1], progressM: 1 })).toMatch(new RegExp('^To ' + v.provinces[1].name));
});
