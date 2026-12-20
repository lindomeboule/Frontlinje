import { HOME_SCREEN, HOME_SCREEN_STEPS } from '../../src/game/ui/NoticeButton';

describe('home-screen guide copy', () => {
  it('has the three numbered steps, in order', () => {
    expect(HOME_SCREEN_STEPS).toEqual([
      'Tryck på Dela-knappen i Safari.',
      'Välj Lägg till på hemskärmen.',
      'Öppna spelet från hemskärmen och slå på notiser.',
    ]);
  });
  it('keeps the short label for the button', () => {
    expect(HOME_SCREEN).toBe('Lägg till spelet på hemskärmen för att få notiser.');
  });
});
