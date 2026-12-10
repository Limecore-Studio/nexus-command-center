import { describe, it, expect, beforeEach, vi } from 'vitest';

// v1.18.1 (NCC#186) — a successful pull re-arms task reminders (only when
// the tasks changed; reconcileTaskRemindersIfChanged decides), and only while
// the sync's own user is still signed in.

const h = vi.hoisted(() => ({
  user: { id: 'u-1' } as { id: string } | null,
  pullErrors: [] as string[],
  reconciles: [] as { tasks: unknown[]; stillCurrent: () => boolean }[],
  onPull: null as null | (() => void),
  pulls: 0,
}));

vi.mock('../lib/cloudSync', () => ({
  fullSync: async () => {
    h.pulls++;
    h.onPull?.();
    return { push: { errors: [] }, pull: { errors: h.pullErrors } };
  },
}));
vi.mock('../db/syncQueue', () => ({ listOwnPending: async () => [] }));
// v1.21 (NCC#248, #266): the currency step before each sync; tested in lib/baseCurrencyCloud.test.ts.
vi.mock('../lib/baseCurrencyCloud', () => ({ beforeSync: async () => true }));
vi.mock('../lib/taskReminders', () => ({
  reconcileTaskRemindersIfChanged: async (tasks: unknown[], stillCurrent: () => boolean) => {
    h.reconciles.push({ tasks, stillCurrent });
    return true;
  },
}));
vi.mock('./useSessionStore', () => ({ useSessionStore: { getState: () => ({ user: h.user }) } }));
const loadable = { getState: () => ({ load: async () => {} }) };
vi.mock('./useFinanceStore', () => ({ useFinanceStore: loadable }));
vi.mock('./useStudiesStore', () => ({ useStudiesStore: loadable }));
vi.mock('./useFitnessStore', () => ({ useFitnessStore: loadable }));
vi.mock('./useGoalsStore', () => ({ useGoalsStore: loadable }));
vi.mock('./useBodyMetricsStore', () => ({ useBodyMetricsStore: loadable }));
vi.mock('./useWorkQualityStore', () => ({ useWorkQualityStore: loadable }));
vi.mock('./useBraindumpStore', () => ({ useBraindumpStore: loadable }));
// v1.18.2 merge: habits reload after every pull too (NCC#138, #171).
vi.mock('./useHabitsStore', () => ({ useHabitsStore: loadable }));
// v1.19 (NCC#202): the sync materialises recurring rules after a pull.
vi.mock('./useRecurringStore', () => ({
  useRecurringStore: { getState: () => ({ materialize: async () => 0 }) },
  markFirstSyncDone: () => {},
}));
const TASKS = [{ id: 't-1' }];
vi.mock('./useTaskStore', () => ({ useTaskStore: { getState: () => ({ load: async () => {}, tasks: TASKS }) } }));

vi.stubGlobal('navigator', { onLine: true });
const { useSyncStore } = await import('./useSyncStore');

// #392: the reconcile loads taskReminders on demand, so it runs just after
// syncNow resolves. Every test settles that import before asserting, so the
// "does not reconcile" cases can't pass merely because the call hadn't
// happened yet.
const settle = async () => {
  await import('../lib/taskReminders');
  await new Promise((r) => setTimeout(r, 0));
};
const { setAdoptionStatus } = await import('../lib/adoptionGate');

beforeEach(() => {
  h.user = { id: 'u-1' };
  h.pullErrors = [];
  h.reconciles = [];
  h.onPull = null;
  h.pulls = 0;
  setAdoptionStatus('u-1', 'clear');
});

describe('task reminders after a pull (NCC#186)', () => {
  it('reconciles with the reloaded tasks, guarded on the same user', async () => {
    await useSyncStore.getState().syncNow();
    await settle();
    expect(h.reconciles).toHaveLength(1);
    expect(h.reconciles[0].tasks).toBe(TASKS);
    expect(h.reconciles[0].stillCurrent()).toBe(true);
    h.user = null; // signed out later: a loop still running stops
    expect(h.reconciles[0].stillCurrent()).toBe(false);
  });

  it('does not reconcile when the user signed out during the sync', async () => {
    h.onPull = () => {
      h.user = null;
    };
    await useSyncStore.getState().syncNow();
    await settle();
    expect(h.reconciles).toHaveLength(0);
  });

  it('does not reconcile after a failed pull', async () => {
    h.pullErrors = ['tasks: boom'];
    await useSyncStore.getState().syncNow();
    await settle();
    expect(h.reconciles).toHaveLength(0);
  });
});

// v1.18.1 — account switch: the adoption choice comes first. Until the account
// has answered "Existing data found", no sync loads the device's rows into the
// stores or arms reminders from them.
describe('before the adoption choice', () => {
  it('does not sync, load or reconcile while the answer is pending or being worked out', async () => {
    setAdoptionStatus('u-1', 'ask');
    await useSyncStore.getState().syncNow();
    await settle();
    setAdoptionStatus('u-1', 'checking');
    await useSyncStore.getState().syncNow();
    await settle();
    // A gate opened for another account does not count for this one.
    setAdoptionStatus('u-other', 'clear');
    await useSyncStore.getState().syncNow();
    await settle();
    expect(h.pulls).toBe(0);
    expect(h.reconciles).toHaveLength(0);
    setAdoptionStatus('u-1', 'clear');
    await useSyncStore.getState().syncNow();
    await settle();
    expect(h.pulls).toBe(1);
    expect(h.reconciles).toHaveLength(1);
  });
});
