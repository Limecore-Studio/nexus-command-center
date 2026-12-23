import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Habit, HabitCompletion } from '../types/habits';

// 2.0.1 — a streak milestone is celebrated when it is reached, once.
const fire = vi.hoisted(() => vi.fn(async () => {}));
const remind = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../lib/habitReminders', () => ({
  fireHabitMilestone: fire, scheduleHabitReminder: remind, reconcileHabitReminders: async () => {},
}));
vi.mock('../lib/supabase', () => ({ supabase: {} }));

const { useHabitsStore } = await import('./useHabitsStore');
const { dateKey } = await import('../lib/habitStreaks');
const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const habit = (over: Partial<Habit> = {}) => ({
  id: 'h', title: 'Read', type: 'quantified', targetAmount: 10, frequencyKind: 'daily', reminderTime: '20:00',
  createdAt: ago(30).toISOString(), updatedAt: '', syncStatus: 'synced', ...over,
}) as Habit;
const logs = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => ({
  id: `c${i}`, habitId: 'h', date: dateKey(ago(from - i)), amount: 10, createdAt: '', syncStatus: 'synced',
}) as HabitCompletion);
const settle = () => vi.waitFor(() => expect(remind).toHaveBeenCalled());

beforeEach(() => { fire.mockClear(); remind.mockClear(); });

describe('streak milestone', () => {
  it('fires on the step that reaches it, not on the ones after', async () => {
    useHabitsStore.setState({ habits: [habit()], completions: logs(6, 1), loaded: true });
    await useHabitsStore.getState().addToCompletion('h', 10);
    await vi.waitFor(() => expect(fire).toHaveBeenCalledTimes(1));
    await useHabitsStore.getState().addToCompletion('h', 5);
    await settle();
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('does not fire again on a first, short step the next day', async () => {
    useHabitsStore.setState({ habits: [habit()], completions: logs(7, 1), loaded: true });
    await useHabitsStore.getState().addToCompletion('h', 5);
    await settle();
    expect(fire).not.toHaveBeenCalled();
  });
});

describe('the morning catch-up gets yesterday', () => {
  it('open when due and not logged; not for a habit made today', async () => {
    useHabitsStore.setState({ habits: [habit()], completions: [], loaded: true });
    useHabitsStore.getState()._rearmReminder('h');
    await vi.waitFor(() => expect(remind).toHaveBeenLastCalledWith(expect.anything(), 0, false, true));
    useHabitsStore.setState({ completions: logs(1, 1) });
    useHabitsStore.getState()._rearmReminder('h');
    await vi.waitFor(() => expect(remind).toHaveBeenLastCalledWith(expect.anything(), 1, false, false));
    useHabitsStore.setState({ habits: [habit({ createdAt: new Date().toISOString() })], completions: [] });
    useHabitsStore.getState()._rearmReminder('h');
    await vi.waitFor(() => expect(remind).toHaveBeenLastCalledWith(expect.anything(), 0, false, false));
  });
});
