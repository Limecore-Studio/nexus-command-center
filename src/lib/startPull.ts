// What a signed-in start fetches before the full sync, all at the same time
// (NCC#594). One after another, each step added its own wait on a slow
// connection, and tasks and money waited for all of them. Loaded on first use:
// it runs after the first frame.
import { useStudiesStore } from '../store/useStudiesStore';
import { useHabitsStore } from '../store/useHabitsStore';
import { useBodyMetricsStore } from '../store/useBodyMetricsStore';
import { useWorkQualityStore } from '../store/useWorkQualityStore';
import { useBraindumpStore } from '../store/useBraindumpStore';
import { useFinanceStore } from '../store/useFinanceStore';
import {
  hydrateBodyMetricsFromCloud,
  hydrateBraindumpFromCloud,
  hydrateHabitsFromCloud,
  hydrateStudiesFromCloud,
  hydrateWorkQualityFromCloud,
} from './cloudSync';

interface Step {
  name: string;
  /** What the full sync may leave out when this came in without an error. */
  tables: string[];
  fetch: (userId: string) => Promise<{ errors: string[] }>;
  /** Shows the rows just written to this device. */
  load: () => Promise<void>;
}

const STEPS: Step[] = [
  { name: 'studies', tables: ['subjects', 'grades', 'study_sessions'], fetch: hydrateStudiesFromCloud, load: () => useStudiesStore.getState().load() },
  { name: 'habits', tables: ['habits', 'habit_completions'], fetch: hydrateHabitsFromCloud, load: () => useHabitsStore.getState().load() },
  { name: 'body metrics', tables: ['body_metrics'], fetch: hydrateBodyMetricsFromCloud, load: () => useBodyMetricsStore.getState().load() },
  { name: 'work ratings', tables: ['work_quality_logs'], fetch: hydrateWorkQualityFromCloud, load: () => useWorkQualityStore.getState().load() },
  { name: 'braindump', tables: ['braindump_entries'], fetch: hydrateBraindumpFromCloud, load: () => useBraindumpStore.getState().load() },
];

/** Resolves once every fetch has settled, with the tables that came in cleanly.
 *  Never rejects: one that fails is left for the full sync, and holds up
 *  nothing else. */
export async function startPull(userId: string): Promise<string[]> {
  const pulled: string[] = [];
  // From this device only. The Life tab counts Finance from the budgets, and
  // would read "Not counted yet" until the full sync has pulled.
  const finance = useFinanceStore.getState().load()
    .catch((e) => console.warn('[app-init] finance load threw:', e));
  await Promise.all(
    STEPS.map(async ({ name, tables, fetch, load }) => {
      try {
        const { errors } = await fetch(userId);
        if (errors.length === 0) pulled.push(...tables);
        else console.warn(`[app-init] ${name} hydration errors:`, errors);
        await load();
      } catch (e) {
        console.warn(`[app-init] ${name} hydration threw:`, e);
      }
    }),
  );
  await finance;
  return pulled;
}
