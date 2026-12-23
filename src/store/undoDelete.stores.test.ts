import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Goal } from '../types/goals';
import type { Task } from '../types/tasks';

// NCC#526 (NCC-4) — a delete with Undo, on the real stores and database: Undo
// restores the row with its place and links, nothing is sent before the window
// ends, and killing the app inside the window brings nothing back twice.

vi.mock('../lib/supabase', () => ({ supabase: {} }));

/** The app as a fresh start sees it: new modules over the same database. */
async function start() {
  vi.resetModules();
  const { db } = await import('../db/database');
  const { useGoalsStore } = await import('./useGoalsStore');
  const undo = await import('./useUndoStore');
  await useGoalsStore.getState().load();
  return { db, goals: useGoalsStore, undo };
}
type App = Awaited<ReturnType<typeof start>>;

const at = '2026-01-15T10:00:00Z';
const goal = {
  id: 'g1', title: 'Run', goalType: 'task_checklist', targetValue: 1, completed: false, roadmapId: 'r1', position: 2,
  startDate: '2026-01-01', syncStatus: 'synced', createdAt: at, updatedAt: at,
} as Goal;
const task = {
  id: 't1', title: 'Shoes', priority: 'medium', completed: false, goalId: 'g1', syncStatus: 'synced', createdAt: at, updatedAt: at,
} as Task;

const remove = (app: App) => app.undo.deleteWithUndo('g1', 'Run', () => app.goals.getState().deleteGoal('g1'));
const deletesQueued = async (app: App) =>
  (await app.db.syncQueue.toArray()).filter((q) => q.entityId === 'g1' && q.operation === 'delete').length;

beforeEach(async () => {
  const app = await start();
  await app.db.goals.clear();
  await app.db.tasks.clear();
  await app.db.syncQueue.clear();
  await app.db.goals.put(goal);
  await app.db.tasks.put(task);
});

describe('a delete with Undo', () => {
  it('sends nothing before the window ends, and Undo leaves the row, its place and its links as they were', async () => {
    const app = await start();
    remove(app);
    expect(app.undo.useUndoStore.getState().hidden.has('g1')).toBe(true);
    expect(await app.db.syncQueue.count()).toBe(0);
    expect(await app.db.goals.get('g1')).toEqual(goal);
    app.undo.undoPendingDelete();
    expect(app.undo.useUndoStore.getState().hidden.size).toBe(0);
    expect(app.goals.getState().goals).toEqual([goal]);
    expect(await app.db.tasks.get('t1')).toEqual(task);
    expect(await app.db.syncQueue.count()).toBe(0);
  });

  it('killed inside the window: the row is there once after the restart, and nothing was sent', async () => {
    const before = await start();
    vi.useFakeTimers();
    remove(before);
    vi.clearAllTimers(); // the process is gone; its timer never fires
    vi.useRealTimers();
    const after = await start();
    expect(after.goals.getState().goals).toEqual([goal]);
    expect(after.undo.useUndoStore.getState().pending).toBeNull();
    expect(await after.db.syncQueue.count()).toBe(0);
  });

  it('sent to the background and then killed: deleted once, and it stays deleted', async () => {
    const before = await start();
    remove(before);
    await before.undo.commitPendingDelete(); // what visibilitychange and pause call
    expect(await deletesQueued(before)).toBe(1);
    const after = await start();
    expect(after.goals.getState().goals).toEqual([]);
    expect(await deletesQueued(after)).toBe(1);
    expect(await after.db.tasks.get('t1')).toEqual(task);
  });
});
