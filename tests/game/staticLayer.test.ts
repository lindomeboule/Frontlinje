import { canvasBudget, canvasCovers, landColor, needsRepaint, opsForZoom, overscan, roadLayerSpec, RIVER_STYLE, ROAD_STYLE, SEA_COLOR, staticLayerSpec, type DrawOp } from '../../src/game/map/staticLayer';
import { WORLD } from '../../src/world/world';

const owners = WORLD.provinces.map((p) => p.nation);
const colors = WORLD.nations.map((_, i) => `#${((i * 2654435) % 0xffffff).toString(16).padStart(6, '0')}`);

test('the land carries no scenery: only land, rivers and lines', () => {
  expect(new Set(staticLayerSpec(WORLD, owners, colors).drawOps.map((o) => o.kind))).toEqual(new Set(['sea', 'land', 'fill', 'river', 'provinceLines', 'nationLines', 'coast']));
});

test('staticSpecDeterministic', () => {
  const a = staticLayerSpec(WORLD, owners, colors);
  const b = staticLayerSpec(WORLD, [...owners], [...colors]);
  expect(JSON.stringify(a)).toBe(JSON.stringify(b));
});

test('staticSpecChangesOnlyWithOwners', () => {
  const base = staticLayerSpec(WORLD, owners, colors);
  // the spec takes no view at all: pan and zoom cannot be inputs
  expect(staticLayerSpec.length).toBeLessThanOrEqual(4);
  // a conquest changes the fill of that province and the nation lines
  const moved = [...owners];
  const target = WORLD.provinces.find((p) => p.nation !== owners[0])!.id;
  moved[target] = owners[0];
  const after = staticLayerSpec(WORLD, moved, colors);
  expect(JSON.stringify(after)).not.toBe(JSON.stringify(base));
  const fill = (s: { drawOps: DrawOp[] }) => s.drawOps.find((o) => o.kind === 'fill' && o.province === target);
  expect(fill(after)).not.toEqual(fill(base));
});

