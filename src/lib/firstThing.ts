// NCC#590 — setup ends with one easy habit or task.
//
// Saved through the same store actions as the Add Habit and Add Task forms, so
// sync, reminders and older versions see nothing special about it. Imported
// only by Onboarding, so it stays out of the startup chunk.

import { useHabitsStore } from '../store/useHabitsStore';
import { useTaskStore } from '../store/useTaskStore';
import { CATEGORICAL } from './themeColors';
import { localDateKey } from '../utils/formatters';
import { enabledDomains, type DomainKey, type LifeProfile } from './lifeProfile';

/** The ready habits, in the order offered. One with a `domain` shows only when
 *  the profile has that domain on. The names are strings: `firstThing.habits.*`. */
const READY: { key: string; domain?: DomainKey }[] = [
  { key: 'study', domain: 'studies' },
  { key: 'mainTask', domain: 'work' },
  { key: 'read' },
  { key: 'walk', domain: 'fitness' },
  { key: 'stretch' },
  { key: 'tidy' },
  { key: 'spending', domain: 'finance' },
];

const MAX_READY = 6;

/** The ready habits to offer; none when habits are off. */
export function readyHabits(profile: LifeProfile): string[] {
  const on = enabledDomains(profile);
  if (!on.includes('habits')) return [];
  return READY.filter((h) => !h.domain || on.includes(h.domain))
    .slice(0, MAX_READY)
    .map((h) => h.key);
}

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** A daily yes/no habit with no reminder, as the form makes by default. Does
 *  nothing when there is already a habit of that name. */
export async function saveFirstHabit(title: string): Promise<void> {
  const name = title.trim();
  if (!name) return;
  await useHabitsStore.getState().load();
  const { habits, addHabit } = useHabitsStore.getState();
  if (habits.some((h) => !h.archivedAt && same(h.title, name))) return;
  await addHabit({ title: name, type: 'binary', frequencyKind: 'daily', color: CATEGORICAL[0] });
}

/** A task due today with no time, so Home's Today card shows it. Does nothing
 *  when the same task is already open. */
export async function saveFirstTask(title: string): Promise<void> {
  const name = title.trim();
  if (!name) return;
  await useTaskStore.getState().load();
  const { tasks, addTask } = useTaskStore.getState();
  if (tasks.some((x) => !x.completed && same(x.title, name))) return;
  await addTask({ title: name, dueDate: localDateKey(new Date()), priority: 'medium', category: 'personal' });
}
