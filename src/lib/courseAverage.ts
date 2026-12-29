// The course-average rules, a port of StudyDesk's src/lib/courseAverage.js
// (StudyDesk#412, #261; NCC#457). That file is the spec: this one is the same
// code with types, and courseAverage.test.ts runs the same cases, so both apps
// show the same number for the same grades.
//
// INPUT
//   grades        [{ grade | value, weight, kind, deletedAt }]
//   kindWeights   null, or { kindId: weight } for the course (`kind_weights` in
//                 the database). Only the ratios matter (60/30/10 equals 6/3/1).
//
// RULES
//  1. A grade is USABLE when it is not deleted and its value is a finite number.
//  2. A grade's WEIGHT is its `weight`, with these cases:
//       - missing, null, '' or not a number  -> 1
//       - negative                           -> 0
//       - 0                                  -> 0   DOES NOT COUNT
//     A grade with weight 0 is left out of every average and every share (the
//     word test that "doesn't count"). A weight of 0.1 (10% in percent entry)
//     counts at 10 / (the sum of the course's weights).
//  3. PLAIN AVERAGE: sum(value x weight) / sum(weight) over the usable grades
//     with weight > 0. Nothing is rounded here. When no grade counts the average
//     is null (no fallback to "everything equal").
//  4. KIND WEIGHTS (the course has `kindWeights`, rule 5). A kind is LISTED
//     when `kindWeights` has an entry for it, whatever the number:
//       a. only usable grades with weight > 0 take part;
//       b. a grade whose kind is listed with weight 0 NEVER counts, in no step
//          below: "tests do not count" stays true when tests are all there is;
//       c. if any remaining grade has a kind listed above 0, only those grades
//          count: group them by kind, take each kind's plain average (rule 3),
//          and the course average is
//          sum(kindMean x kindWeight) / sum(kindWeight)
//          over the kinds that HAVE counted grades. A kind with no grades yet
//          shares its weight out; it does not pull the course to zero. Grades
//          with no kind, or a kind that is not listed, are left out;
//       d. if NO remaining grade has a kind listed above 0, the course average
//          is the plain average (rule 3) of the grades with no kind or a kind
//          that is not listed, so a course does not go blank because weights
//          were set before grades were tagged. With none of those either, the
//          average is null.
//  5. A kind id is lowercase `[a-z][a-z0-9_-]{0,23}`; kind weights are
//     non-negative numbers, at most 1000, at most 24 entries. Entries that are
//     negative or not a number are dropped; 0 is kept (rule 4b), also when
//     every entry is 0. A course with no valid entry has no kind weights.
//
//  6. TERM WEIGHTS (v2.1, #261). `termWeights` is null, or the course's terms
//     as [{ id, name, from, weight }], `from` being the day the term starts
//     (`term_weights` in the database). The dates are saved with the course, so
//     the average needs nothing but the course and its grades.
//     a. A grade belongs to the last listed term that had started on its date;
//        one dated before the first term, or not dated, belongs to the first.
//        No grade falls between two terms.
//     b. Each term is averaged on its own by rules 1-5 (kind weights included).
//     c. The course average is the weighted mean of the terms' averages. A term
//        in which nothing counts yet is left out and the others share its
//        weight. A term listed with weight 0 never counts.
//     d. No listed term with a weight above 0 means term weights are off.
//
// NCC only READS `grades.kind`, `subjects.kind_weights` and
// `subjects.term_weights`. It never writes them (its grade and course upserts send named columns and omit them).

export const KIND_IDS = ['exam', 'test', 'quiz', 'oral', 'homework', 'project', 'other'] as const;

const ID = /^[a-z][a-z0-9_-]{0,23}$/;
const MAX_WEIGHT = 1000;
const MAX_TERMS = 12;
const DAY = /^\d{4}-\d\d-\d\d$/;

export type KindWeights = Record<string, number>;

