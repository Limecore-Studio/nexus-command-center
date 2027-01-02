// NCC#599 — what the stock ratings left behind goes once, and nothing else does.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const plugin = vi.hoisted(() => ({ tracked: [] as number[], channels: [] as string[], fail: false }));
vi.mock('@capacitor/core', async (original) => ({
  ...(await original<typeof import('@capacitor/core')>()),
  Capacitor: { isNativePlatform: () => true },
}));
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} } }));
vi.mock('./nexusNotificationsPlugin', () => ({
  NexusNotifications: {
    getPending: async () => {
      if (plugin.fail) throw new Error('bridge down');
      return { ids: [...plugin.tracked] };
    },
    cancel: async ({ ids }: { ids: number[] }) => {
      plugin.tracked = plugin.tracked.filter((id) => !ids.includes(id));
    },
    deleteChannel: async ({ id }: { id: string }) => {
      plugin.channels = plugin.channels.filter((c) => c !== id);
    },
  },
}));

const { db } = await import('../db/database');
const { ID_RANGES } = await import('./notifications');
const { clearStockRatings } = await import('./clearStockRatings');

/** One notification of every kind the app still sends. */
const others = Object.values(ID_RANGES).map((r) => r.base + 1);

beforeEach(async () => {
  localStorage.clear();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  Object.assign(plugin, { tracked: [7000, 7123, 7999, ...others], channels: ['insights', 'habits'], fail: false });
  await db.ratingHistory.put({ id: 'AAPL:2027-01-01' });
  await db.insightsScores.put({ id: 'technical:AAPL' });
  localStorage.setItem('insights.lastTechnicalSweep', '2027-01-01T00:00:00Z');
});

describe('clearStockRatings (NCC#599)', () => {
  it('takes down rating notifications and stored ratings, and leaves the rest', async () => {
    await clearStockRatings();
    expect(plugin.tracked).toEqual(others);
    expect(plugin.channels).toEqual(['habits']);
    expect(await db.ratingHistory.count()).toBe(0);
    expect(await db.insightsScores.count()).toBe(0);
    expect(localStorage.getItem('insights.lastTechnicalSweep')).toBeNull();
  });

  it('runs once', async () => {
    await clearStockRatings();
    plugin.tracked = [7001];
    await clearStockRatings();
    expect(plugin.tracked).toEqual([7001]);
  });

  it('tries again at the next start when the phone did not answer', async () => {
    plugin.fail = true;
    await clearStockRatings();
    expect(plugin.tracked).toContain(7123);
    plugin.fail = false;
    await clearStockRatings();
    expect(plugin.tracked).toEqual(others);
  });
});
