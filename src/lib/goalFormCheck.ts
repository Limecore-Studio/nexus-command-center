// v2 polish (NCC#526, NCC-1) — what a goal form is missing, as translation
// keys, one per field ('' when the field is fine).

export interface GoalFormCheck {
  title: string;
  target: number;
  needsExercise: boolean;
  exercise: string;
  /** YYYY-MM-DD, '' when not set. */
  startDate: string;
  endDate: string;
}

export function goalFormErrors(f: GoalFormCheck): Record<'title' | 'target' | 'exercise' | 'end', string> {
  return {
    title: f.title.trim() ? '' : 'frm.enterTitle',
    target: Number.isFinite(f.target) && f.target > 0 ? '' : 'frm.enterTarget',
    exercise: f.needsExercise && !f.exercise.trim() ? 'frm.enterExercise' : '',
    end: f.startDate && f.endDate && f.endDate <= f.startDate ? 'goalForm.errEnd' : '',
  };
}
