import { noUnits } from '../../src/sim';
import { viewFor } from '../../src/sim';
import { canEnter, isPhoneLayout, PHONE_QUERY, TapTracker, targetStep, type TargetMode } from '../../src/game/mobile/rules';
import { place, tiny } from '../sim/helpers';

const HINT = 'Tap where the army should go';
const REFUSE = "The army can't go there";

test('phone when narrow', () => expect(isPhoneLayout({ width: 375, height: 667, coarse: true })).toBe(true));
test('phone when landscape touch', () => expect(isPhoneLayout({ width: 740, height: 360, coarse: true })).toBe(true));
test('desktop when wide landscape touch tablet', () => expect(isPhoneLayout({ width: 1024, height: 768, coarse: true })).toBe(false));
test('desktop when fine pointer and short', () => expect(isPhoneLayout({ width: 1280, height: 480, coarse: false })).toBe(false));
test('narrow desktop window is phone', () => expect(isPhoneLayout({ width: 700, height: 900, coarse: false })).toBe(true));
test('phone query text', () => expect(PHONE_QUERY).toBe('(max-width: 767.98px), (pointer: coarse) and (max-height: 499.98px)'));
test('fractional boundaries', () => {
  expect(isPhoneLayout({ width: 767.5, height: 900, coarse: false })).toBe(true);
  expect(isPhoneLayout({ width: 768, height: 900, coarse: false })).toBe(false);
  expect(isPhoneLayout({ width: 1024, height: 499.5, coarse: true })).toBe(true);
  expect(isPhoneLayout({ width: 1024, height: 500, coarse: true })).toBe(false);
});

test('tapUnderEightPx', () => { const t = new TapTracker(); t.down(1, 10, 10); expect(t.up(1, 17, 10)).toBe(true); });
test('panIsNotATap', () => { const t = new TapTracker(); t.down(1, 10, 10); t.move(1, 30, 10); expect(t.up(1, 11, 10)).toBe(false); });
test('twoFingerGestureIsNeverATap', () => {
  const t = new TapTracker();
  t.down(1, 10, 10); t.down(2, 50, 50);
  expect(t.up(2, 50, 50)).toBe(false);
  expect(t.up(1, 10, 10)).toBe(false);
});
test('a new gesture after a two finger one can be a tap', () => {
  const t = new TapTracker();
  t.down(1, 10, 10); t.down(2, 50, 50); t.up(2, 50, 50); t.up(1, 10, 10);
  t.down(3, 5, 5);
  expect(t.up(3, 5, 5)).toBe(true);
});
test('cancel makes the gesture not a tap', () => { const t = new TapTracker(); t.down(1, 10, 10); t.cancel(); expect(t.up(1, 10, 10)).toBe(false); });
test('after cancel the next gesture is a tap again', () => {
  const t = new TapTracker();
  t.down(1, 10, 10); t.cancel();
  t.down(2, 40, 40);
  expect(t.up(2, 40, 40)).toBe(true);
});
test('cancel with two pointers down also resets', () => {
  const t = new TapTracker();
  t.down(1, 10, 10); t.down(2, 50, 50); t.cancel();
  t.down(3, 5, 5);
  expect(t.up(3, 5, 5)).toBe(true);
});
test('up without down is not a tap', () => expect(new TapTracker().up(9, 0, 0)).toBe(false));

// tiny(): provinces 0-1 are mine (nation 0), 2-3 are nation 1's, at war. Army 0 is mine at 0, army 1 is theirs at 3.
const mine = () => viewFor(tiny(), 0);
const choosing = (army = 0): TargetMode => ({ kind: 'choosing', army, hint: HINT });

