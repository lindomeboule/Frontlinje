import { HERO_STORY } from '../../src/game/heroStories';
import { HERO_NAME } from '../../src/game/words';
import { HERO_IDS } from '../../src/sim';

test('every hero has a whole name that holds the short one, a home and a story of its own', () => {
  for (const id of HERO_IDS) {
    const { name, from, story } = HERO_STORY[id];
    for (const word of HERO_NAME[id].split(' ')) expect(name).toContain(word);
    expect(from.length).toBeGreaterThan(10);
    expect(story.length).toBeGreaterThan(120);
    expect(story.length).toBeLessThan(330); // it fits on a small phone
  }
  expect(new Set(HERO_IDS.map((h) => HERO_STORY[h].story)).size).toBe(HERO_IDS.length);
});
