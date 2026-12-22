import { noUnits } from '../../src/sim';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { missingFor, missingText, unlockText } from '../../src/game/costText';
import { countryInfo } from '../../src/game/countryInfo';
import { CountryPanelBody } from '../../src/game/ui/CountryPanel';
import { ArmyCardBody } from '../../src/game/ui/ArmyCard';
import { ProvinceSection } from '../../src/game/ui/ProvinceSection';
import { tiny } from '../sim/helpers';
import { SCORE_RULES } from '../../src/sim/balance';
import { viewFor } from '../../src/sim/view';
import { createWorldGame } from '../../src/sim/worldSetup';
import { WORLD } from '../../src/world/world';
import type { Stock } from '../../src/sim/types';

const stock = (s: Partial<Stock>): Stock => ({ food: 0, wood: 0, iron: 0, coal: 0, oil: 0, money: 0, ...s });
const noop = () => undefined;

test('missingForListsShortfalls', () => {
  expect(missingFor({ iron: 30, money: 60 }, stock({ iron: 10, money: 100 }))).toEqual([{ good: 'iron', amount: 20 }]);
  expect(missingFor({ wood: 40, money: 60 }, stock({ wood: 0, money: 10 }))).toEqual([
    { good: 'wood', amount: 40 },
    { good: 'money', amount: 50 },
  ]);
  expect(missingFor({ wood: 40 }, stock({ wood: 40 }))).toEqual([]);
});

test('missingTextFormat', () => {
  expect(missingText([{ good: 'iron', amount: 20 }])).toBe('needs 20 more iron');
  expect(missingText([{ good: 'wood', amount: 5 }])).toBe('needs 5 more timber');
  expect(missingText([{ good: 'iron', amount: 20 }, { good: 'money', amount: 5 }])).toBe('needs 20 more iron and more');
  expect(missingText([])).toBe('');
});

test('unlockTextByUnit', () => {
  expect(unlockText('infantry')).toBe('Build barracks');
  expect(unlockText('cavalry')).toBe('Build barracks');
  expect(unlockText('artillery')).toBe('Build a factory');
  expect(unlockText('armored')).toBe('Needs a factory of level 2');
  expect(unlockText('engineer')).toBe('Build barracks');
  expect(unlockText('mountain')).toBe('Build barracks');
  expect(unlockText('ship')).toBe('Build a harbour');
});

function overview() {
  const g = createWorldGame(WORLD, { seed: 1, human: 0, rules: SCORE_RULES });
  const view = viewFor(g, 0);
  const p = view.provinces.find((q) => q.owner === 0 && !q.buildings.length)!;
  const info = countryInfo(view, p.id, true, noop)!;
  return renderToStaticMarkup(h(CountryPanelBody, { info, onPolicy: noop, onReform: noop, onDiplomacy: noop }));
}

const sprites = (markup: string) => [...markup.matchAll(/<img[^>]*src="([^"]*\/art\/[^"]*)"/g)].map((m) => m[1]);

test('overviewMarkupHasPictures', () => {
  const urls = sprites(overview());
  const has = (n: string) => urls.some((u) => u.endsWith(`/${n}.png`));
  expect(has('capital')).toBe(true);
  for (const b of ['barracks', 'factory', 'fortress', 'railway']) expect(has(b), b).toBe(true);
  for (const u of ['soldier', 'cavalry', 'cannon', 'armored']) expect(has(u), u).toBe(true);
  expect(overview()).not.toContain('<svg viewBox'); // no code-drawn kit
});