test('startChoosing', () => {
  expect(targetStep({ kind: 'off' }, { kind: 'start', army: 0 }, mine()).mode).toEqual(choosing());
});
test('start with an army that is not mine stays off', () => {
  expect(targetStep({ kind: 'off' }, { kind: 'start', army: 1 }, mine()).mode).toEqual({ kind: 'off' });
});
test('tapReachableProvinceAsksToConfirm', () => {
  const r = targetStep(choosing(), { kind: 'tapProvince', province: 2 }, mine());
  expect(r.mode).toEqual({ kind: 'confirm', army: 0, to: 2 });
  expect(r.order).toBeUndefined();
});
/** the neighbour is a player's country in the peace at the start: nobody may go in */
const shut = (g: ReturnType<typeof tiny>) => { g.relations = ['peace']; g.rules = { ...g.rules, peaceDays: 5 }; g.nations[1].isHuman = true; };

test('tapUnreachableKeepsChoosing', () => {
  const g = tiny();
  shut(g);
  const r = targetStep(choosing(), { kind: 'tapProvince', province: 2 }, viewFor(g, 0));
  expect(r.mode).toEqual({ kind: 'choosing', army: 0, hint: REFUSE });
  expect(r.order).toBeUndefined();
});
test('tapping the province the army stands in is refused', () => {
  expect(targetStep(choosing(), { kind: 'tapProvince', province: 0 }, mine()).mode).toEqual({ kind: 'choosing', army: 0, hint: REFUSE });
});
test('tapSea behaves like an unreachable province', () => {
  expect(targetStep(choosing(), { kind: 'tapSea' }, mine()).mode).toEqual({ kind: 'choosing', army: 0, hint: REFUSE });
});
test('a good tap after a refusal confirms', () => {
  const refused = targetStep(choosing(), { kind: 'tapSea' }, mine()).mode;
  expect(targetStep(refused, { kind: 'tapProvince', province: 1 }, mine()).mode).toEqual({ kind: 'confirm', army: 0, to: 1 });
});
test('another own army is a place to go, its own figure ends the mode', () => {
  const g = tiny();
  g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 20, cavalry: 0, artillery: 0, armored: 0 }, at: 1, path: [], progressM: 0, inBattle: false });
  const r = targetStep(choosing(), { kind: 'tapArmy', army: 2 }, viewFor(g, 0));
  expect(r.mode).toEqual({ kind: 'confirm', army: 0, to: 1 });
  expect(targetStep(choosing(), { kind: 'tapArmy', army: 0 }, viewFor(g, 0)).mode).toEqual({ kind: 'off' });
  expect(r.select).toBeUndefined();
});
test('tapping an enemy army aims at where it stands', () => {
  const g = tiny();
  place(g, 1, 2);
  expect(targetStep(choosing(), { kind: 'tapArmy', army: 1 }, viewFor(g, 0)).mode).toEqual({ kind: 'confirm', army: 0, to: 2 });
});
test('marchSendsMoveOnce', () => {
  const r = targetStep({ kind: 'confirm', army: 0, to: 2 }, { kind: 'march' }, mine());
  expect(r.mode).toEqual({ kind: 'off' });
  expect(r.order).toEqual({ type: 'move', nation: 0, army: 0, to: 2 });
  expect(targetStep(r.mode, { kind: 'march' }, mine()).order).toBeUndefined();
});
test('march while choosing sends nothing', () => {
  const r = targetStep(choosing(), { kind: 'march' }, mine());
  expect(r.mode).toEqual(choosing());
  expect(r.order).toBeUndefined();
});
test('cancelEnds', () => {
  for (const m of [choosing(), { kind: 'confirm', army: 0, to: 2 } as TargetMode]) {
    const r = targetStep(m, { kind: 'cancel' }, mine());
    expect(r.mode).toEqual({ kind: 'off' });
    expect(r.order).toBeUndefined();
  }
});
test('targetModeEndsWhenArmyGone', () => {
  const confirm: TargetMode = { kind: 'confirm', army: 0, to: 2 };
  const gone = tiny(); gone.armies = gone.armies.filter((a) => a.id !== 0);
  const battle = tiny(); battle.armies[0].inBattle = true;
  const taken = tiny(); taken.armies[0].owner = 1;
  for (const g of [gone, battle, taken])
    for (const m of [choosing(), confirm]) {
      const r = targetStep(m, { kind: 'view' }, viewFor(g, 0));
      expect(r.mode).toEqual({ kind: 'off' });
      expect(r.order).toBeUndefined();
    }
});
test('a view with the army still free keeps the mode', () => {
  expect(targetStep(choosing(), { kind: 'view' }, mine()).mode).toEqual(choosing());
});

