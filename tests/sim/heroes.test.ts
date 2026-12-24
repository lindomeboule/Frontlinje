import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { decideOrders } from '../../src/ai/simpleAi';
import { deserialize, serialize } from '../../src/app/save';
import { describeEvent } from '../../src/game/text';
import { HeroesBody, HeroSpot } from '../../src/game/ui/Heroes';
import { HERO_BONUS } from '../../src/game/words';
import {
  applyOrder, dailyUpdate, dailyYield, HERO_IDS, heroSlots, noUnits, PLANES, recruitSteps, step, STEPS_PER_DAY, UNIT_HP, viewFor, workSteps, type Army, type GameState, type HeroId, type Order, type UnitType,
} from '../../src/sim';
import { DAYS_HERO_AWAY, PAVE_STEPS } from '../../src/sim/balance';
import { armyStrength, resolveCombat, type Battle } from '../../src/sim/combat';
import { MSG } from '../../src/sim/messages';
import { armySpeed, stepM } from '../../src/sim/movement';
import { fleetSpeed } from '../../src/sim/sea';
import { tiny } from './helpers';

const army = (id: number, owner: number, at: number, n: Partial<Record<UnitType, number>>, hero?: HeroId): Army => ({
  id, owner, hp: Object.fromEntries(Object.entries(noUnits()).map(([t]) => [t, (n[t as UnitType] ?? 0) * UNIT_HP[t as UnitType]])) as Army['hp'], at, path: [], progressM: 0, inBattle: false, ...(hero ? { hero } : {}),
});
function game(): GameState {
  const g = tiny();
  return g;
}
const send = (hero: HeroId, to: { army?: number; province?: number } = {}): Order => ({ type: 'hero', nation: 0, hero, ...to });
const reason = (g: GameState, o: Order) => { const r = applyOrder(g, o); return r.ok ? '' : r.reason; };
const wait = (g: GameState, steps = STEPS_PER_DAY) => { for (let i = 0; i < steps; i++) step(g); };
const heroEvents = (g: GameState) => g.events.filter((e) => e.type === 'hero').map((e) => (e.type === 'hero' ? `${e.hero ?? ''} ${e.what}` : ''));

