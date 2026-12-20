import { sheetHeights, snapSheet } from '../../src/game/mobile/sheet';

test('snapHeightsFitShortScreens', () => {
  const h = sheetHeights(360, 40, 52);
  expect(h.full).toBe(268);
  expect(h.peek).toBeLessThanOrEqual(h.full);
  expect(h.peek).toBeLessThanOrEqual(220);
});
test('tallScreenPeekIsCapped', () => expect(sheetHeights(800, 48, 56).peek).toBe(220));
test('slowDragSnapsNearest', () => {
  const h = { peek: 200, full: 500 };
  expect(snapSheet(420, 0, h)).toBe('full');
  expect(snapSheet(260, 0, h)).toBe('peek');
  expect(snapSheet(60, 0, h)).toBe('closed');
});
test('flickDownCloses', () => expect(snapSheet(450, -0.9, { peek: 200, full: 500 })).toBe('peek'));
test('flickDownFromPeekCloses', () => expect(snapSheet(200, -0.9, { peek: 200, full: 500 })).toBe('closed'));
test('flickUpOpens', () => expect(snapSheet(210, 0.9, { peek: 200, full: 500 })).toBe('full'));
test('flickUpFromClosedPeeks', () => expect(snapSheet(5, 0.9, { peek: 200, full: 500 })).toBe('peek'));
test('slowSpeedIsNotAFlick', () => expect(snapSheet(260, -0.4, { peek: 200, full: 500 })).toBe('peek'));
