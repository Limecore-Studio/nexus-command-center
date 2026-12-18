import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeClient } from '../test/fakePostgrest';

// NCC#450 — roadmaps, the task→goal link, task tags. The columns exist on the
// server only after the migration (supabase/migrations/20261218_*), so a row
// that never used them must push without them, and a pull from a server
// without them must not erase this device's own values.

const holder = vi.hoisted(() => ({ client: null as any }));
vi.mock('./supabase', () => ({
  get supabase() {
    return holder.client;
  },
}));

const { pushQueue, pullAll } = await import('./cloudSync');
const { db } = await import('../db/database');
const { enqueue } = await import('../db/syncQueue');

const USER = 'user-1';
const T0 = '2026-09-01T00:00:00Z';
let tables: Record<string, any[]>;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  tables = {};
  const base = fakeClient(tables);
  holder.client = {
    from(table: string) {
      const b: any = base.from(table);
      b.upsert = (row: any) => {
        const arr = (tables[table] ??= []);
        const i = arr.findIndex((r) => r.id === row.id);
        const full = { created_at: T0, deleted_at: null, user_id: USER, ...row };
        if (i >= 0) arr[i] = { ...arr[i], ...full };
        else arr.push(full);
        return Promise.resolve({ error: null });
      };
      return b;
    },
  };
});

const task = (over: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(), title: 'T', priority: 'medium', completed: false, syncStatus: 'pending', createdAt: T0, updatedAt: T0, ...over,
});

describe('task link and tags', () => {
  it('a task that never used them pushes without the new columns', async () => {
    const t = task();
    await db.tasks.put(t as any);
    await enqueue('task', t.id, 'insert', t);
    expect((await pushQueue(USER)).failed).toBe(0);
    expect('goal_id' in tables.tasks[0]).toBe(false);
    expect('tags' in tables.tasks[0]).toBe(false);
  });

  it('a link and tags are pushed, and clearing them is pushed too', async () => {
    const goalId = crypto.randomUUID();
    const t = task({ goalId, tags: ['thesis'] });
    await db.tasks.put(t as any);
    await enqueue('task', t.id, 'update', t);
    await pushQueue(USER);
    expect(tables.tasks[0]).toMatchObject({ goal_id: goalId, tags: ['thesis'] });

    const cleared = { ...t, goalId: null, tags: [] };
    await enqueue('task', t.id, 'update', cleared);
    await pushQueue(USER);
    expect(tables.tasks[0]).toMatchObject({ goal_id: null, tags: [] });
  });

  it('pulls them from a server that has the columns', async () => {
    const id = crypto.randomUUID();
    const goalId = crypto.randomUUID();
    tables.tasks = [{ id, user_id: USER, title: 'T', status: 'open', priority: 'normal', created_at: T0, updated_at: T0, deleted_at: null, goal_id: goalId, tags: ['a', 'b'] }];
    await pullAll(USER);
    expect(await db.tasks.get(id)).toMatchObject({ goalId, tags: ['a', 'b'] });
  });

  it('a pull from a server without the columns keeps this device\'s own link and tags', async () => {
    const id = crypto.randomUUID();
    const goalId = crypto.randomUUID();
    await db.tasks.put(task({ id, goalId, tags: ['keep'], syncStatus: 'synced' }) as any);
    tables.tasks = [{ id, user_id: USER, title: 'T', status: 'open', priority: 'normal', created_at: T0, updated_at: T0, deleted_at: null }];
    await pullAll(USER);
    expect(await db.tasks.get(id)).toMatchObject({ goalId, tags: ['keep'] });
  });

  it('another device clearing the link arrives as unlinked', async () => {
    const id = crypto.randomUUID();
    await db.tasks.put(task({ id, goalId: crypto.randomUUID(), syncStatus: 'synced' }) as any);
    tables.tasks = [{ id, user_id: USER, title: 'T', status: 'open', priority: 'normal', created_at: T0, updated_at: T0, deleted_at: null, goal_id: null, tags: null }];
    await pullAll(USER);
    expect((await db.tasks.get(id))?.goalId ?? null).toBeNull();
  });
});

describe('goal roadmap columns', () => {
  const goal = (over: Record<string, unknown> = {}) => ({
    id: crypto.randomUUID(), title: 'G', goalType: 'task_checklist', targetValue: 1, startDate: '2026-09-01', completed: false,
    syncStatus: 'pending', createdAt: T0, updatedAt: T0, ...over,
  });

  it('a goal outside any roadmap pushes without the columns', async () => {
    const g = goal();
    await db.goals.put(g as any);
    await enqueue('goal', g.id, 'insert', g);
    expect((await pushQueue(USER)).failed).toBe(0);
    expect('roadmap_id' in tables.goals[0]).toBe(false);
    expect(tables.goals[0].goal_type).toBe('task_checklist');
  });

  it('roadmap and position are pushed once set, and null once taken out', async () => {
    const roadmapId = crypto.randomUUID();
    const g = goal({ roadmapId, position: 2 });
    await db.goals.put(g as any);
    await enqueue('goal', g.id, 'update', g);
    await pushQueue(USER);
    expect(tables.goals[0]).toMatchObject({ roadmap_id: roadmapId, position: 2 });
    await enqueue('goal', g.id, 'update', { ...g, roadmapId: null, position: null });
    await pushQueue(USER);
    expect(tables.goals[0]).toMatchObject({ roadmap_id: null, position: null });
  });

  it('a pull from a server without the columns keeps this device\'s roadmap', async () => {
    const roadmapId = crypto.randomUUID();
    const g = goal({ roadmapId, position: 1, syncStatus: 'synced' });
    await db.goals.put(g as any);
    tables.goals = [{ id: g.id, user_id: USER, title: 'G', goal_type: 'task_checklist', target_value: 1, start_date: '2026-09-01', completed: false, created_at: T0, updated_at: T0, deleted_at: null }];
    await pullAll(USER);
    expect(await db.goals.get(g.id)).toMatchObject({ roadmapId, position: 1 });
  });
});

describe('roadmaps', () => {
  it('push, pull and tombstone', async () => {
    const id = crypto.randomUUID();
    const r = { id, title: 'Degree', notes: 'n', syncStatus: 'pending', createdAt: T0, updatedAt: T0 };
    await db.roadmaps.put(r as any);
    await enqueue('roadmap', id, 'insert', r);
    expect((await pushQueue(USER)).failed).toBe(0);
    expect(tables.roadmaps[0]).toMatchObject({ id, title: 'Degree', notes: 'n', user_id: USER });

    await db.roadmaps.clear();
    await pullAll(USER);
    expect(await db.roadmaps.get(id)).toMatchObject({ title: 'Degree', notes: 'n', syncStatus: 'synced' });

    tables.roadmaps[0].deleted_at = '2026-09-02T00:00:00Z';
    await pullAll(USER);
    expect(await db.roadmaps.get(id)).toBeUndefined();
  });
});
