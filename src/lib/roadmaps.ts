// v2 (NCC#450, #131): roadmaps — an ordered list of goals. Pure helpers; the
// store (store/useRoadmapsStore.ts) writes, this reads.
//
// Shape: Roadmap → goals (Goal.roadmapId, ordered by Goal.position) → tasks
// (Task.goalId). A roadmap's progress is the share of its goals that are
// completed. A goal's own progress (lib/goals.ts) is what tells the user a
// goal could be marked complete; the roadmap only counts the ones they did.

import type { Goal, Roadmap } from '../types/goals';

/** The goals in a roadmap, in the order the user set (unpositioned ones last,
 *  oldest first, so a goal added on an older build still lands somewhere). */
export function goalsInRoadmap(roadmapId: string, goals: readonly Goal[]): Goal[] {
  return goals
    .filter((g) => g.roadmapId === roadmapId && !g.deletedAt)
    .sort((a, b) => {
      const ap = a.position ?? Number.POSITIVE_INFINITY;
      const bp = b.position ?? Number.POSITIVE_INFINITY;
      if (ap !== bp) return ap < bp ? -1 : 1;
      return a.createdAt.localeCompare(b.createdAt);
    });
}

export interface RoadmapProgress {
  done: number;
  total: number;
  /** 0–100; 0 for a roadmap with no goals yet. */
  percent: number;
}

export function roadmapProgress(roadmapId: string, goals: readonly Goal[]): RoadmapProgress {
  const inRoadmap = goalsInRoadmap(roadmapId, goals);
  const done = inRoadmap.filter((g) => g.completed).length;
  const total = inRoadmap.length;
  return { done, total, percent: total > 0 ? (done / total) * 100 : 0 };
}

/** The goal that comes next: the first one in order that is not completed. */
export function nextGoal(roadmapId: string, goals: readonly Goal[]): Goal | undefined {
  return goalsInRoadmap(roadmapId, goals).find((g) => !g.completed);
}

/** The position a goal appended to the roadmap gets. */
export function appendPosition(roadmapId: string, goals: readonly Goal[]): number {
  const last = goalsInRoadmap(roadmapId, goals).reduce((m, g) => Math.max(m, g.position ?? -1), -1);
  return last + 1;
}

/**
 * Moving a goal one place up or down: the positions to write, `[]` when it is
 * already at that end. The whole run is renumbered 0..n-1, so goals that had
 * no position (or equal ones, from two devices adding at once) end up with
 * distinct ones, and only the goals whose position actually changes are
 * returned.
 */
export function moveGoalInRoadmap(
  roadmapId: string,
  goals: readonly Goal[],
  goalId: string,
  direction: -1 | 1,
): { id: string; position: number }[] {
  const ordered = goalsInRoadmap(roadmapId, goals);
  const from = ordered.findIndex((g) => g.id === goalId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ordered.length) return [];
  const next = ordered.slice();
  [next[from], next[to]] = [next[to], next[from]];
  return next.flatMap((g, i) => (g.position === i ? [] : [{ id: g.id, position: i }]));
}

/** A roadmap's title for the picker, falling back for an unnamed one. */
export function roadmapOptions(roadmaps: readonly Roadmap[]): { value: string; label: string }[] {
  return roadmaps.filter((r) => !r.deletedAt).map((r) => ({ value: r.id, label: r.title }));
}
