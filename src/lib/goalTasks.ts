// v2 (NCC#450, #129): deleting a goal leaves the tasks that counted towards it,
// unlinked. Read from Dexie, not the task store, so this works before that is
// loaded. Split out of useGoalsStore to stay out of the startup chunk.
import { db } from '../db/database';
import { enqueue } from '../db/syncQueue';

export async function unlinkTasks(goalId: string): Promise<void> {
  const linked = (await db.tasks.toArray()).filter((t) => t.goalId === goalId);
  for (const t of linked) {
    const updated = { ...t, goalId: null, updatedAt: new Date().toISOString(), syncStatus: 'pending' as const };
    await db.tasks.put(updated);
    await enqueue('task', t.id, 'update', updated);
  }
  if (linked.length > 0) void import('../store/useTaskStore').then((m) => m.useTaskStore.getState().load());
}