test('canEnter follows the move order rule', () => {
  const g = tiny();
  expect(canEnter(viewFor(g, 0), 0, 3)).toBe(true);
  g.relations = ['peace'];
  expect(canEnter(viewFor(g, 0), 0, 2)).toBe(true); // an attack without warning
  shut(g);
  expect(canEnter(viewFor(g, 0), 0, 1)).toBe(true);
  expect(canEnter(viewFor(g, 0), 0, 2)).toBe(false);
  g.relations = ['passage'];
  expect(canEnter(viewFor(g, 0), 0, 3)).toBe(true);
});
test('canEnter goes round closed land only through open provinces', () => {
  const g = tiny();
  place(g, 0, 1);
  shut(g);
  expect(canEnter(viewFor(g, 0), 0, 3)).toBe(false);
});

// a fleet in port: army 0 of nation 0 has ships and the port sails to province 2 (an enemy coast) and 3 (inland, not a target)
function fleetView() {
  const g = tiny();
  g.provinces[0].terrain = 'coast';
  g.provinces[0].sails = [2];
  g.provinces[2].terrain = 'coast';
  g.armies[0].hp = { ...noUnits(), infantry: 50, ship: 10 };
  return viewFor(g, 0);
}
const sailing = (): TargetMode => ({ kind: 'choosing', army: 0, hint: 'Tap the coast to sail to', action: 'sail' });

test('starting a sail pick shows its hint', () => {
  expect(targetStep({ kind: 'off' }, { kind: 'start', army: 0, action: 'sail' }, fleetView()).mode).toEqual(sailing());
});
test('a pick with no target does not start', () => {
  expect(targetStep({ kind: 'off' }, { kind: 'start', army: 0, action: 'pave' }, fleetView()).mode).toEqual({ kind: 'off' });
});
test('with an action, tapping a non-target gives the refused hint and keeps the action', () => {
  // province 1 can be marched to, but is not on the port's sailing list
  const r = targetStep(sailing(), { kind: 'tapProvince', province: 1 }, fleetView());
  expect(r.mode).toEqual({ kind: 'choosing', army: 0, hint: "The ships can't sail there.", action: 'sail' });
  expect(targetStep(sailing(), { kind: 'tapSea' }, fleetView()).mode).toEqual({ kind: 'choosing', army: 0, hint: "The ships can't sail there.", action: 'sail' });
});
test('tapping a sail target then march returns the sail order', () => {
  const v = fleetView();
  const r = targetStep(sailing(), { kind: 'tapProvince', province: 2 }, v);
  expect(r.mode).toEqual({ kind: 'confirm', army: 0, to: 2, action: 'sail' });
  expect(r.order).toBeUndefined();
  const done = targetStep(r.mode, { kind: 'march' }, v);
  expect(done.mode).toEqual({ kind: 'off' });
  expect(done.order).toEqual({ type: 'sail', nation: 0, army: 0, to: 2 });
});
test('one track to pave is paved at once', () => {
  const g = tiny();
  g.armies[0].hp = { ...noUnits(), infantry: 50, engineer: 10 };
  for (const [x, y] of [[0, 1], [1, 0]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
  const r = targetStep({ kind: 'off' }, { kind: 'start', army: 0, action: 'pave' }, viewFor(g, 0));
  expect(r.mode).toEqual({ kind: 'off' });
  expect(r.order).toEqual({ type: 'pave', nation: 0, army: 0, to: 1 });
});
