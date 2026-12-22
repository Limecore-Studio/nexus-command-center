// NCC#480 — the server refuses a title over 200 characters (or notes over
// 2000) for good, so a longer one must never be saved.
import { describe, it, expect } from 'vitest';

const { db } = await import('../db/database');
const { useRoadmapsStore } = await import('./useRoadmapsStore');

describe('roadmap length limits', () => {
  it('caps the title and notes on add and on update', async () => {
    const r = await useRoadmapsStore.getState().addRoadmap({ title: 't'.repeat(201), notes: 'n'.repeat(2001) });
    expect([r.title.length, r.notes?.length]).toEqual([200, 2000]);
    await useRoadmapsStore.getState().updateRoadmap(r.id, { title: 'u'.repeat(250) });
    expect((await db.roadmaps.get(r.id))?.title.length).toBe(200);
  });
});
