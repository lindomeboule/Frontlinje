import { INFO } from '../../src/game/ui/infoTexts';

test('every note has a title and is short enough to be read on a phone', () => {
  for (const { title, text } of Object.values(INFO)) {
    expect(title.length).toBeGreaterThan(2);
    expect(text.length, title).toBeLessThan(330);
    expect(text, title).not.toMatch(/undefined|NaN/);
  }
});
test('the numbers come out as they should', () => {
  expect(INFO.experience.text).toContain('after 2, 5, 10 and 15 won battles');
  expect(INFO.armyOrders.text).toContain('15% less damage');
});
