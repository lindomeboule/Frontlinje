import { nationLabels } from '../../src/game/map/nationLabels';
import { layoutOf, worldOf } from '../../src/world/scenarios';
import { clearColor, colorNations, NATION_PALETTE } from '../../src/sim/worldSetup';

const w = worldOf('world'), l = layoutOf('world'), capitals = l.capitals.map((c) => c ?? -1);
const named = (list: ReturnType<typeof nationLabels>, name: string) => list.find((x) => l.names[x.nation] === name)!;

test('close by a name lies beside its capital, or waits until there is room', () => {
  const labels = nationLabels(w, l.owners as number[], l.names as string[], capitals);
  for (const x of labels) {
    const at = x.near ?? x, [cx, cy] = w.provinces[capitals[x.nation]].center;
    if (x.clearFrom) continue;
    expect(Math.hypot(at.x - cx, at.y - cy), l.names[x.nation]).toBeGreaterThan(20 / 0.3);
  }
  expect(named(labels, 'Sweden').near).toBeDefined();
  expect(named(labels, 'Luxembourg').clearFrom).toBeGreaterThan(0.3);
});
test('without capitals the names stand where they always did', () => {
  for (const x of nationLabels(w, l.owners as number[], l.names as string[])) expect(x.near ?? x.clearFrom).toBeUndefined();
});
test('neighbours differ in colour, and so do nearly all that are two steps apart', () => {
  const colors = colorNations(w, l.owners as number[]), id = (n: string) => l.names.indexOf(n);
  for (const p of w.provinces) for (const e of p.links) if (!e.sea && l.owners[p.id] !== l.owners[e.to]) expect(colors[l.owners[p.id]]).not.toBe(colors[l.owners[e.to]]);
  expect(colors[id('Russia')]).not.toBe(colors[id('China')]);
});
test('a running game gets the clearer colours, a colour of one\'s own stays', () => {
  expect(clearColor('#6f7b45')).toBe(NATION_PALETTE[0]);
  expect(clearColor('#c0564b')).toBe('#c0564b');
});
