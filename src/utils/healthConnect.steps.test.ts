import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMSUNG_HEALTH } from '../lib/stepSources';

// NCC#443 — the readers page through Steps records and take one source per day.
const h = vi.hoisted(() => ({
  pages: [] as { records: unknown[]; nextPageToken?: string }[],
  calls: [] as { pageToken?: string; type: string }[],
  aggregate: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@devmaxime/capacitor-health-connect', () => ({
  HealthConnect: {
    readRecords: async (o: { pageToken?: string; type: string }) => {
      h.calls.push(o);
      const i = o.pageToken ? Number(o.pageToken) : 0;
      return h.pages[i] ?? { records: [] };
    },
    aggregateRecords: h.aggregate,
  },
}));

const { readTodaySteps, readWeeklySteps } = await import('./healthConnect');

const at = (d: Date, hour: number, count: number, origin: string) => {
  const t = new Date(d);
  t.setHours(hour, 0, 0, 0);
  return { startTime: t.toISOString(), count, metadata: { dataOrigin: origin } };
};

beforeEach(() => {
  h.pages = [];
  h.calls = [];
  h.aggregate.mockReset();
});

describe('Health Connect step readers (NCC#443)', () => {
  it("today: Samsung Health's count, across pages, not the sum", async () => {
    const today = new Date();
    h.pages = [
      { records: [at(today, 0, 3000, SAMSUNG_HEALTH), at(today, 0, 2500, 'android')], nextPageToken: '1' },
      { records: [at(today, 0, 4500, SAMSUNG_HEALTH), at(today, 0, 3000, 'android')] },
    ];
    expect(await readTodaySteps()).toBe(7500);
    expect(h.calls.map((c) => c.pageToken)).toEqual([undefined, '1']);
    expect(h.calls.every((c) => c.type === 'Steps')).toBe(true);
    expect(h.aggregate).not.toHaveBeenCalled();
  });

  it('week: one source per day in the Monday-first buckets', async () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    h.pages = [{ records: [at(monday, 9, 6000, SAMSUNG_HEALTH), at(monday, 9, 6100, 'android'), at(monday, 10, 900, 'android')] }];
    const week = await readWeeklySteps();
    expect(week?.[0]).toBe(6000);
    expect(week?.slice(1)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