export interface AverageGrade {
  id?: string;
  grade?: unknown;
  value?: unknown;
  weight?: unknown;
  kind?: unknown;
  date?: unknown;
  deletedAt?: unknown;
}

/** One of a course's terms (rule 6); `from` is the day it starts. */
export interface TermWeight {
  id: string;
  name: string;
  from: string;
  weight: number;
}

interface Counted<G> {
  grade: G;
  value: number;
  weight: number;
  kind: string | null;
}

const finite = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'string' ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : null;
};

const valueOf = (g: AverageGrade | null | undefined) => finite(g?.grade ?? g?.value);

/** Rule 2: the weight a grade counts with. */
export function gradeWeight(g: AverageGrade | null | undefined): number {
  const w = finite(g?.weight);
  if (w === null) return 1;
  return w > 0 ? w : 0;
}

/** A stored kind id, or null. */
export function cleanKind(raw: unknown): string | null {
  return typeof raw === 'string' && ID.test(raw) ? raw : null;
}

/** Rules 1 and 2: the grades that take part in an average (weight > 0). */
export function countedGrades<G extends AverageGrade>(grades: G[] | null | undefined): Counted<G>[] {
  const out: Counted<G>[] = [];
  for (const g of grades || []) {
    if (!g || g.deletedAt) continue;
    const value = valueOf(g);
    if (value === null) continue;
    const weight = gradeWeight(g);
    if (weight > 0) out.push({ grade: g, value, weight, kind: cleanKind(g.kind) });
  }
  return out;
}

/** Stored kind weights as { kind: weight }, or null when none are worth keeping
 *  (rule 5). Bad entries are dropped one by one; zeros are kept. */
export function cleanKindWeights(raw: unknown): KindWeights | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: KindWeights = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 24)) {
    const w = finite(v);
    if (!ID.test(k) || w === null || w < 0) continue;
    out[k] = Math.min(MAX_WEIGHT, Math.round(w * 100) / 100);
  }
  return Object.keys(out).length ? out : null;
}

function mean(pairs: [number, number][]): number | null {
  if (!pairs.length) return null;
  const totalW = pairs.reduce((s, [, w]) => s + w, 0);
  return pairs.reduce((s, [v, w]) => s + v * w, 0) / totalW;
}

/** Rule 3: the plain weighted average, or null when nothing counts. */
export function plainAverage(grades: AverageGrade[] | null | undefined): number | null {
  return mean(countedGrades(grades).map((c) => [c.value, c.weight]));
}

/** Rule 4b: the grades that may count at all under these weights, i.e. not of
 *  a kind listed with weight 0. */
function eligible(grades: AverageGrade[] | null | undefined, weights: KindWeights | null): AverageGrade[] {
  const all = grades || [];
  return weights ? all.filter((g) => g && weights[g.kind as string] !== 0) : all;
}

export interface KindRow {
  kind: string;
  mean: number;
  weight: number;
  share: number;
  count: number;
}

export interface ByKind {
  value: number | null;
  used: boolean;
  /** Grades with weight > 0 whose kind has no weight above 0. */
  noKind: number;
  zeroWeight: number;
  byKind: KindRow[];
}

/** Rule 4: the kind-weighted breakdown. `used` is false when the course has no
 *  kind weights or no grade has a kind listed above 0 (rule 4d applies: use
 *  courseAverage()). */
