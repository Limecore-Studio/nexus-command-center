import { describe, it, expect } from 'vitest';
import type { Goal } from '../types/goals';
import { appendPosition, goalsInRoadmap, moveGoalInRoadmap, nextGoal, roadmapProgress } from './roadmaps';

const goal = (id: string, over: Partial<Goal> = {}): Goal =>
  ({
    id,
    title: id,
    goalType: 'task_checklist',
    targetValue: 1,
    startDate: '2026-01-01',
    completed: false,
    syncStatus: 'synced',
    createdAt: `2026-01-0${id.length}T00:00:00Z`,
    updatedAt: '2026-01-01T00:00:00Z',
    ...over,
  }) as Goal;

const R = 'r1';

describe('roadmaps (NCC#131)', () => {
  const goals = [
    goal('b', { roadmapId: R, position: 1, completed: true }),
    goal('a', { roadmapId: R, position: 0 }),
    goal('c', { roadmapId: R, position: 2 }),
    goal('x', { roadmapId: 'other', position: 0 }),
    goal('y'),
    goal('gone', { roadmapId: R, position: 3, deletedAt: '2026-02-01T00:00:00Z' }),
  ];

  it('lists a roadmap\'s own goals in order, leaving out others and deleted ones', () => {
    expect(goalsInRoadmap(R, goals).map((g) => g.id)).toEqual(['a', 'b', 'c']);
  });
  it('puts goals without a position last, oldest first', () => {
    const mixed = [goal('aa', { roadmapId: R }), goal('b', { roadmapId: R, position: 0 }), goal('a', { roadmapId: R })];
    expect(goalsInRoadmap(R, mixed).map((g) => g.id)).toEqual(['b', 'a', 'aa']);
  });
  it('progress is the share of completed goals; an empty roadmap is 0, not NaN', () => {
    expect(roadmapProgress(R, goals)).toEqual({ done: 1, total: 3, percent: (1 / 3) * 100 });
    expect(roadmapProgress('empty', goals)).toEqual({ done: 0, total: 0, percent: 0 });
  });
  it('the next goal is the first one in order that is not done', () => {
    expect(nextGoal(R, goals)?.id).toBe('a');
    expect(nextGoal(R, [goal('a', { roadmapId: R, position: 0, completed: true })])).toBeUndefined();
  });
  it('appends after the last position', () => {
    expect(appendPosition(R, goals)).toBe(3);
    expect(appendPosition('empty', goals)).toBe(0);
  });
  it('moves a goal one place, writing only the positions that change', () => {
    expect(moveGoalInRoadmap(R, goals, 'c', -1)).toEqual([
      { id: 'c', position: 1 },
      { id: 'b', position: 2 },
    ]);
    expect(moveGoalInRoadmap(R, goals, 'a', -1)).toEqual([]);
    expect(moveGoalInRoadmap(R, goals, 'c', 1)).toEqual([]);
  });
  it('renumbers goals that had no position (or equal ones) so each gets its own', () => {
    const tied = [goal('a', { roadmapId: R, position: 0 }), goal('bb', { roadmapId: R, position: 0 })];
    const patches = moveGoalInRoadmap(R, tied, 'bb', -1);
    expect(patches.map((p) => p.position).sort()).toEqual([1]);
    expect(new Set([...patches.map((p) => p.id)]).size).toBe(patches.length);
  });
});
