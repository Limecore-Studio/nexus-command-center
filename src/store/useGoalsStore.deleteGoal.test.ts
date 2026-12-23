import { describe, it, expect, vi } from 'vitest';
import type { DataSources } from '../lib/goals';
import type { Goal } from '../types/goals';
import type { Task } from '../types/tasks';

vi.mock('../lib/supabase', () => ({ supabase: {} }));

const { computeGoalProgress } = await import('../lib/goals');
const { useGoalsStore } = await import('./useGoalsStore');
const { db } = await import('../db/database');

// NCC has no completion date on a task: `updatedAt` stands in for it (this
// goal type, the weekly review, the year review). So deleting a goal must not
// write to the tasks that were linked to it (NCC#481). The link to a goal
// that no longer exists counts for nothing.
describe('deleting a goal does not re-date its finished tasks (NCC#481)', () => {
  it('leaves the linked tasks alone, so another task_count goal does not jump', async () => {
    const old = '2026-01-15T10:00:00Z';
    for (const id of ['t1', 't2', 't3']) {
      await db.tasks.put({ id, title: id, priority: 'medium', completed: true, goalId: 'checklist', syncStatus: 'synced', createdAt: old, updatedAt: old } as Task);
    }
    const base = { startDate: new Date().toISOString().slice(0, 10), completed: false, syncStatus: 'synced', createdAt: old, updatedAt: old };
    const counter = { ...base, id: 'counter', title: 'Do 5 tasks', goalType: 'task_count', targetValue: 5 } as Goal;
    await db.goals.put({ ...base, id: 'checklist', title: 'Old list', goalType: 'task_checklist', targetValue: 3 } as Goal);
    await db.goals.put(counter);

    await useGoalsStore.getState().deleteGoal('checklist');

    const tasks = await db.tasks.toArray();
    expect(tasks.map((t) => t.updatedAt)).toEqual([old, old, old]);
    expect((await db.syncQueue.toArray()).filter((q) => q.entityType === 'task')).toEqual([]);
    const data = { transactions: [], holdings: [], manualAssets: [], stockQuotes: [], cryptoPrices: null, fxRates: null,
      baseCurrency: 'EUR', tasks, studySessions: [], workouts: [], currentGpa: null } as unknown as DataSources;
    expect(computeGoalProgress(counter, data).currentValue).toBe(0);
    expect(await db.goals.get('checklist')).toBeUndefined();
  });
});
