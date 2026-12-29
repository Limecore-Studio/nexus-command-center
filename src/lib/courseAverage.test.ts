import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeClient } from '../test/fakePostgrest';
import { cleanKind, cleanKindWeights, gradeByKind, averagePairs, courseAverage, gradeWeight, countedGrades, KIND_IDS, cleanTermWeights, gradesByTerm } from './courseAverage';
import { calculateGPA, calculateScaleGPA, courseHasAverage } from '../utils/gpa';
import { subjectReport, DE15_REPORT } from './reportGrade';
import type { Course, Grade } from '../types/studies';

const holder = vi.hoisted(() => ({ client: null as any }));
vi.mock('./supabase', () => ({
  get supabase() {
    return holder.client;
  },
}));
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} });
const { hydrateStudiesTables } = await import('./cloudSyncHydrate');
const { db } = await import('../db/database');
const { pushQueue } = await import('./cloudSync');
const { enqueue } = await import('../db/syncQueue');

// NCC#457 — the same cases as StudyDesk's src/lib/courseAverage.test.js
// (feature/grade-kinds, StudyDesk#412), so both apps show the same course
// average for the same grades. Fixtures and expected numbers are copied.

const g = (grade: number, kind: string | null, weight = 1, extra: Record<string, unknown> = {}) => ({ id: `${grade}${kind}`, subjectId: 'c', grade, weight, kind, ...extra });

describe('cleanKind / cleanKindWeights', () => {
  it('keeps well-formed ids only', () => {
    expect(cleanKind('exam')).toBe('exam');
    expect(cleanKind('Exam')).toBeNull();
    expect(cleanKind('')).toBeNull();
    expect(cleanKind(5)).toBeNull();
    expect(KIND_IDS).toContain('other');
  });
  it('drops bad entries one by one, keeps zeros, and is null when nothing is left', () => {
    expect(cleanKindWeights({ exam: 60, test: '30', oral: -1, 'Bad Id': 5, x: 'abc' })).toEqual({ exam: 60, test: 30 });
    expect(cleanKindWeights({ exam: 0 })).toEqual({ exam: 0 });
    expect(cleanKindWeights({ exam: -1 })).toBeNull();
    expect(cleanKindWeights(null)).toBeNull();
    expect(cleanKindWeights([1, 2])).toBeNull();
    expect(cleanKindWeights({ exam: 99999 })!.exam).toBe(1000);
  });
});

describe('gradeByKind', () => {
  const W = { exam: 60, test: 30, oral: 10 };

  it("weights each kind's mean by the kind weight (30% + 60% + 10%)", () => {
    const r = gradeByKind([g(8, 'exam'), g(10, 'exam'), g(6, 'test'), g(10, 'oral')], W);
    expect(r.used).toBe(true);
    expect(r.value).toBeCloseTo(8.2, 10);
    expect(r.byKind.map((k) => [k.kind, Math.round(k.share * 100)])).toEqual([['exam', 60], ['test', 30], ['oral', 10]]);
  });
  it("the grade rows' own weights still count within a kind", () => {
    expect(gradeByKind([g(10, 'exam', 3), g(4, 'exam', 1)], { exam: 1 }).value).toBeCloseTo(8.5, 10);
  });
  it('a kind with no grades yet shares its weight out instead of counting zero', () => {
    expect(gradeByKind([g(8, 'exam'), g(6, 'test')], W).value).toBeCloseTo((8 * 60 + 6 * 30) / 90, 10);
  });
  it('proportions only: 60/30/10 equals 6/3/1', () => {
    const grades = [g(8, 'exam'), g(6, 'test'), g(10, 'oral')];
    expect(gradeByKind(grades, W).value).toBeCloseTo(gradeByKind(grades, { exam: 6, test: 3, oral: 1 }).value!, 10);
  });
  it('grades with no counted kind are left out and counted as such', () => {
    const r = gradeByKind([g(8, 'exam'), g(2, null), g(3, 'homework'), g(1, 'exam', 1, { deletedAt: 'x' })], W);
    expect(r.value).toBe(8);
    expect(r.noKind).toBe(2);
  });
  it('with no counted grade at all, it is not used (the caller falls back)', () => {
    expect(gradeByKind([g(8, null)], W)).toMatchObject({ used: false, value: null, noKind: 1 });
    expect(gradeByKind([g(8, 'exam')], null).used).toBe(false);
  });
});

