import { describe, it, expect } from 'vitest';
import { cleanCourseScale, convertGrade, courseScale, type Bounds } from './courseScale';
import { inferredScale, parseAccountScale, type GradeScale } from './gradeScale';
import { DE15_REPORT } from './reportGrade';
import { calculateScaleGPA } from '../utils/gpa';
import type { Course, Grade } from '../types/studies';

// StudyDesk#225 — StudyDesk's src/lib/courseScale.test.js cases, copied.
const b = (min: number, max: number, passMark: number, direction: 'up' | 'down' = 'up'): Bounds => ({ min, max, passMark, direction });
const IB = b(1, 7, 4); const US = b(0, 100, 60); const FR = b(0, 20, 10); const FI = b(4, 10, 5); const GPA4 = b(0, 4, 1); const CZ = b(1, 5, 4, 'down');
const DE15 = { min: 0, max: 15, passMark: 5, direction: 'up', name: '', report: DE15_REPORT };

describe('converting between scales', () => {
  it('worst, pass and best keep their places, whichever way a scale runs', () => {
    for (const [from, w, p, best] of [[FI, 4, 5, 10], [FR, 0, 10, 20], [CZ, 5, 4, 1], [US, 0, 60, 100]] as [Bounds, number, number, number][]) {
      expect([w, p, best].map((v) => convertGrade(v, from, IB))).toEqual([1, 4, 7]);
      expect([1, 4, 7].map((v) => convertGrade(v, IB, from))).toEqual([w, p, best]);
    }
  });
  it('is even in between, unchanged on the same scale, and stays inside the scale', () => {
    expect(convertGrade(15, FR, IB)).toBe(5.5);
    expect(convertGrade(5, FR, IB)).toBe(2.5);
    expect(convertGrade(6.35, IB, { ...IB })).toBe(6.35);
    expect(convertGrade(23, FR, IB)).toBe(7);
  });
  it('US 4.0 points land on the matching percentages', () => {
    expect([1, 2, 3, 4].map((v) => Math.round(convertGrade(v, GPA4, US)))).toEqual([60, 73, 87, 100]);
  });
  it('a pass mark at the end of a scale has no middle: the plain share of the range', () => {
    expect(convertGrade(5, b(0, 10, 0), IB)).toBe(4);
  });
  it('report grades are their own scale, 1 best', () => {
    expect(courseScale({ gradeScale: DE15 })).toMatchObject({ min: 1, max: 6, passMark: 4, direction: 'down' });
  });
  it('a stored scale without bounds is no scale', () => {
    expect([null, undefined, {}, 'x', { min: 1 }].map(cleanCourseScale)).toEqual([null, null, null, null, null]);
    expect(courseScale({})).toBeNull();
  });
});

describe('the overall average with mixed scales', () => {
  const course = (id: string, extra: Partial<Course> = {}): Course => ({ id, importId: 'cloud', name: id, credits: 1, createdAt: '', ...extra });
  const g = (subjectId: string, grade: number) => ({ id: `${subjectId}${grade}`, subjectId, grade, weight: 1, date: '2026-10-01' }) as Grade;
  const of = (courses: Course[], grades: Grade[], scale: GradeScale) =>
    calculateScaleGPA(courses, new Map(courses.map((c) => [c.id, grades.filter((x) => x.subjectId === c.id)])), scale);
  const custom = (raw: object) => parseAccountScale({ mode: 'custom', custom: raw })!;

  it('converts a course on another scale to the account scale', () => {
    expect(of([course('a'), course('b', { gradeScale: { ...FR } })], [g('a', 6), g('b', 15)], inferredScale('ib')).gpa).toBe(5.75);
    expect(of([course('a'), course('b', { gradeScale: null })], [g('a', 6), g('b', 5)], inferredScale('ib')).gpa).toBe(5.5);
    expect(of([course('a'), course('b', { gradeScale: { ...FR } })], [g('a', 8), g('b', 10)], custom({ ...FI })).gpa).toBe(6.5);
  });
  it('US points: converted to a percentage first', () => {
    expect(of([course('a'), course('b', { gradeScale: { ...IB } })], [g('a', 95), g('b', 4)], inferredScale('us')).gpa).toBe(2.5);
  });
  it('an account that shows report grades', () => {
    expect(of([course('a'), course('b', { gradeScale: { ...IB } })], [g('a', 14), g('b', 7)], custom(DE15))).toEqual({ gpa: 1, projection: false });
    expect(of([course('b', { gradeScale: { ...IB } })], [g('b', 5.5)], custom(DE15))).toEqual({ gpa: 2.5, projection: false });
  });
  it('a course that shows report grades, in an account that does not', () => {
    expect(of([course('b', { gradeScale: DE15 })], [g('b', 14)], inferredScale('ib')).gpa).toBe(7);
  });
  it('terms count before the scale does', () => {
    const termWeights = [{ id: 'x', name: '', from: '2026-08-01', weight: 1 }, { id: 'y', name: '', from: '2027-01-01', weight: 3 }];
    const grades = [g('b', 20), { ...g('b', 12), date: '2027-02-01' }];
    expect(of([course('b', { gradeScale: { ...FR }, termWeights })], grades, inferredScale('ib')).gpa).toBe(5.2); // 14/20
  });
});
