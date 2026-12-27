// v2.1 — courses on different grade scales in one average: a port of
// StudyDesk's src/lib/courseScale.js (StudyDesk#225), with the same tests.
//
// A course may have its own scale (`subjects.grade_scale`, the shape of the
// custom scale in `user_preferences.grade_scale`); without one it uses the
// account's. Its own average is worked out on its own scale, and only the
// overall GPA converts it to the account's:
//
//   the worst grade becomes the worst, the pass mark the pass mark, the best
//   the best, and everything between is spread evenly.
//
// A scale whose pass mark is one of its ends has no middle, so there the
// percentage of the range is used. A grade outside its scale counts as the
// nearest end. NCC only reads the column, never writes it.

import { courseAverage } from './courseAverage';
import { parseAccountScale, type GradeScale } from './gradeScale';
import { subjectReport, type SubjectReport } from './reportGrade';
import type { Course, Grade } from '../types/studies';

export type Bounds = Pick<GradeScale, 'min' | 'max' | 'passMark' | 'direction'>;

/** US grades are entered as percentages; GradeScale's 0-4 is only how their
 *  average is shown. */
const US_PERCENT: Bounds = { min: 0, max: 100, passMark: 60, direction: 'up' };

/** A course's own scale as stored, or null when it uses the account's. */
export function cleanCourseScale(raw: unknown): Record<string, unknown> | null {
  const r = raw as Record<string, unknown> | null | undefined;
  return r && Number.isFinite(r.min) && Number.isFinite(r.max) ? r : null;
}

/** The scale a course's own grade is shown on (its report grades, when its
 *  scale turns points into them), or null when it uses the account's. */
export function courseScale(course: Pick<Course, 'gradeScale'>): GradeScale | null {
  const raw = cleanCourseScale(course.gradeScale);
  return raw && parseAccountScale({ mode: 'custom', custom: raw });
}

/** `value` on scale `from`, as the matching value on scale `to`. */
export function convertGrade(value: number, from: Bounds, to: Bounds): number {
  if (from.min === to.min && from.max === to.max && from.passMark === to.passMark && from.direction === to.direction) return value;
  const ends = (s: Bounds) => (s.direction === 'down' ? [s.max, s.min] : [s.min, s.max]);
  const v = Math.min(from.max, Math.max(from.min, value));
  const [w0, b0] = ends(from);
  const [w1, b1] = ends(to);
  const middle = from.passMark !== w0 && from.passMark !== b0 && to.passMark !== w1 && to.passMark !== b1;
  if (!middle) return w1 + ((v - w0) / (b0 - w0)) * (b1 - w1);
  const passed = (v - from.passMark) / (b0 - from.passMark);
  if (passed >= 0) return to.passMark + passed * (b1 - to.passMark);
  return w1 + ((v - w0) / (from.passMark - w0)) * (to.passMark - w1);
}

/** The grade of a course on its OWN scale, converted to the account's
 *  (percent when that is US): `{ value, between }`, or null when nothing
 *  counts. `between`: it is between two report grades. */
export function convertedGrade(
  course: Course, grades: Grade[], own: GradeScale, account: Pick<GradeScale, 'mode'> & Partial<Bounds>,
): { value: number; between: boolean } | null {
  const report: SubjectReport | null = own.report ? subjectReport(grades, own.report, course.kindWeights, course.termWeights) : null;
  const value = own.report ? report && (report.whole ?? report.value) : courseAverage(grades, course.kindWeights, course.termWeights);
  if (value === null) return null;
  return { value: convertGrade(value, own, account.mode === 'us' ? US_PERCENT : (account as Bounds)), between: !!report?.between };
}