describe('the course grade', () => {
  const grades = [g(8, 'exam'), g(10, 'exam'), g(6, 'test'), g(10, 'oral')];

  it('is unchanged without kind weights', () => {
    expect(courseAverage(grades)).toBeCloseTo((8 + 10 + 6 + 10) / 4, 10);
    expect(courseAverage(grades, null)).toBeCloseTo(8.5, 10);
  });
  it('follows the weights when set, and falls back when no grade has a counted kind', () => {
    expect(courseAverage(grades, { exam: 60, test: 30, oral: 10 })).toBeCloseTo(8.2, 10);
    expect(courseAverage([g(8, null), g(6, null)], { exam: 1 })).toBeCloseTo(7, 10);
  });
  it('feeds the report-card method one pair per kind', () => {
    expect(averagePairs([g(15, 'exam'), g(3, 'test')], { exam: 1, test: 1 })).toEqual([[15, 1], [3, 1]]);
    expect(averagePairs([g(15, null)], { exam: 1 })).toEqual([[15, 1]]); // no counted kind: the plain pairs
    const three = [g(15, 'exam'), g(15, 'exam'), g(3, 'test')];
    expect(subjectReport(three, DE15_REPORT)!.value).toBeCloseTo(7 / 3, 10); // two 1s and a 5
    expect(subjectReport(three, DE15_REPORT, { exam: 1, test: 1 })!.value).toBe(3); // a 1 and a 5
  });
});

// The owner's example (2026-12-19): a word test that does not count, an essay
// worth 10%, and the rest. In percent entry, 0% and 10% mean exactly that.
describe('grades that do not count, and grades that count a little', () => {
  const wordTest = { id: 'w', grade: 1, weight: 0, kind: 'test' };
  const essay = { id: 'e', grade: 10, weight: 0.1, kind: 'project' };
  const exam = { id: 'x', grade: 6, weight: 0.5, kind: 'exam' };
  const tests = { id: 't', grade: 8, weight: 0.4, kind: 'test' };
  const all = [wordTest, essay, exam, tests];

  it('without kind weights: the 0% word test is left out, the 10% essay counts at 10%', () => {
    expect(courseAverage(all)).toBeCloseTo(7.2, 10);
    expect(courseAverage([essay, exam, tests])).toBeCloseTo(7.2, 10);
  });
  it('with kind weights: the 0% word test is still left out, and not reported as "no kind"', () => {
    const kw = { exam: 50, test: 40, project: 10 };
    expect(courseAverage(all, kw)).toBeCloseTo(0.5 * 6 + 0.4 * 8 + 0.1 * 10, 10);
    const r = gradeByKind(all, kw);
    expect(r.zeroWeight).toBe(1);
    expect(r.noKind).toBe(0);
    expect(r.byKind.find((k) => k.kind === 'test')!.count).toBe(1);
  });
  it('a kind whose only grades have weight 0 shares its weight out like a kind with no grades', () => {
    expect(courseAverage([wordTest, exam], { exam: 50, test: 50 })).toBe(6);
  });
  it('every shape agrees: report-card method too', () => {
    const withWord = subjectReport([{ grade: 15, weight: 1 }, { grade: 3, weight: 0 }], DE15_REPORT);
    const without = subjectReport([{ grade: 15, weight: 1 }], DE15_REPORT);
    expect(withWord!.value).toBe(without!.value);
  });
  it('weight rules: missing is 1, zero and negative do not count, text numbers are read', () => {
    expect(gradeWeight({})).toBe(1);
    expect(gradeWeight({ weight: null })).toBe(1);
    expect(gradeWeight({ weight: '' })).toBe(1);
    expect(gradeWeight({ weight: 'abc' })).toBe(1);
    expect(gradeWeight({ weight: 0 })).toBe(0);
    expect(gradeWeight({ weight: -2 })).toBe(0);
    expect(gradeWeight({ weight: '0.1' })).toBeCloseTo(0.1, 10);
    expect(courseAverage([{ grade: 4, weight: 0 }, { grade: 6, weight: 0 }])).toBeNull();
    expect(courseAverage([])).toBeNull();
    expect(courseAverage([{ value: 4 }, { value: 8, weight: 3 }])).toBeCloseTo(7, 10);
    expect(countedGrades([{ grade: 4, weight: 0 }, { grade: 6 }]).map((c) => c.value)).toEqual([6]);
  });
});

