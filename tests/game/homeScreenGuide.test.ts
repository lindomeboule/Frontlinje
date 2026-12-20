import { HOME_SCREEN, HOME_SCREEN_STEPS } from '../../src/game/ui/NoticeButton';

describe('home-screen guide copy', () => {
  it('has the three numbered steps, in order', () => {
    expect(HOME_SCREEN_STEPS).toEqual([
      'Tap the Share button in Safari.',
      'Choose Add to Home Screen.',
      'Open the game from the Home Screen and turn on notifications.',
    ]);
  });
  it('keeps the short label for the button', () => {
    expect(HOME_SCREEN).toBe('Add the game to your Home Screen to get notifications.');
  });
});
