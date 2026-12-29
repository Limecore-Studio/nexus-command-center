import { create } from 'zustand';
import { Preferences } from '@capacitor/preferences';
import { db } from '../db/database';
import { Course, CoursePushPayload, Grade, GradeImport, StudySession } from '../types/studies';
import { calculateScaleGPA, courseHasAverage, inferGradeMode, GradeMode } from '../utils/gpa';
import { generateId } from '../utils/uuid';
import { enqueue } from '../db/syncQueue';
import { fetchAccountScale, inferredScale, readCachedAccountScale, type GradeScale } from '../lib/gradeScale';
import { useSessionStore } from './useSessionStore';

const GRADE_MODE_KEY = 'studies.gradeMode';

async function getPref(key: string): Promise<string | null> {
  try {
    const { value } = await Preferences.get({ key });
    return value;
  } catch {
    return localStorage.getItem(key);
  }
}

// Build a Map<subjectId, Grade[]> from a flat grades array. Used by the GPA
// aggregator and by the StudiesOverview UI to show per-subject grade lists.
function indexGradesBySubject(grades: Grade[]): Map<string, Grade[]> {
  const map = new Map<string, Grade[]>();
  for (const g of grades) {
    const arr = map.get(g.subjectId);
    if (arr) arr.push(g);
    else map.set(g.subjectId, [g]);
  }
  return map;
}

// v2.1 (StudyDesk#225) — grades of a course with its own scale say nothing
// about the account's, so the guess leaves them out.
function onAccountScale(grades: Grade[], courses: Course[]): Grade[] {
  const other = new Set(courses.filter((c) => c.gradeScale).map((c) => c.id));
  return grades.filter((g) => !other.has(g.subjectId));
}

// v1.19 (NCC#213) — the GPA fields of the synthetic currentImport, on the
// account's scale (whole report grades when StudyDesk's report rule is on).
function gpaOf(courses: Course[], idx: Map<string, Grade[]>, scale: GradeScale): Pick<GradeImport, 'calculatedGpa' | 'gpaProjection' | 'noGrades'> {
  const { gpa, projection } = calculateScaleGPA(courses, idx, scale);
  // v1.22 (NCC#262): see GradeImport.noGrades.
  // v2 (NCC#457): a course whose every grade has weight 0 has no average
  // either, so it does not count as having grades.
  const noGrades = !courses.some((c) => courseHasAverage(c, idx.get(c.id)));
  return { calculatedGpa: gpa, gpaProjection: projection, noGrades };
}

interface StudiesStore {
  currentImport: GradeImport | null;
  /** Active courses. Archived ones (archived in StudyDesk) stay in Dexie and
   *  ride the sync, but are left out here and so out of the GPA. v1.19
   *  (NCC#181): NCC has no screen that lists courses, so the unused
   *  archivedCourses list and restoreCourse were removed. */
  courses: Course[];
  grades: Grade[];
  previousGpa: number | null;
  gradeMode: GradeMode;
  /** v1.18.2 — the scale the GPA is shown on: StudyDesk's, from the account,
   *  or NCC's guess when the account has none. `gradeMode` is its mode. */
  gradeScale: GradeScale;
  loading: boolean;

  // v2-B
  studySessions: StudySession[];

  load: () => Promise<void>;
  /** v1.18.2 — re-read StudyDesk's scale from the account; recompute on change. */
  refreshGradeScale: () => Promise<void>;

  addCourse: (c: Omit<Course, 'id' | 'createdAt' | 'importId'>) => Promise<void>;
  updateCourse: (id: string, patch: Partial<Course>) => Promise<void>;


}

async function ensureManualImport(): Promise<GradeImport> {
  const imports = await db.gradeImports.orderBy('importedAt').reverse().toArray();
  const existing = imports.find((i) => i.source === 'manual');
  if (existing) return existing;
  const imp: GradeImport = {
    id: generateId(),
    importedAt: new Date().toISOString(),
    source: 'manual',
    calculatedGpa: 0,
    courses: [],
  };
  await db.gradeImports.add(imp);
  return imp;
}

// v1.18.1 (NCC#180) — queue a course edit. The push sends `archived_at` only
// for an item marked as an archive change (`archiveEditedAt`); a plain edit no
// longer carries it, so a copy that has not seen StudyDesk's latest archive or
// restore cannot put the stale state back. One queue item per edit; the push
// writes its content and its archive change separately (see pushCourse).
async function enqueueCourseEdit(existing: Course, updated: Course): Promise<void> {
  if ((existing.archivedAt ?? null) === (updated.archivedAt ?? null)) {
    await enqueue('course', updated.id, 'update', updated);
    return;
  }
  const contentOf = (c: Course) => JSON.stringify({ ...c, archivedAt: undefined });
  const payload: CoursePushPayload = {
    ...updated,
    archiveEditedAt: new Date().toISOString(),
    archiveOnly: contentOf(existing) === contentOf(updated),
  };
  await enqueue('course', updated.id, 'update', payload);
}

