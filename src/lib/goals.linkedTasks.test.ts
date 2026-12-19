import { describe, it, expect, vi } from 'vitest';
import type { DataSources } from './goals';
import type { Goal } from '../types/goals';
import type { Task } from '../types/tasks';

vi.mock('./supabase', () => ({ supabase: {} }));

const { computeGoalProgress, linkedTasks, defaultTargetValue } = await import('./goals');

// NCC#450 (#129, #131): tasks linked to a goal drive it.

const goal = (over: Partial<Goal> = {}): Goal =>
  ({
    id: 'g1',
    title: 'Thesis',
    goalType: 'task_checklist',
    targetValue: 1,
    startDate: '2026-01-01',
    completed: false,
    syncStatus: 'synced',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...over,
  }) as Goal;

const task = (id: string, over: Partial<Task> = {}): Task =>
  ({ id, title: id, priority: 'medium', completed: false, syncStatus: 'synced', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z', ...over }) as Task;

const data = (tasks: Task[]): DataSources =>
  ({
    transactions: [], holdings: [], manualAssets: [], stockQuotes: [], cryptoPrices: null, fxRates: null,
    baseCurrency: 'EUR', tasks, studySessions: [], workouts: [], currentGpa: null,
  }) as unknown as DataSources;

describe('checklist goal', () => {
  it('is done tasks over linked tasks, and reached only when every one is done', () => {
    const tasks = [task('a', { goalId: 'g1', completed: true }), task('b', { goalId: 'g1' }), task('c', { goalId: 'other', completed: true })];
    const p = computeGoalProgress(goal(), data(tasks));
    expect(p).toMatchObject({ currentValue: 1, targetValue: 2, reached: false });
    expect(p.percent).toBe(50);
    const all = computeGoalProgress(goal(), data(tasks.map((t) => ({ ...t, completed: true }))));
    expect(all.reached).toBe(true);
    expect(all.percent).toBe(100);
  });
  it('with no linked task is not reached (nothing was ticked off) and not NaN', () => {
    const p = computeGoalProgress(goal(), data([task('a')]));
    expect(p).toMatchObject({ currentValue: 0, targetValue: 0, percent: 0, reached: false });
  });
  it('a task unlinked (goalId null) or never linked does not count', () => {
    expect(linkedTasks('g1', [task('a', { goalId: null }), task('b'), task('c', { goalId: 'g1' })]).map((t) => t.id)).toEqual(['c']);
  });
  it('has a positive stored target for the server\'s check', () => {
    expect(defaultTargetValue('task_checklist')).toBeGreaterThan(0);
  });
});

describe('task-count goal with linked tasks', () => {
  const countGoal = goal({ goalType: 'task_count', targetValue: 10 });
  it('with no linked task keeps counting every task done since the start date', () => {
    const tasks = [task('a', { completed: true }), task('b', { completed: true, updatedAt: '2025-01-01T00:00:00Z' })];
    expect(computeGoalProgress(countGoal, data(tasks)).currentValue).toBe(1);
  });
  it('once any is linked, counts only the linked ones that are done, whenever they were done', () => {
    const tasks = [
      task('a', { goalId: 'g1', completed: true, updatedAt: '2025-01-01T00:00:00Z' }),
      task('b', { goalId: 'g1' }),
      task('c', { completed: true }),
    ];
    const p = computeGoalProgress(countGoal, data(tasks));
    expect(p.currentValue).toBe(1);
    expect(p.targetValue).toBe(10);
  });
});
