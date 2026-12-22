// The Today card reads StudyDesk's rows again on return to the app and when the
// network comes back, and names a session of an archived course.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { createElement } from 'react';
import { fire, installMiniDom, render, settle } from '../test/miniDom';

const reads = vi.hoisted(() => ({ n: 0 }));
vi.mock('../lib/studyDeadlines', () => ({ fetchStudyDeadlines: async () => (reads.n++, []) }));
vi.mock('../lib/studyBreaks', () => ({ fetchStudyBreaks: async () => [], studyDeskBreakFor: () => null }));
vi.mock('../lib/studySchedule', () => ({
  fetchStudySchedule: async () => ({ planned: [], terms: [], entries: [] }),
  resolveWeekStart: () => 1,
  NO_SCHEDULE: { planned: [], terms: [], entries: [] },
}));
const store = (state: object) => (pick: (s: object) => unknown) => pick(state);
const none: never[] = [];
const session = { id: 's', subjectId: 'c', startedAt: new Date().toISOString(), durationMinutes: 30 };
vi.mock('../store/useTaskStore', () => ({ useTaskStore: store({ tasks: none }) }));
vi.mock('../store/useHabitsStore', () => ({ useHabitsStore: store({ habits: none, completions: none }) }));
vi.mock('../store/useStudiesStore', () => ({ useStudiesStore: store({ studySessions: [session], courses: none }) }));
vi.mock('../store/useFitnessStore', () => ({ useFitnessStore: store({ sessions: none }) }));
vi.mock('../store/useSessionStore', () => ({ useSessionStore: store({ user: { id: 'u' } }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));

beforeAll(installMiniDom);
beforeEach(() => {
  reads.n = 0;
});

async function card() {
  const { default: TodayTimelineCard } = await import('./TodayTimelineCard');
  return render(createElement(TodayTimelineCard));
}

describe('Today card', () => {
  it('reads again on return and when back online, but not while offline', async () => {
    const view = await card();
    expect(reads.n).toBe(1);
    fire('visibilitychange');
    await settle();
    expect(reads.n).toBe(2);
    fire('online');
    await settle();
    expect(reads.n).toBe(3);
    vi.stubGlobal('navigator', { onLine: false, language: 'en' });
    fire('visibilitychange');
    await settle();
    expect(reads.n).toBe(3);
    vi.unstubAllGlobals();
    installMiniDom();
    await view.unmount();
  });

  it('names a session of an archived course', async () => {
    const { db } = await import('../db/database');
    await db.courses.put({ id: 'c', name: 'Algebra', archivedAt: '2026-01-01T00:00:00.000Z' } as never);
    const view = await card();
    await settle();
    expect(view.box.textContent).toContain('Algebra');
    await view.unmount();
  });
});