// Through NCC's own GPA, as StudyDesk's overallAverage / subjectEffectiveGrade.
describe('the same rules reach the GPA', () => {
  const grade = (id: string, value: number, weight: number | undefined, kind?: string | null): Grade =>
    ({ id, subjectId: 'c', grade: value, weight: weight as number, kind, syncStatus: 'synced', createdAt: '', updatedAt: '' });
  const course = (o: Partial<Course> = {}): Course => ({ id: 'c', importId: 'cloud', name: 'C', credits: 1, createdAt: '', ...o });

  it('a 0-weight grade is ignored, a 10% grade counts at 10%', () => {
    const base = [grade('a', 6, 0.5), grade('b', 10, 0.1)];
    const withWord = calculateGPA([course()], new Map([['c', [...base, grade('w', 1, 0)]]]), 'ib');
    const without = calculateGPA([course()], new Map([['c', base]]), 'ib');
    expect(withWord).toBe(without);
    expect(without).toBeCloseTo((6 * 0.5 + 10 * 0.1) / 0.6, 2);
  });
  it('a course weighted by kind: (10 + 2) / 2, not (10 + 2 + 2) / 3', () => {
    const grades = [grade('a', 10, 1, 'exam'), grade('b', 2, 1, 'test'), grade('c2', 2, 1, 'test')];
    const kinds = calculateGPA([course({ kindWeights: { exam: 1, test: 1 } })], new Map([['c', grades]]), 'ib');
    const plain = calculateGPA([course()], new Map([['c', grades]]), 'ib');
    expect(kinds).toBe(6);
    expect(plain).toBeCloseTo(4.67, 2);
  });
  it('a course whose every grade has weight 0 has no average and is skipped', () => {
    const onlyZero = [grade('a', 4, 0), grade('b', 6, 0)];
    expect(courseHasAverage(course(), onlyZero)).toBe(false);
    expect(courseHasAverage(course(), [grade('a', 4, undefined)])).toBe(true); // missing weight = 1
    const other = course({ id: 'd' });
    const gpa = calculateGPA([course(), other], new Map([['c', onlyZero], ['d', [grade('x', 7, 1)]]]), 'ib');
    expect(gpa).toBe(7);
  });
  it('the report-card rule uses the course kind weights too', () => {
    const grades = [grade('a', 15, 1, 'exam'), grade('b', 15, 1, 'exam'), grade('c2', 3, 1, 'test')];
    const scale = { mode: 'custom' as const, report: DE15_REPORT };
    const plain = calculateScaleGPA([course()], new Map([['c', grades]]), scale);
    const byKind = calculateScaleGPA([course({ kindWeights: { exam: 1, test: 1 } })], new Map([['c', grades]]), scale);
    expect(plain.gpa).toBeLessThan(byKind.gpa); // 2.33 -> 2 (better) vs 3
  });
});

// StudyDesk#430 — the same cases as StudyDesk's courseAverage.test.js.
describe('a kind listed with weight 0 never counts (StudyDesk#430)', () => {
  const t = (grade: number, kind: string | null, weight = 1) => ({ id: `${grade}${kind}`, grade, kind, weight });
  const W = { exam: 100, test: 0 };

  it('a course with only such grades has no average', () => {
    expect(courseAverage([t(4, 'test'), t(6, 'test')], W)).toBeNull();
    expect(gradeByKind([t(4, 'test'), t(6, 'test')], W)).toMatchObject({ used: false, value: null, noKind: 2 });
    expect(averagePairs([t(4, 'test'), t(6, 'test')], W)).toBeNull();
  });
  it('every kind set to 0 counts none of them', () => {
    expect(courseAverage([t(2, 'exam'), t(6, 'test')], { exam: 0, test: 0 })).toBeNull();
  });
  it('the fallback keeps only grades with no kind or an unlisted kind', () => {
    expect(courseAverage([t(4, 'test'), t(8, null)], W)).toBe(8);
    expect(courseAverage([t(4, 'test'), t(8, 'oral'), t(6, null)], W)).toBe(7);
  });
  it('once a weighted kind has a grade, only weighted kinds count (unchanged)', () => {
    expect(courseAverage([t(4, 'test'), t(8, null), t(9, 'oral'), t(6, 'exam')], W)).toBe(6);
  });
  it('a report grade follows the same rule', () => {
    expect(subjectReport([t(4, 'test')], DE15_REPORT, W)).toBeNull();
    expect(subjectReport([t(4, 'test'), t(12, null)], DE15_REPORT, W)!.fine).toBe(12);
  });
  it('the course has no average in the GPA either', () => {
    const course = { id: 'c', importId: 'cloud', name: 'C', credits: 1, createdAt: '', kindWeights: W } as Course;
    expect(courseHasAverage(course, [t(4, 'test') as unknown as Grade])).toBe(false);
  });
});