describe('sending heroes', () => {
  test('one goes out, takes a day, and is there', () => {
    const g = game();
    expect(reason(g, send('falk', { army: 0 }))).toBe('');
    expect(g.armies[0].hero).toBeUndefined();
    wait(g, STEPS_PER_DAY - 1);
    expect(g.armies[0].hero).toBeUndefined();
    wait(g, 1);
    expect(g.armies[0].hero).toBe('falk');
    expect(heroEvents(g)).toEqual(['falk arrived']);
    wait(g, 5);
    expect(heroEvents(g)).toHaveLength(1);
    expect(deserialize(serialize(g))).toEqual(g);
  });

  test('refusals', () => {
    const g = game();
    expect(reason(g, send('nobody' as HeroId, { army: 0 }))).toBe(MSG.unknownHero);
    expect(reason(g, send('falk', { province: 0 }))).toBe(MSG.heroPlace);
    expect(reason(g, send('finch', { army: 0 }))).toBe(MSG.heroPlace);
    expect(reason(g, send('falk', { army: 1 }))).toBe(MSG.armyNotYours);
    expect(reason(g, send('finch', { province: 3 }))).toBe(MSG.notYourProvince);
    expect(reason(g, send('falk', { army: 0, province: 0 }))).toBe(MSG.invalidOrder);
    expect(g.nations[0].heroes).toBeUndefined();
    expect(reason(g, send('finch', { province: 0 }))).toBe('');
    expect(reason(g, send('finch', { province: 0 }))).toBe(MSG.heroThere);
    expect(reason(g, send('okoye', { province: 0 }))).toBe(MSG.heroTaken);
    expect(reason(g, send('okoye', { province: 1 }))).toBe(MSG.heroesFull(1));
  });

  test('moving takes a day again, coming home none', () => {
    const g = game();
    applyOrder(g, send('finch', { province: 0 }));
    wait(g);
    expect(reason(g, send('finch', { province: 1 }))).toBe('');
    expect(g.provinces[0].hero).toBeUndefined();
    wait(g);
    expect(g.provinces[1].hero).toBe('finch');
    expect(reason(g, send('finch'))).toBe('');
    expect(g.provinces[1].hero).toBeUndefined();
    expect(g.nations[0].heroes).toBeUndefined();
    expect(reason(g, send('falk', { army: 0 }))).toBe('');
  });

  test('a hero lost with the army is away for five days, and leaves room for another', () => {
    const g = game();
    applyOrder(g, send('falk', { army: 0 }));
    wait(g);
    g.armies = g.armies.filter((a) => a.id !== 0);
    g.armies.push(army(7, 0, 0, { infantry: 5 }));
    wait(g, 1);
    expect(heroEvents(g).at(-1)).toBe('falk lost');
    expect(reason(g, send('falk', { army: 7 }))).toBe(MSG.heroAway);
    expect(reason(g, send('falk'))).toBe(MSG.heroAway);
    expect(reason(g, send('orlov', { army: 7 }))).toBe('');
    applyOrder(g, send('orlov'));
    wait(g, DAYS_HERO_AWAY * STEPS_PER_DAY);
    expect(reason(g, send('falk', { army: 7 }))).toBe('');
  });

  test('a province taken by the enemy loses its hero', () => {
    const g = game();
    applyOrder(g, send('finch', { province: 1 }));
    wait(g);
    g.armies = [army(5, 1, 1, { infantry: 5 }), army(0, 0, 0, { infantry: 5 })];
    wait(g, 1);
    expect(g.provinces[1]).toMatchObject({ owner: 1 });
    expect(g.provinces[1].hero).toBeUndefined();
    expect(heroEvents(g).at(-1)).toBe('finch lost');
  });

  test('goes along when armies join; the second hero goes home', () => {
    const g = game();
    g.nations[0].heroSlots = 2;
    g.armies.push({ ...army(7, 0, 0, { infantry: 2 }), apart: true }, { ...army(8, 0, 0, { infantry: 2 }), apart: true });
    applyOrder(g, send('falk', { army: 7 }));
    wait(g);
    applyOrder(g, { type: 'merge', nation: 0, army: 7, into: 8 });
    expect(g.armies.find((a) => a.id === 8)!.hero).toBe('falk');
    applyOrder(g, send('orlov', { army: 0 }));
    wait(g);
    applyOrder(g, { type: 'merge', nation: 0, army: 8, into: 0 });
    expect(g.armies.find((a) => a.id === 0)!.hero).toBe('orlov');
    expect(g.nations[0].heroes!.map((p) => p.hero)).toEqual(['orlov']);
    wait(g, 1);
    expect(heroEvents(g)).not.toContain('falk lost');
  });

  test('whole regions give a second and a third place, and they are kept', () => {
    const g = game();
    g.provinces.forEach((p, i) => (p.region = i));
    g.tick = STEPS_PER_DAY - 1;
    wait(g, 1);
    expect(heroSlots(g.nations[0])).toBe(3);
    g.provinces[0].owner = 1;
    g.provinces[1].region = 3;
    wait(g);
    expect(heroSlots(g.nations[0])).toBe(3);
    expect(deserialize(serialize(g))).toEqual(g);
  });

  test('only its own country knows', () => {
    const g = game();
    applyOrder(g, send('falk', { army: 0 }));
    wait(g);
    expect(viewFor(g, 0).heroes).toEqual({ posts: g.nations[0].heroes, slots: 1 });
    expect(viewFor(g, 1).heroes).toEqual({ posts: [], slots: 1 });
    expect(viewFor(g, 1).events.some((e) => e.type === 'hero')).toBe(false);
    expect(describeEvent(viewFor(g, 0), g.events.find((e) => e.type === 'hero')!)).toBe('Marshal Falk has arrived.');
  });
});

