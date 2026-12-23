import { describe, expect, it, vi } from 'vitest';
import { fakeClient } from '../test/fakePostgrest';

// 2.0.1 — LimeLog deletes a weigh-in outright; NCC kept its copy for good.
const holder = vi.hoisted(() => ({ client: null as any }));
vi.mock('./supabase', () => ({
  get supabase() {
    return holder.client;
  },
}));
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} } }));

const { hydrateBodyMetricsFromCloud } = await import('./cloudSync');
const { db } = await import('../db/database');
const row = (id: string, weight_kg: number) => ({ id, user_id: 'u1', date: '2026-12-20', weight_kg, created_at: 'x', updated_at: 'x' });
const weights = async () => (await db.bodyMetrics.toArray()).map((m) => m.weightKg);

describe('a weigh-in deleted in LimeLog', () => {
  it('goes here too with the next full read', async () => {
    holder.client = fakeClient({ body_metrics: [row('typo', 180)] });
    await hydrateBodyMetricsFromCloud('u1');
    expect(await weights()).toEqual([180]);
    holder.client = fakeClient({ body_metrics: [row('right', 80)] });
    await hydrateBodyMetricsFromCloud('u1');
    expect(await weights()).toEqual([80]);
  });

  it('stays when the read fails', async () => {
    holder.client = { from: () => { throw new Error('offline'); } };
    const r = await hydrateBodyMetricsFromCloud('u1');
    expect(r.errors).toHaveLength(1);
    expect(await weights()).toEqual([80]);
  });
});
