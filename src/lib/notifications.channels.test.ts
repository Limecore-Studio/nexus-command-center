// NCC#525 — Android shows the category names in its settings, so they are in the
// app's language.
import { describe, it, expect, vi } from 'vitest';

const plugin = vi.hoisted(() => ({ channels: [] as { id: string; name: string; description: string; importance: number }[] }));

vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
}));
vi.mock('./nexusNotificationsPlugin', () => ({
  NexusNotifications: {
    checkPermission: async () => ({ granted: true }),
    createChannel: async (c: (typeof plugin.channels)[number]) => void plugin.channels.push(c),
    schedule: async () => ({}),
  },
}));
vi.mock('../store/useSettingsStore', () => ({
  useSettingsStore: { getState: () => ({ loaded: true, notifMasterEnabled: true, load: async () => {} }) },
}));

const { scheduleNotification, ID_RANGES } = await import('./notifications');
const { setLanguage } = await import('../i18n');
const last = () => plugin.channels[plugin.channels.length - 1];

describe('notification categories', () => {
  it('are named in the chosen language, and renamed when it changes', async () => {
    await setLanguage('fi');
    await scheduleNotification({ id: ID_RANGES.tasks.base, category: 'tasks', title: 't', body: 'b' });
    expect(last()).toMatchObject({ id: 'tasks', name: 'Tehtävämuistutukset', importance: 3 });

    await setLanguage('de');
    await vi.waitFor(() => expect(last()).toMatchObject({ id: 'tasks', name: 'Aufgabenerinnerungen' }));
    expect(last()!.description).toBe('Meldet sich, wenn eine Aufgabe fällig ist');
  });
});