describe('what each is good at', () => {
  const strength = (n: Partial<Record<UnitType, number>>, hero?: HeroId) => {
    const g = game();
    const a = army(0, 0, 0, n, hero), b = army(1, 1, 0, { engineer: 10 });
    const battle: Battle = { province: 0, inProvince: true, armies: [a, b] };
    return armyStrength(g, battle, a, false);
  };
  test('Falk, Orlov, Brandt and Moreau', () => {
    expect(armySpeed(army(0, 0, 0, { infantry: 1 }, 'falk'))).toBe(Math.floor(10500 * 1.3));
    expect(strength({ cavalry: 10 }, 'orlov')).toBe(42);
    expect(strength({ infantry: 10 }, 'orlov')).toBe(20);
    expect(strength({ artillery: 10 }, 'brandt')).toBe(70);
    expect(strength({ infantry: 10 }, 'moreau')).toBe(25);
  });
  test('Lindqvist: rivers and roads', () => {
    const g = game();
    for (const [x, y] of [[0, 1], [1, 0]]) Object.assign(g.provinces[x].neighbors.find((e) => e.to === y)!, { river: true, track: true });
    const a = g.armies[0];
    expect(stepM(g, a, 0, 1, 'road')).toBe(45000);
    a.hero = 'lindqvist';
    expect(stepM(g, a, 0, 1, 'road')).toBe(30000);
    a.hp.engineer = 8;
    applyOrder(g, { type: 'pave', nation: 0, army: 0, to: 1 });
    expect(a.work!.done - g.tick).toBe(PAVE_STEPS / 2);
  });
  test('Hale at sea', () => {
    const units = { ...noUnits(), battleship: 40 };
    expect(fleetSpeed(units, 'hale')).toBe(Math.floor(fleetSpeed(units) * 1.5));
    const g = game();
    const battle = (hero?: HeroId) => { const a = army(0, 0, 0, { battleship: 4 }, hero); return armyStrength(g, { province: 0, inProvince: false, atSea: true, armies: [a, army(1, 1, 0, { ship: 1 })] }, a, false); };
    expect([battle(), battle('hale')]).toEqual([36, 45]);
  });
  test('Stahl: armour lasts longer', () => {
    const left = (hero?: HeroId) => {
      const g = game();
      g.armies = [army(0, 0, 2, { tank: 10 }, hero), army(1, 1, 2, { artillery: 10 })];
      g.tick = 0;
      resolveCombat(g);
      return 250 - g.armies.find((a) => a.id === 0)!.hp.tank;
    };
    expect(left('stahl')).toBeLessThan(left());
    expect(left('stahl')).toBe(Math.ceil((left() * 100) / 140));
  });
  test('Clara heals in the field, but not in battle', () => {
    const g = game();
    g.armies[0].hp.infantry = 41;
    g.armies[0].at = 2;
    g.armies[0].hero = 'clara';
    dailyUpdate(g);
    expect(g.armies[0].hp.infantry).toBe(50);
    g.armies[0].hp.infantry = 41;
    g.armies[0].inBattle = true;
    dailyUpdate(g);
    expect(g.armies[0].hp.infantry).toBe(41);
  });
  test('the Shadow is not seen on its way', () => {
    const g = game();
    const seen = () => viewFor(g, 1).armies.some((a) => a.id === 0);
    g.armies[0].at = 1;
    g.armies[1].at = 2;
    expect(seen()).toBe(true);
    Object.assign(g.armies[0], { hero: 'shadow', path: [2], routes: ['road'], progressM: 5000 });
    expect(seen()).toBe(false);
    g.armies[0].inBattle = true;
    expect(seen()).toBe(true);
    Object.assign(g.armies[0], { inBattle: false, path: [], routes: [], progressM: 0 });
    expect(seen()).toBe(true);
    expect(viewFor(g, 1).armies.find((a) => a.id === 0)!.hero).toBe('shadow');
  });
  test('Varga holds a province better', () => {
    const lost = (hero?: HeroId) => {
      const g = game();
      g.armies = [army(0, 0, 0, { infantry: 20 }), army(1, 1, 0, { infantry: 60 })];
      if (hero) g.provinces[0].hero = hero;
      g.tick = 0;
      resolveCombat(g);
      return 600 - g.armies.find((a) => a.id === 1)!.hp.infantry;
    };
    expect(lost('varga') / lost()).toBeCloseTo(1.6, 1);
  });
  test('Finch, Okoye and Ruiz', () => {
    const p = { morale: 100, buildings: ['barracks' as const] };
    expect(dailyYield({ ...p, hero: 'finch' })).toEqual(dailyYield(p).map((x) => 2 * x));
    expect(workSteps({ ...p, hero: 'okoye' }, 'factory')).toBe(workSteps(p, 'factory') / 2);
    expect(recruitSteps({ ...p, hero: 'ruiz' }, 'infantry')).toBe(recruitSteps(p, 'infantry') / 2);
    const g = game();
    g.provinces[0].hero = 'okoye';
    applyOrder(g, { type: 'build', nation: 0, province: 0, building: 'factory' });
    expect(g.provinces[0].construction!.done).toBe(workSteps(p, 'factory') / 2);
  });
  test('Vega: her bombers hit harder', () => {
    const lost = (hero?: HeroId) => {
      const g = game();
      g.armies = [army(1, 1, 2, { infantry: 60 })];
      Object.assign(g.provinces[0], { buildings: ['airfield'], levels: { airfield: 4 }, planes: { bomber: 10 * PLANES.bomber.hp }, hero });
      applyOrder(g, { type: 'fly', nation: 0, province: 0, target: 2, planes: { bomber: 10 } });
      g.nations[0].alive = true;
      wait(g, 3);
      return 600 - g.armies[0].hp.infantry;
    };
    expect(lost('vega') / lost()).toBeCloseTo(1.4, 1);
  });
});