describe('hydration reads kind and kind_weights, and tolerates their absence', () => {
  const SUBJECT = '11111111-1111-4111-8111-111111111111';
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it('keeps well-formed kinds and weights, drops junk, reads absent columns as none', async () => {
    holder.client = fakeClient({
      subjects: [
        { id: SUBJECT, user_id: 'u', name: 'Maths', credits: 1, created_at: '', kind_weights: { exam: 6, test: 4, 'Bad Id': 9 }, term_weights: [{ id: 't', name: 'T', from: '2026-09-01', weight: 2 }, { from: 'x' }], grade_scale: { min: 0, max: 20, passMark: 10 } },
        { id: '22222222-2222-4222-8222-222222222222', user_id: 'u', name: 'Old server', credits: 1, created_at: '' },
      ],
      grades: [
        { id: '33333333-3333-4333-8333-333333333333', user_id: 'u', subject_id: SUBJECT, grade: 8, weight: 1, kind: 'exam', created_at: '', updated_at: '' },
        { id: '44444444-4444-4444-8444-444444444444', user_id: 'u', subject_id: SUBJECT, grade: 7, weight: 1, kind: 'Nope', created_at: '', updated_at: '' },
        { id: '55555555-5555-4555-8555-555555555555', user_id: 'u', subject_id: SUBJECT, grade: 6, weight: 1, created_at: '', updated_at: '' },
      ],
    });
    const r = await hydrateStudiesTables('u');
    expect(r.errors).toEqual([]);
    const courses = await db.courses.toArray();
    expect(courses.find((c) => c.name === 'Maths')!.kindWeights).toEqual({ exam: 6, test: 4 });
    expect(courses.find((c) => c.name === 'Old server')!.kindWeights).toBeNull();
    expect(courses.find((c) => c.name === 'Maths')).toMatchObject({ termWeights: [{ id: 't', name: 'T', from: '2026-09-01', weight: 2 }], gradeScale: { min: 0, max: 20, passMark: 10 } });
    expect(courses.find((c) => c.name === 'Old server')).toMatchObject({ termWeights: null, gradeScale: null });
    const kinds = (await db.grades.toArray()).map((x) => x.kind ?? null).sort((a, b) => String(a).localeCompare(String(b)));
    expect(kinds).toEqual(['exam', null, null]);
  });

  it('never writes them back: a course and a grade pushed from NCC carry neither column', async () => {
    const writes: { table: string; row: any }[] = [];
    const base = fakeClient({});
    holder.client = {
      ...base,
      from(table: string) {
        const q = (base as any).from(table);
        const upsert = q.upsert?.bind(q);
        q.upsert = (row: any, ...rest: any[]) => {
          writes.push({ table, row });
          return upsert ? upsert(row, ...rest) : Promise.resolve({ error: null });
        };
        return q;
      },
    };
    const course = { id: SUBJECT, importId: 'x', name: 'M', credits: 1, kindWeights: { exam: 1 }, termWeights: [{ id: 't', name: 'T', from: '2026-09-01', weight: 1 }], gradeScale: { min: 0, max: 20 }, createdAt: '' };
    const grade = { id: '33333333-3333-4333-8333-333333333333', subjectId: SUBJECT, grade: 8, weight: 1, kind: 'exam', syncStatus: 'pending', createdAt: '', updatedAt: '' };
    await db.courses.put(course as any);
    await db.grades.put(grade as any);
    await enqueue('course', SUBJECT, 'update', course);
    await enqueue('grade', grade.id, 'update', grade);
    await pushQueue('u');
    const sent = writes.filter((w) => w.table === 'subjects' || w.table === 'grades');
    expect(sent.length).toBeGreaterThan(0);
    for (const w of sent) {
      expect(w.row).not.toHaveProperty('kind');
      expect(w.row).not.toHaveProperty('kind_weights');
      expect(w.row).not.toHaveProperty('term_weights');
      expect(w.row).not.toHaveProperty('grade_scale');
    }
  });
});

