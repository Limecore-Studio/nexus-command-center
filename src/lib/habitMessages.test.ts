import { describe, it, expect, afterAll } from 'vitest';
import i18n from '../i18n';
import { habitMessage } from './habitMessages';

// Habit reminders are in the app's language, not always English.
describe('habit reminder texts', () => {
  afterAll(() => i18n.changeLanguage('en'));

  it('follow the language', async () => {
    await i18n.changeLanguage('en');
    expect(habitMessage('evening', 'Read', 5, 0)).toEqual({
      title: 'Streak at risk',
      body: "Your 5-day run on Read isn't logged yet — still time.",
    });
    // The loaded-on-demand language: the lazy strings join a bundle that exists.
    i18n.addResourceBundle('fi', 'translation', {}, true, false);
    await i18n.changeLanguage('fi');
    expect(habitMessage('repeating', 'Lue', 0, 0).title).toBe('Aika: Lue');
    expect(habitMessage('milestone', 'Lue', 30).title).toBe('Yksi kuukausi — putki: 30 pv!');
  });
});
