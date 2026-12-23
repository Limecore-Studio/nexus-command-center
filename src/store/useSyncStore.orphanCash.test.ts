import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeClient } from '../test/fakePostgrest';

const h = vi.hoisted(() => ({ client: null as any }));
vi.mock('../lib/supabase', () => ({ get supabase() { return h.client; } }));
vi.mock('../lib/baseCurrencyCloud', () => ({ beforeSync: async () => true }));
vi.mock('../lib/currencyConversionMarker', () => ({ conversionPending: () => false }));
vi.mock('../lib/taskReminders', () => ({ reconcileTaskRemindersIfChanged: async () => true }));
vi.mock('./useSessionStore', () => ({ useSessionStore: { getState: () => ({ user: { id: 'u-1' } }) } }));
const loadable = { getState: () => ({ load: async () => {} }) };
vi.mock('./useFinanceStore', () => ({ useFinanceStore: loadable }));
vi.mock('./useStudiesStore', () => ({ useStudiesStore: loadable }));
vi.mock('./useFitnessStore', () => ({ useFitnessStore: loadable }));
vi.mock('./useGoalsStore', () => ({ useGoalsStore: loadable }));
vi.mock('./useBodyMetricsStore', () => ({ useBodyMetricsStore: loadable }));
vi.mock('./useWorkQualityStore', () => ({ useWorkQualityStore: loadable }));
vi.mock('./useBraindumpStore', () => ({ useBraindumpStore: loadable }));
vi.mock('./useHabitsStore', () => ({ useHabitsStore: loadable }));
vi.mock('./useRoadmapsStore', () => ({ useRoadmapsStore: loadable }));
vi.mock('./useRecurringStore', () => ({
  useRecurringStore: { getState: () => ({ materialize: async () => 0, load: async () => {} }) },
  markFirstSyncDone: () => {},
}));
vi.mock('./useTaskStore', () => ({ useTaskStore: { getState: () => ({ load: async () => {}, tasks: [] }) } }));
vi.stubGlobal('navigator', { onLine: true });
vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { origin: 'http://localhost' } }));
vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));

const { db } = await import('../db/database');
const { useSyncStore } = await import('./useSyncStore');
const { setAdoptionStatus } = await import('../lib/adoptionGate');

const TX = '11111111-1111-4111-8111-111111111111';
const CASH = '22222222-2222-4222-8222-222222222222';
const now = '2026-12-01T10:00:00Z';
const server = () => ({
  transactions: [{ id: TX, user_id: 'u-1', amount: 1000, description: '[transfer] Portfolio deposit', account_id: 'a', date: '2026-12-01', type: 'expense', created_at: now, updated_at: now, deleted_at: null }],
  portfolio_cash_entries: [{ id: CASH, user_id: 'u-1', type: 'deposit', amount: 1000, currency: 'EUR', related_id: TX, account_id: null, date: '2026-12-01', created_at: now, deleted_at: null }],
}) as Record<string, any[]>;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  // The removed repair ran once per device; make sure an old flag can't hide it.
  localStorage.removeItem('nexus.repair.orphanCash.v1');
  setAdoptionStatus?.('u-1' as any, 'clear' as any);
});

async function run(failTx: boolean) {
  const tables = server();
  let failing = failTx;
  h.client = fakeClient(tables, { failWhen: (r) => (failing && r.table === 'transactions' ? { code: '57014', message: 'statement timeout' } : null) });
  await useSyncStore.getState().syncNow();
  failing = false;
  await useSyncStore.getState().pullTables(['tasks']); // a hint from another device
  await useSyncStore.getState().syncNow(); // everything healthy again
  const end = { cash: await db.portfolioCashEntries.count(), tx: await db.transactions.count(), serverDeleted: tables.portfolio_cash_entries.map((r) => r.deleted_at) };
  return end;
}

// v2 (NCC#477): a sync never deletes a portfolio cash entry because the
// transfer it belongs to is not here (yet). The one-time repair that did
// (NCC#454) is removed: absence is not evidence of deletion.
describe('a cash entry whose transfer has not arrived survives every sync (NCC#477)', () => {
  it('control: healthy first sync keeps the deposit', async () => {
    const e = await run(false);
    expect(e.cash).toBe(1);
    expect(e.serverDeleted).toEqual([null]);
  });
  it('transactions fail once, then a tasks hint: the deposit must survive', async () => {
    const e = await run(true);
    expect(e.cash).toBe(1);
    expect(e.serverDeleted).toEqual([null]);
  });

  it('other device: its cash entry is on the server before its transfer (transfer push failed once)', async () => {
    const full = server();
    const tables: Record<string, any[]> = { ...full, transactions: [] };
    h.client = fakeClient(tables);
    await useSyncStore.getState().syncNow(); // clean pull here, no errors
    tables.transactions.push(...full.transactions); // the other device's retry lands
    await useSyncStore.getState().syncNow();
    expect(await db.transactions.count()).toBe(1);
    expect(tables.portfolio_cash_entries[0].deleted_at).toBeNull();
  });
});