export const useStudiesStore = create<StudiesStore>((set, get) => ({
  currentImport: null,
  courses: [],
  grades: [],
  previousGpa: null,
  gradeMode: 'us',
  gradeScale: inferredScale('us'),
  loading: false,
  studySessions: [],

  async load() {
    set({ loading: true });
    const stored = await getPref(GRADE_MODE_KEY);
    // Load ALL courses + grades regardless of importId. The importId field is
    // a vestigial artifact from the old CSV-import path; cloud-synced subjects
    // from StudyDesk arrive stamped 'cloud' and would otherwise be invisible
    // to the UI. There is now a single working set of courses + grades —
    // origin (cloud / manual / legacy CSV) no longer matters for display.
    const [imports, allCoursesIncludingArchived, allGrades, studySessions] = await Promise.all([
      db.gradeImports.orderBy('importedAt').reverse().toArray(),
      db.courses.toArray(),
      db.grades.toArray(),
      db.studySessions.orderBy('startedAt').reverse().toArray(),
    ]);
    // v1.2 — exclude archived courses from the live working set. Archived
    // rows continue to ride the realtime channel and re-hydrate correctly
    // when StudyDesk restores them.
    // An explicit choice wins; otherwise read the scale off the data. Defaulting
    // blindly to 'us' put IB grades (1–7) through the percentage table, which
    // floors everything under 60 — so synced StudyDesk grades rendered as
    // GPA 0.00. See inferGradeMode.
    const fallbackMode: GradeMode =
      stored === 'ib' || stored === 'us' ? stored : inferGradeMode(onAccountScale(allGrades, allCoursesIncludingArchived));
    // v1.18.2 — StudyDesk's scale, as last read for this account, wins over
    // both. The fresh read follows below, without holding up the first paint.
    const cachedScale = await readCachedAccountScale(useSessionStore.getState().user?.id ?? null);
    const gradeScale = cachedScale ?? inferredScale(fallbackMode);
    const gradeMode: GradeMode = gradeScale.mode;
    const allCourses = allCoursesIncludingArchived.filter((c) => !c.archivedAt);
    const previous = imports[1] ?? null;
    const idx = indexGradesBySubject(allGrades);

    // Synthesize a single in-memory currentImport so the UI (which consumes
    // currentImport.calculatedGpa) gets a live aggregate even when there are
    // zero gradeImport rows. Not persisted — recomputed on every load() and
    // on every mutation.
    const synthCurrentImport: GradeImport = {
      id: 'cloud',
      importedAt: new Date().toISOString(),
      source: 'manual',
      ...gpaOf(allCourses, idx, gradeScale),
      courses: allCourses,
    };
    set({
      currentImport: synthCurrentImport,
      courses: allCourses,
      grades: allGrades,
      previousGpa: previous ? previous.calculatedGpa : null,
      gradeMode,
      gradeScale,
      studySessions,
      loading: false,
    });
    void get().refreshGradeScale();
  },

  async refreshGradeScale() {
    const userId = useSessionStore.getState().user?.id ?? null;
    const fetched = await fetchAccountScale(userId);
    if (fetched === undefined) return;   // offline: keep the cached scale
    if ((useSessionStore.getState().user?.id ?? null) !== userId) return;   // account changed meanwhile
    let next = fetched;
    if (!next) {
      const stored = await getPref(GRADE_MODE_KEY);
      next = inferredScale(stored === 'ib' || stored === 'us' ? stored : inferGradeMode(onAccountScale(get().grades, get().courses)));
    }
    if (JSON.stringify(next) === JSON.stringify(get().gradeScale)) return;
    set({ gradeScale: next, gradeMode: next.mode });
    const imp = get().currentImport;
    if (imp) {
      const idx = indexGradesBySubject(get().grades);
      set({ currentImport: { ...imp, ...gpaOf(get().courses, idx, next) } });
    }
  },

  async addCourse(c) {
    const imp = await ensureManualImport();
    const course: Course = {
      ...c,
      id: generateId(),
      importId: imp.id,
      createdAt: new Date().toISOString(),
    };
    await db.courses.add(course);
    await enqueue('course', course.id, 'insert', course);
    const nextCourses = [...get().courses, course];
    const idx = indexGradesBySubject(get().grades);
    const cur = get().currentImport;
    set({
      courses: nextCourses,
      currentImport: cur
        ? { ...cur, courses: nextCourses, ...gpaOf(nextCourses, idx, get().gradeScale) }
        : cur,
    });
  },

  async updateCourse(id, patch) {
    const existing = await db.courses.get(id);
    if (!existing) return;
    const updated = { ...existing, ...patch, id };
    await db.courses.put(updated);
    await enqueueCourseEdit(existing, updated);
    const nextCourses = get().courses.map((c) => (c.id === id ? updated : c));
    const idx = indexGradesBySubject(get().grades);
    const cur = get().currentImport;
    set({
      courses: nextCourses,
      currentImport: cur
        ? { ...cur, courses: nextCourses, ...gpaOf(nextCourses, idx, get().gradeScale) }
        : cur,
    });
  },

}));

// Re-export the indexing helper so UI screens can build per-subject views
// without re-implementing the grouping logic.
export { indexGradesBySubject };
