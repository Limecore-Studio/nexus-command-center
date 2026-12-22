// v2 (NCC#450, #131): roadmaps. Stored and synced like every other NCC row
// (Dexie first, then the queue; deletes are tombstones on the server). A
// roadmap holds no data of its own beyond a title: its goals point at it
// (Goal.roadmapId) and its progress is computed (lib/roadmaps.ts).

import { create } from 'zustand';
import { db } from '../db/database';
import { enqueue } from '../db/syncQueue';
import type { Goal, Roadmap } from '../types/goals';
import { generateId } from '../utils/uuid';
import { appendPosition, goalsInRoadmap, moveGoalInRoadmap } from '../lib/roadmaps';
import { useGoalsStore } from './useGoalsStore';

interface RoadmapsStore {
  roadmaps: Roadmap[];
  loaded: boolean;
  load: () => Promise<void>;
  addRoadmap: (input: { title: string; notes?: string }) => Promise<Roadmap>;
  updateRoadmap: (id: string, patch: { title?: string; notes?: string }) => Promise<void>;
  /** The roadmap goes; its goals stay, as ordinary goals. */
  deleteRoadmap: (id: string) => Promise<void>;
  /** Puts a goal at the end of a roadmap, or (null) takes it out of its. */
  setGoalRoadmap: (goalId: string, roadmapId: string | null) => Promise<void>;
  moveGoal: (roadmapId: string, goalId: string, direction: -1 | 1) => Promise<void>;
}

/** The server's limits (a CHECK; a refused row is dropped for good, NCC#480),
 *  counted by code point as Postgres does. */
const clip = (text: string, max: number) => Array.from(text).slice(0, max).join('');

async function currentGoals(): Promise<Goal[]> {
  return (await db.goals.toArray()).filter((g) => !g.deletedAt);
}

export const useRoadmapsStore = create<RoadmapsStore>((set, get) => ({
  roadmaps: [],
  loaded: false,

  async load() {
    const all = await db.roadmaps.toArray();
    all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    set({ roadmaps: all.filter((r) => !r.deletedAt), loaded: true });
  },

  async addRoadmap({ title, notes }) {
    const now = new Date().toISOString();
    const roadmap: Roadmap = {
      id: generateId(),
      title: clip(title.trim(), 200),
      notes: clip(notes?.trim() ?? '', 2000) || undefined,
      syncStatus: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    await db.roadmaps.add(roadmap);
    await enqueue('roadmap', roadmap.id, 'insert', roadmap);
    await get().load();
    return roadmap;
  },

  async updateRoadmap(id, patch) {
    const existing = await db.roadmaps.get(id);
    if (!existing) return;
    const updated: Roadmap = {
      ...existing,
      // Also an over-long title saved before this cap.
      title: clip(patch.title?.trim() ?? existing.title, 200),
      ...(patch.notes !== undefined ? { notes: clip(patch.notes.trim(), 2000) || undefined } : {}),
      updatedAt: new Date().toISOString(),
      syncStatus: 'pending',
    };
    await db.roadmaps.put(updated);
    await enqueue('roadmap', id, 'update', updated);
    await get().load();
  },

  async deleteRoadmap(id) {
    const goals = goalsInRoadmap(id, await currentGoals());
    const { updateGoal } = useGoalsStore.getState();
    for (const g of goals) await updateGoal(g.id, { roadmapId: null, position: null });
    await db.roadmaps.delete(id);
    await enqueue('roadmap', id, 'delete', { id });
    await get().load();
  },

  async setGoalRoadmap(goalId, roadmapId) {
    const { updateGoal } = useGoalsStore.getState();
    if (roadmapId === null) {
      await updateGoal(goalId, { roadmapId: null, position: null });
      return;
    }
    const position = appendPosition(roadmapId, await currentGoals());
    await updateGoal(goalId, { roadmapId, position });
  },

  async moveGoal(roadmapId, goalId, direction) {
    const patches = moveGoalInRoadmap(roadmapId, await currentGoals(), goalId, direction);
    const { updateGoal } = useGoalsStore.getState();
    for (const p of patches) await updateGoal(p.id, { position: p.position });
  },
}));