test('armyCardShowsFiguresWithCounts, far armies only the unknown figure', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: 0, rules: SCORE_RULES });
  const view = viewFor(g, 0);
  const mine = view.armies.find((a) => a.owner === 0)!;
  const body = (army: typeof mine) => renderToStaticMarkup(h(ArmyCardBody, { view, army, onHalt: noop, onSplit: noop, onMerge: noop }));
  const own = sprites(body({ ...mine, composition: { ...noUnits(), infantry: 3, cavalry: 2, artillery: 0, armored: 0 } }));
  expect(own.some((u) => u.endsWith('/soldier.png'))).toBe(true);
  expect(own.some((u) => u.endsWith('/cavalry.png'))).toBe(true);
  expect(own.some((u) => u.endsWith('/cannon.png'))).toBe(false);
  const far = body({ ...mine, owner: 1, units: undefined, composition: undefined, size: 'medium' });
  const farUrls = sprites(far);
  expect(farUrls.length).toBe(1);
  expect(farUrls[0].endsWith('/unknown.png')).toBe(true);
  expect(far).toContain('A medium army');
});

test('while a building is under way nothing else can be built, and the province says so once', () => {
  const g = tiny();
  const rich = { food: 1000, wood: 1000, iron: 1000, coal: 1000, oil: 1000, money: 1000 };
  g.provinces[0].construction = { building: 'barracks', done: 50 };
  const p = viewFor(g, 0).provinces[0];
  const html = renderToStaticMarkup(h(ProvinceSection, { province: p, ownerName: 'Noll', isCapital: true, stock: rich, tick: 0, onBuild: noop, onRecruit: noop }));
  expect(html.match(/already building/g)?.length).toBe(1);
  expect(html).not.toContain('Build: ');
  expect(html).toContain('done in 9 h');
  const idle = renderToStaticMarkup(h(ProvinceSection, { province: viewFor(tiny(), 0).provinces[0], ownerName: 'Noll', isCapital: true, stock: rich, tick: 0, onBuild: noop, onRecruit: noop }));
  expect(idle).not.toContain('already building');
  expect(idle).toContain('Build: Barracks');
});

function section(edit: (p: ReturnType<typeof tiny>['provinces'][number]) => void) {
  const g = tiny();
  edit(g.provinces[0]);
  const rich = { food: 1000, wood: 1000, iron: 1000, coal: 1000, oil: 1000, money: 1000 };
  return renderToStaticMarkup(h(ProvinceSection, { province: viewFor(g, 0).provinces[0], ownerName: 'Noll', isCapital: true, stock: rich, tick: 0, onBuild: noop, onRecruit: noop }));
}

test('the harbour and ship tiles are for coasts a fleet can sail from', () => {
  const inland = section(() => undefined);
  expect(inland).not.toContain('Harbour');
  expect(inland).not.toContain('Transport ship');
  expect(inland).toContain('Engineer');
  expect(inland).toContain('Mountain trooper');
  const coast = section((p) => { p.terrain = 'coast'; p.sails = [1]; });
  expect(coast).toContain('Harbour');
  expect(coast).toContain('Transport ship');
  // a coast with no sailing reach (the Arctic ones): no harbour, no ship
  for (const sails of [[], undefined]) {
    const closed = section((p) => { p.terrain = 'coast'; if (sails) p.sails = sails; });
    expect(closed).not.toContain('Harbour');
    expect(closed).not.toContain('Transport ship');
  }
});

test('what cannot be afforded is folded away with what it lacks', () => {
  const g = tiny();
  const html = renderToStaticMarkup(h(ProvinceSection, { province: viewFor(g, 0).provinces[0], ownerName: 'Noll', isCapital: true, stock: stock({ wood: 40, money: 60 }), tick: 0, onBuild: noop, onRecruit: noop }));
  expect(html).toContain('Build: Barracks');
  expect(html).not.toContain('Build: Factory');
  expect(html).toContain('Needs 50 more iron and more');
});

test('locked tiles say what to build first', () => {
  const coast = section((p) => { p.terrain = 'coast'; p.sails = [1]; });
  expect(coast).toContain('Build a harbour'); // the ship tile
  expect(coast).toContain('Build barracks'); // engineers and mountain troops
  const built = section((p) => { p.terrain = 'coast'; p.sails = [1]; p.buildings = ['harbour']; });
  expect(built).not.toContain('Build a harbour');
});