// StudyDesk#261 — rule 6. StudyDesk's cases, copied.
describe('term weights (#261)', () => {
  const T = (weights: number[]) => ['2026-09-01', '2027-01-07', '2027-04-01'].map((from, i) => ({ id: `t${i + 1}`, name: `T${i + 1}`, from, weight: weights[i] }));
  const on = (grade: number, date?: string, kind: string | null = null, weight = 1) => ({ id: `${grade}@${date}`, grade, date, kind, weight });
  const YEAR = [on(10, '2026-10-01'), on(14, '2026-11-01'), on(16, '2027-02-01'), on(8, '2027-05-01')];

  it('averages each term and then combines them, equally or by weight', () => {
    expect(courseAverage(YEAR, null, T([1, 1, 1]))).toBe(12); // (12 + 16 + 8) / 3
    expect(courseAverage(YEAR, null, T([1, 1, 2]))).toBe(11);
    expect(courseAverage(YEAR)).toBe(12); // (10 + 14 + 16 + 8) / 4
    expect(courseAverage([...YEAR, on(20, '2026-12-01')], null, T([1, 1, 1]))).toBeCloseTo((44 / 3 + 16 + 8) / 3, 12);
  });
  it('the request: 30 / 60 / 10 inside each trimester, then the trimesters together', () => {
    const W = { homework: 30, exam: 60, oral: 10 };
    const t1 = [on(10, '2026-10-01', 'homework'), on(15, '2026-11-01', 'exam'), on(20, '2026-12-01', 'oral')];
    const t2 = [on(12, '2027-02-01', 'exam')];
    expect(courseAverage(t1, W, T([1, 1, 1]))).toBe(14);
    expect(courseAverage([...t1, ...t2], W, T([1, 1, 1]))).toBe(13);
  });
  it('leaves out a term with nothing in it yet, and never counts a term set to 0', () => {
    expect(courseAverage(YEAR.slice(0, 3), null, T([1, 1, 1]))).toBe(14);
    expect(courseAverage(YEAR, null, T([1, 1, 0]))).toBe(14);
    expect(courseAverage(YEAR.slice(3), null, T([1, 1, 0]))).toBeNull();
  });
  it('a grade goes to the last term that had started; before the first, or undated, to the first', () => {
    const edge = [on(1, '2026-08-01'), on(2, undefined), on(3, '2027-01-06'), on(4, '2027-01-07'), on(5, '2028-01-01')];
    expect(gradesByTerm(edge, T([1, 1, 1])).map((x) => x.grades.map((g) => g.grade))).toEqual([[1, 2, 3], [4], [5]]);
  });
  it('sorts and cleans what is stored, and is off without a weight above 0', () => {
    const [a, b] = T([1, 2, 3]);
    expect(cleanTermWeights([b, { ...a, weight: '1' }, { id: 'x', from: 'soon', weight: 1 }, { ...a, weight: -1 }, null])).toEqual([a, b]);
    expect(cleanTermWeights(T([0, 0, 0]))).toBeNull();
    expect(cleanTermWeights({ a: 1 })).toBeNull();
    expect(courseAverage(YEAR, null, T([0, 0, 0]))).toBe(12);
  });
  it('a report grade is worked out per term, not rounded in between', () => {
    const g15 = [on(13, '2026-10-01'), on(12, '2026-11-01'), on(9, '2027-02-01')]; // 1, 2 | 3
    const r = subjectReport(g15, DE15_REPORT, null, T([1, 1, 1]));
    expect(r).toMatchObject({ fine: 10.75, value: 2.25, whole: 2 });
    expect(subjectReport(g15, { ...DE15_REPORT, method: 'averageThenConvert' }, null, T([1, 1, 1]))).toMatchObject({ fine: 10.75, whole: 2 });
    expect(subjectReport(g15, DE15_REPORT, null, null)).toMatchObject({ value: 2 });
  });
});
