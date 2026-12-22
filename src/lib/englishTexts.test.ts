// NCC#525 — texts that reached the screen in English in every language.
import { describe, it, expect, vi, beforeAll } from 'vitest';

vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
}));
vi.mock('./nexusNotificationsPlugin', () => ({
  NexusNotifications: {
    checkPermission: async () => ({ granted: false }),
    requestPermission: async () => ({ granted: false }),
  },
}));

const { ensureNotificationPermission } = await import('./notifications');
const { validateTicker } = await import('./tickerValidation');
const { detectRecurring } = await import('./cashFlowForecast');
const { setLanguage } = await import('../i18n');

beforeAll(() => setLanguage('fi'));

describe('in the chosen language', () => {
  it('a refused notification permission', async () => {
    expect(await ensureNotificationPermission()).toEqual({ ok: false, reason: 'Ilmoituslupa evättiin.' });
  });

  it('a ticker that is not accepted', () => {
    expect(validateTicker('').error).toBe('Tunnus vaaditaan.');
    expect(validateTicker('a b').error).toContain('Tunnuksessa voi olla vain');
  });

  it('a cash-flow row with no description or category', () => {
    const now = new Date(2026, 11, 20).getTime();
    const row = (date: string, type: 'income' | 'expense') =>
      ({ id: date + type, type, amount: 10, description: '', date, createdAt: '', syncStatus: 'synced' }) as never;
    const labels = detectRecurring(
      ['2026-10-15', '2026-11-15', '2026-12-15'].flatMap((d) => [row(d, 'income'), row(d, 'expense')]),
      'EUR',
      new Map(),
      now,
    ).map((r) => r.label);
    expect(labels.sort()).toEqual(['Meno', 'Tulo']);
  });
});