test('flatLightLandAndSea', () => {
  const lum = (c: string) => 0.3 * parseInt(c.slice(1, 3), 16) + 0.59 * parseInt(c.slice(3, 5), 16) + 0.11 * parseInt(c.slice(5, 7), 16);
  const sat = (c: string) => {
    const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    return Math.max(...v) - Math.min(...v);
  };
  for (const c of ['#8b3a2a', '#3a5f8b', '#7a8b3a', '#5a2d6b']) {
    const l = landColor(c);
    expect(lum(l)).toBeGreaterThan(lum(c) + 40); // lighter
    expect(sat(l)).toBeLessThan(sat(c)); // and desaturated
  }
  expect(lum(SEA_COLOR)).toBeGreaterThan(150);
  const spec = staticLayerSpec(WORLD, owners, colors);
  expect(spec.drawOps[0]).toMatchObject({ kind: 'sea', color: SEA_COLOR });
  // thin white lines between provinces, a darker one between nations
  const lines = spec.drawOps.filter((o) => o.kind === 'provinceLines' || o.kind === 'nationLines');
  const province = lines.find((o) => o.kind === 'provinceLines') as Extract<DrawOp, { kind: 'provinceLines' }>;
  const nation = lines.find((o) => o.kind === 'nationLines') as Extract<DrawOp, { kind: 'nationLines' }>;
  expect(province.color.toLowerCase()).toMatch(/^#f[ef]f[ef]f[ef]|rgba\(255, ?255, ?255/);
  expect(lum(nation.color)).toBeLessThan(120);
  expect(nation.width).toBeGreaterThan(province.width);
});

describe('roads layer', () => {
  const lines = { roads: 'M0 0L10 10', tracks: 'M0 5L10 20', sea: 'M0 0L50 50' };

  test('greyRoadsWithCrossTiesThinGreyTracksBlueGreySea', () => {
    const spec = roadLayerSpec(lines);
    const near = opsForZoom(spec, 3);
    const kinds = near.map((o) => o.kind).sort();
    expect(kinds).toEqual(['road', 'sea', 'ties', 'track']);
    // the ties are a wide stroke cut into short stubs: a short dash on a width many times the road's
    expect(ROAD_STYLE.ties.width).toBeGreaterThan(ROAD_STYLE.road.width * 2.5);
    expect(ROAD_STYLE.ties.dash[0]).toBeLessThan(ROAD_STYLE.ties.dash[1]);
    // grey, not the old brown ink; tracks thin and dashed; sea links dashed and blue-grey
    const grey = (c: string) => Math.max(...[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))) - Math.min(...[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
    expect(grey(ROAD_STYLE.road.color)).toBeLessThan(12);
    expect(grey(ROAD_STYLE.track.color)).toBeLessThan(12);
    expect(ROAD_STYLE.track.width).toBeLessThanOrEqual(1);
    expect(ROAD_STYLE.track.dash.length).toBe(2);
    expect(parseInt(ROAD_STYLE.sea.color.slice(5, 7), 16)).toBeGreaterThan(parseInt(ROAD_STYLE.sea.color.slice(1, 3), 16) + 20);
    expect(ROAD_STYLE.sea.dash.length).toBe(2);
  });

  test('worldZoomKeepsOnlyTheRoadsAndTheSeaLinks', () => {
    const far = opsForZoom(roadLayerSpec(lines), 26).map((o) => o.kind).sort();
    expect(far).toEqual(['road', 'sea']);
  });

  test('aWorldWithoutLinesDrawsNothing', () => {
    expect(roadLayerSpec({ roads: '', tracks: '', sea: '' }).drawOps).toEqual([]);
  });
});

describe('canvas coverage', () => {
  // a 375 x 667 screen, a canvas painted with 50 % of the short side beyond each edge
  const W = 375, H = 667;
  const m = overscan(W, H);
  const drawn = { scale: 1, bx: 0, by: 0, margin: m };
  const now = (scale: number, bx: number, by: number) => ({ scale, bx, by });

  test('overscanIsHalfTheShortSideWithinAPixelCap', () => {
    expect(m).toBe(Math.round(W * 0.5));
    // a big hidpi screen: the canvas stays within the pixel cap, the margin never below a fifth
    const big = canvasBudget(2560, 1440, 2, 8e6);
    expect(Math.round((2560 + 2 * big.margin) * big.dpr) * Math.round((1440 + 2 * big.margin) * big.dpr)).toBeLessThanOrEqual(8.2e6);
    expect(big.margin).toBeGreaterThanOrEqual(Math.round(1440 * 0.2));
  });

  test('stillOrSmallPanIsCovered', () => {
    expect(canvasCovers(drawn, now(1, 0, 0), W, H)).toBe(true);
    expect(canvasCovers(drawn, now(1, 100, -100), W, H)).toBe(true);
    expect(needsRepaint(drawn, now(1, 100, -100), W, H)).toBe(false);
  });

  test('panBeyondTheMarginIsNotCovered', () => {
    expect(canvasCovers(drawn, now(1, m + 20, 0), W, H)).toBe(false);
    expect(canvasCovers(drawn, now(1, 0, -(m + 20)), W, H)).toBe(false);
    expect(needsRepaint(drawn, now(1, m + 20, 0), W, H)).toBe(true);
  });

  test('pinchOutLeavesBareSeaPinchInStaysCoveredUntilBlurry', () => {
    // zoomed out about the screen's middle by 0.5: the canvas shrinks to 0.5 x (375 + 375) = 375 wide, short of the screen in height
    const out = now(0.5, W / 2 - 0.5 * (W / 2), H / 2 - 0.5 * (H / 2));
    expect(canvasCovers(drawn, out, W, H)).toBe(false);
    expect(needsRepaint(drawn, out, W, H)).toBe(true);
    // zoomed in 1.5x about the middle: still covered, nothing to do
    const inn = now(1.5, W / 2 - 1.5 * (W / 2), H / 2 - 1.5 * (H / 2));
    expect(canvasCovers(drawn, inn, W, H)).toBe(true);
    expect(needsRepaint(drawn, inn, W, H)).toBe(false);
    // far in it is covered but blurry: repaint
    const far = now(3, W / 2 - 3 * (W / 2), H / 2 - 3 * (H / 2));
    expect(canvasCovers(drawn, far, W, H)).toBe(true);
    expect(needsRepaint(drawn, far, W, H)).toBe(true);
  });
});

test('rivers are drawn from world zoom', () => {
  const spec = staticLayerSpec(WORLD, owners, colors);
  const rivers = spec.drawOps.filter((o) => o.kind === 'river');
  expect(rivers).toHaveLength(1);
  expect((rivers[0] as { path: string }).path.length).toBeGreaterThan(100);
  const at = (k: string) => spec.drawOps.findIndex((o) => o.kind === k);
  const lastFill = spec.drawOps.map((o) => o.kind).lastIndexOf('fill');
  expect(at('river')).toBeGreaterThan(lastFill);
  expect(at('river')).toBeLessThan(at('provinceLines'));
  for (const z of [60, 26, 3]) expect(opsForZoom(spec, z).some((o) => o.kind === 'river')).toBe(true);
  expect(RIVER_STYLE).toEqual({ color: '#5b8fb0', width: 1.3, alpha: 0.9 });
  // a world without rivers draws none
  const none = staticLayerSpec({ ...WORLD, rivers: undefined }, owners, colors);
  expect(none.drawOps.some((o) => o.kind === 'river')).toBe(false);
});
