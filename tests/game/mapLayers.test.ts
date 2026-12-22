import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ArmyPieces } from '../../src/game/map/ArmyPieces';
import { capitalsAsDots } from '../../src/game/map/lod';
import { RelationLayer } from '../../src/game/map/RelationLayer';
import { SIDE_COLOR, type Side } from '../../src/game/map/relations';
import type { ArmyMarker } from '../../src/game/mapModel';

const SHAPES = ['M0 0L10 0L10 10Z', 'M20 0L30 0L30 10Z', 'M40 0L50 0L50 10Z', 'M60 0L70 0L70 10Z'];
const SIDES: Side[] = ['self', 'enemy', 'ally', 'neutral'];

describe('relation layer', () => {
  const render = (mode: 'nations' | 'relations' | 'goods' = 'nations', extra: object = {}) =>
    renderToStaticMarkup(h(RelationLayer as never, { shapes: SHAPES, sides: SIDES, mode, ...extra }));

  test('enemyIsAFlatRedTintAndBorderNotAHatch', () => {
    const m = render();
    expect(m).not.toContain('<pattern');
    expect(m).not.toContain('url(#');
    // the enemy nation (path 2): a translucent red fill, then a red border
    expect(m).toMatch(new RegExp(`<path d="${SHAPES[1]}" fill="${SIDE_COLOR.enemy}" fill-opacity="0\\.\\d+"`));
    expect(m).toMatch(new RegExp(`<path d="${SHAPES[1]}" fill="none" stroke="${SIDE_COLOR.enemy}"`));
    // the ally: a blue tint and border; own land: a gold edge and no tint; neutral: nothing
    expect(m).toMatch(new RegExp(`<path d="${SHAPES[2]}" fill="${SIDE_COLOR.ally}" fill-opacity="0\\.\\d+"`));
    expect(m).toMatch(new RegExp(`<path d="${SHAPES[2]}" fill="none" stroke="${SIDE_COLOR.ally}"`));
    expect(m).toMatch(new RegExp(`<path d="${SHAPES[0]}" fill="none" stroke="${SIDE_COLOR.self}"`));
    expect(m).not.toContain(`d="${SHAPES[0]}" fill="${SIDE_COLOR.self}"`);
    expect(m).not.toContain(SHAPES[3]);
  });

  test('friendsAndFoesModeDrawsOnlyBorders', () => {
    const m = render('relations');
    expect(m).not.toMatch(/fill="#[0-9a-f]{6}" fill-opacity/);
    expect(m).toContain(`stroke="${SIDE_COLOR.enemy}"`);
  });

  test('doesNotDependOnTheZoomAndIsMemoised', () => {
    // no zoom input: the markup is the same whatever the caller knows about the zoom
    expect(render('nations', { kmPerPx: 1 })).toBe(render('nations', { kmPerPx: 90 }));
    expect((RelationLayer as unknown as { $$typeof: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
  });
});

describe('capitals on touch', () => {
  test('dotsNotSpritesFarOutOnTouch', () => {
    expect(capitalsAsDots(90, true)).toBe(true);
    expect(capitalsAsDots(41, true)).toBe(true);
    expect(capitalsAsDots(30, true)).toBe(false);
    expect(capitalsAsDots(26, false)).toBe(false); // the desktop world view keeps its sprites
    expect(capitalsAsDots(90, false)).toBe(false);
  });
});

describe('army pieces', () => {
  const marker = (id: number, over: Partial<ArmyMarker> = {}): ArmyMarker => ({
    id,
    x: id * 10,
    y: 5,
    color: '#336',
    units: 5,
    side: 'self',
    inBattle: false,
    anchor: id,
    lead: 'infantry',
    far: false,
    boat: false,
    title: 'Army',
    ...over,
  });
  const render = (bucket: number, armies = [marker(1), marker(2)]) => renderToStaticMarkup(h(ArmyPieces, { armies, bucket, selected: null }));

  test('sizeFollowsAVariableTheMapSetsSoAZoomFrameReRendersNothing', () => {
    const m = render(20);
    expect(m).toContain('var(--army-px');
    expect(m).not.toMatch(/transform="translate\([^"]*\) scale\(/); // no scale baked into the markup
    // the same bucket gives the same markup, and a far-out bucket only changes the level of detail, never the sizes of the pieces
    expect(render(20)).toBe(m);
  });

  test('onePieceIsAboutTenNodes', () => {
    const one = render(20, [marker(1)]);
    const nodes = (one.match(/<[a-z]/g) ?? []).length;
    expect(nodes).toBeLessThan(16);
    expect(one).toContain('data-army="1"');
  });
});

describe('boats, pontoons and works on the pieces', () => {
  const m = (over: Partial<ArmyMarker>): ArmyMarker => ({ id: 1, x: 10, y: 5, color: '#336', units: 5, side: 'self', inBattle: false, anchor: 1, lead: 'infantry', far: false, boat: false, title: 'Army', ...over });
  const render = (a: ArmyMarker) => renderToStaticMarkup(h(ArmyPieces, { armies: [a], bucket: 8, selected: null }));
  test('aBoatIsTheShipFigureAlsoWhenFar', () => {
    expect(render(m({ boat: true }))).toContain('/ship.png');
    expect(render(m({ boat: true, far: true, units: undefined, size: 'medium' }))).toContain('/ship.png');
    expect(render(m({ far: true, units: undefined, size: 'medium' }))).toContain('/unknown.png');
    expect(render(m({ lead: 'mountain' }))).toContain('/mountain.png');
  });
  test('aPontoonIsThreePlanksAcrossALineAtTheCrossing', () => {
    const out = render(m({ pontoon: [50, 60] }));
    expect(out).toContain('translate(50px, 60px)');
    expect(out).toContain('#6b5a45');
    expect(render(m({}))).not.toContain('#6b5a45');
  });
  test('diggingIsAThinProgressBar', () => {
    expect(render(m({ digging: 0.5 }))).toContain('rx="1.7" fill="#e2b04f"');
    expect(render(m({}))).not.toContain('rx="1.7"');
  });
});