test('the computer sends one hero and no more', () => {
  const g = game();
  for (let i = 0; i < 3; i++) {
    for (const o of decideOrders(viewFor(g, 1))) if (o.type === 'hero') expect(applyOrder(g, o)).toEqual({ ok: true });
    wait(g, 40);
  }
  expect(g.nations[1].heroes).toHaveLength(1);
});

test('on the screen: the choice for an army, the hero who is there, and the list of all', () => {
  const g = game();
  const spot = () => renderToStaticMarkup(h(HeroSpot, { view: viewFor(g, 0), target: { army: 0 }, order: () => undefined }));
  expect(spot()).toContain('Send a hero');
  applyOrder(g, send('moreau', { army: 0 }));
  expect(spot()).toContain('There in 4 h');
  wait(g);
  expect(spot()).toContain(HERO_BONUS.moreau);
  const all = renderToStaticMarkup(h(HeroesBody, { view: viewFor(g, 0) }));
  expect(all).toContain('1 of 1 out.');
  expect(all.match(/hero_/g)).toHaveLength(HERO_IDS.length);
  expect(all).toContain('With your army at P0');
});

test('the quick view the computers get says the same as the one the player gets', () => {
  const g = game();
  Object.assign(g.provinces[1], { hero: 'finch', levels: { barracks: 2 }, buildings: ['barracks'], drones: 1, planes: { scout: 6 }, fieldworks: true });
  Object.assign(g.provinces[2], { hero: 'varga', buildings: ['airfield'], drones: 2, planes: { fighter: 10 }, airPatrol: true });
  Object.assign(g.provinces[3], { hero: 'okoye', levels: { factory: 3 }, buildings: ['factory'] });
  for (const n of [0, 1]) expect(viewFor(g, n, true)).toEqual(viewFor(g, n));
  g.sighted = [{ nation: 0, province: 3, until: 99 }];
  expect(viewFor(g, 0, true)).toEqual(viewFor(g, 0));
});
