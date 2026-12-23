import { peekFor, releaseVelocity, sheetHeights, snapSheet, TARGET_PEEK_H } from '../../src/game/mobile/sheet';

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
test('slowSpeedIsNotAFlick', () => expect(snapSheet(450, -0.4, { peek: 200, full: 500 })).toBe('full'));
test('flickBoundary', () => {
  const h = { peek: 200, full: 500 };
  expect(snapSheet(450, -0.5, h)).toBe('full');
  expect(snapSheet(450, -0.51, h)).toBe('peek');
  expect(snapSheet(210, 0.5, h)).toBe('peek');
  expect(snapSheet(210, 0.51, h)).toBe('full');
});
test('jitterPairInSlowDragIsNotAFlick', () => {
  // 0.2 px/ms drag with a 1 ms pair that moves 2 px (2 px/ms on its own)
  const samples = [{ y: 500, t: 0 }, { y: 492, t: 40 }, { y: 490, t: 41 }, { y: 482, t: 80 }];
  expect(releaseVelocity(samples, 82)).toBeLessThan(0.5);
  expect(releaseVelocity(samples, 82)).toBeGreaterThan(0);
});
test('fastDragIsAFlick', () => expect(releaseVelocity([{ y: 500, t: 0 }, { y: 460, t: 40 }], 41)).toBeGreaterThan(0.5));
test('pauseBeforeReleaseIsNoFlick', () => expect(releaseVelocity([{ y: 500, t: 0 }, { y: 400, t: 40 }], 200)).toBe(0));
test('oldSamplesFallOutOfWindow', () => expect(releaseVelocity([{ y: 900, t: 0 }, { y: 500, t: 200 }, { y: 499, t: 240 }], 241)).toBeLessThan(0.5));
test('tooFewSamples', () => expect(releaseVelocity([{ y: 500, t: 0 }], 1)).toBe(0));
test('peekFor raises a short peek to what the content needs', () => {
  const landscape = sheetHeights(375, 48, 56); // 667x375 phone on its side
  expect(landscape.peek).toBeLessThan(TARGET_PEEK_H);
  expect(peekFor(landscape, TARGET_PEEK_H)).toBe(TARGET_PEEK_H);
});
test('peekFor keeps a peek that is already tall enough', () => {
  const portrait = sheetHeights(667, 48, 56);
  expect(peekFor(portrait, TARGET_PEEK_H)).toBe(portrait.peek);
  expect(peekFor(portrait)).toBe(portrait.peek);
});
test('peekFor never passes the full height', () => {
  expect(peekFor({ peek: 60, full: 120 }, TARGET_PEEK_H)).toBe(120);
});
test('a tall phone has a stop half way, a phone on its side has none', () => {
  const tall = sheetHeights(844, 76, 56);
  expect(tall.half).toBeGreaterThan(tall.peek);
  expect(tall.half).toBeLessThan(tall.full * 0.6);
  expect(sheetHeights(375, 48, 56).half).toBeUndefined();
});
test('a drag stops half way, and a flick goes one stop at a time', () => {
  const h = { peek: 200, half: 390, full: 700 };
  expect(snapSheet(400, 0, h)).toBe('half');
  expect(snapSheet(210, 0.9, h)).toBe('half');
  expect(snapSheet(400, 0.9, h)).toBe('full');
  expect(snapSheet(690, -0.9, h)).toBe('half');
});
