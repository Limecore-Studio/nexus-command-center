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
//  4. KIND WEIGHTS (the course has `kindWeights` with a weight above 0):
//       a. only usable grades with weight > 0 take part;
//       b. group them by kind; a grade counts only if its kind has a weight above
//          0 in `kindWeights` (no kind, or an unlisted kind, is left out and
//          reported as `noKind`);
//       c. each kind's mean is the plain average (rule 3) of its grades;
//       d. the course average is sum(kindMean x kindWeight) / sum(kindWeight)
//          over the kinds that HAVE counted grades. A kind with no grades yet
//          shares its weight out; it does not pull the course to zero;
//       e. if NO grade has a counted kind, the course falls back to the plain
//          average, so a course does not go blank because weights were set
//          before grades were tagged.
//  5. A kind id is lowercase `[a-z][a-z0-9_-]{0,23}`; kind weights are
//     non-negative numbers, at most 1000, at most 24 entries; at least one must
//     be above 0 or the course has no kind weights.
//
// NCC only READS `grades.kind` and `subjects.kind_weights`. It never writes
// them (its grade and course upserts send named columns and omit both).

export const KIND_IDS = ['exam', 'test', 'quiz', 'oral', 'homework', 'project', 'other'] as const;

const ID = /^[a-z][a-z0-9_-]{0,23}$/;
const MAX_WEIGHT = 1000;

export type KindWeights = Record<string, number>;

export interface AverageGrade {
  id?: string;
  grade?: unknown;
  value?: unknown;
  weight?: unknown;
  kind?: unknown;
  deletedAt?: unknown;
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
 *  (rule 5). Bad entries are dropped one by one. */
export function cleanKindWeights(raw: unknown): KindWeights | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: KindWeights = {};
  let positive = false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 24)) {
    const w = finite(v);
    if (!ID.test(k) || w === null || w < 0) continue;
    out[k] = Math.min(MAX_WEIGHT, Math.round(w * 100) / 100);
    if (out[k] > 0) positive = true;
  }
  return positive ? out : null;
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
  noKind: number;
  zeroWeight: number;
  byKind: KindRow[];
}

/** Rule 4: the kind-weighted breakdown. `used` is false when the course has no
 *  kind weights or no grade has a counted kind (the caller uses the plain average). */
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

/** THE COURSE AVERAGE (rules 1-5): a number, or null when nothing counts. */
export function courseAverage(grades: AverageGrade[] | null | undefined, kindWeights: unknown = null): number | null {
  if (kindWeights) {
    const k = gradeByKind(grades, kindWeights);
    if (k.used) return k.value;
  }
  return plainAverage(grades);
}

/** Pairs [value, weight] for the report-card method: one pair per kind when kind
 *  weights are in use (the kind's mean at the kind's weight), else one per counted
 *  grade. Null when nothing counts. */
export function averagePairs(grades: AverageGrade[] | null | undefined, kindWeights: unknown = null): [number, number][] | null {
  if (kindWeights) {
    const k = gradeByKind(grades, kindWeights);
    if (k.used) return k.byKind.map((r) => [r.mean, r.weight] as [number, number]);
  }
  const counted = countedGrades(grades);
  return counted.length ? counted.map((c) => [c.value, c.weight] as [number, number]) : null;
}