export function gradeByKind(grades: AverageGrade[] | null | undefined, kindWeights: unknown): ByKind {
  const live = (grades || []).filter((g) => g && !g.deletedAt && valueOf(g) !== null);
  const zeroWeight = live.filter((g) => gradeWeight(g) === 0).length;
  const weights = cleanKindWeights(kindWeights);
  if (!weights) return { value: null, used: false, noKind: 0, zeroWeight, byKind: [] };

  const groups = new Map<string, [number, number][]>();
  let noKind = 0;
  for (const c of countedGrades(grades)) {
    if (c.kind && (weights[c.kind] ?? 0) > 0) {
      const list = groups.get(c.kind) ?? [];
      list.push([c.value, c.weight]);
      groups.set(c.kind, list);
    } else {
      noKind++;
    }
  }
  if (!groups.size) return { value: null, used: false, noKind, zeroWeight, byKind: [] };

  const rows = [...groups].map(([kind, pairs]) => ({ kind, mean: mean(pairs) as number, weight: weights[kind], count: pairs.length }));
  const total = rows.reduce((s, r) => s + r.weight, 0);
  const byKind = rows.map((r) => ({ ...r, share: r.weight / total }));
  const value = byKind.reduce((s, r) => s + r.mean * r.weight, 0) / total;
  return { value, used: true, noKind, zeroWeight, byKind };
}

/** Stored term weights, oldest term first, or null when they are off (rule 6d).
 *  Bad entries are dropped one by one. */
export function cleanTermWeights(raw: unknown): TermWeight[] | null {
  if (!Array.isArray(raw)) return null;
  const out: TermWeight[] = [];
  for (const r of raw.slice(0, MAX_TERMS) as (Record<string, unknown> | null)[]) {
    const w = finite(r?.weight);
    if (!r || w === null || w < 0 || typeof r.from !== 'string' || !DAY.test(r.from)) continue;
    out.push({
      id: String(r.id ?? ''),
      name: String(r.name ?? '').slice(0, 60),
      from: r.from,
      weight: Math.min(MAX_WEIGHT, Math.round(w * 100) / 100),
    });
  }
  out.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return out.some((t) => t.weight > 0) ? out : null;
}

/** Rule 6a: the grades of each term, with its weight. Without term weights, one
 *  entry holding every grade. */
export function gradesByTerm<G extends AverageGrade>(
  grades: G[] | null | undefined, termWeights: unknown = null,
): { weight: number; grades: G[] }[] {
  const terms = cleanTermWeights(termWeights);
  if (!terms) return [{ weight: 1, grades: grades || [] }];
  const out = terms.map((t) => ({ ...t, grades: [] as G[] }));
  for (const g of grades || []) {
    if (!g) continue;
    let i = out.length - 1;
    while (i > 0 && !(g.date && out[i].from <= String(g.date).slice(0, 10))) i--;
    out[i].grades.push(g);
  }
  return out;
}

/** THE COURSE AVERAGE (rules 1-6): a number, or null when nothing counts. */
export function courseAverage(
  grades: AverageGrade[] | null | undefined, kindWeights: unknown = null, termWeights: unknown = null,
): number | null {
  if (!cleanTermWeights(termWeights)) return oneTerm(grades, kindWeights);
  const pairs: [number, number][] = [];
  for (const term of gradesByTerm(grades, termWeights)) {
    const value = term.weight > 0 ? oneTerm(term.grades, kindWeights) : null;
    if (value !== null) pairs.push([value, term.weight]);
  }
  return mean(pairs);
}

// Rules 1-5: the average of one term, or of a course without term weights.
function oneTerm(grades: AverageGrade[] | null | undefined, kindWeights: unknown): number | null {
  const weights = cleanKindWeights(kindWeights);
  const k = weights && gradeByKind(grades, weights);
  if (k && k.used) return k.value;
  return plainAverage(eligible(grades, weights));
}

/** Pairs [value, weight] for the report-card method: one pair per kind when kind
 *  weights are in use (the kind's mean at the kind's weight), else one per counted
 *  grade. Null when nothing counts. */
export function averagePairs(grades: AverageGrade[] | null | undefined, kindWeights: unknown = null): [number, number][] | null {
  const weights = cleanKindWeights(kindWeights);
  const k = weights && gradeByKind(grades, weights);
  if (k && k.used) return k.byKind.map((r) => [r.mean, r.weight] as [number, number]);
  const counted = countedGrades(eligible(grades, weights));
  return counted.length ? counted.map((c) => [c.value, c.weight] as [number, number]) : null;
}
