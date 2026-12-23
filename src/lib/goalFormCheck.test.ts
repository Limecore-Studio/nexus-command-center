import { describe, it, expect } from 'vitest';
import { goalFormErrors } from './goalFormCheck';

const ok = { title: 'Run', target: 3, needsExercise: false, exercise: '', startDate: '2026-12-01', endDate: '' };

describe('goalFormErrors (NCC#526)', () => {
  it('has nothing to say about a filled form, with or without an end date', () => {
    expect(Object.values(goalFormErrors(ok)).join('')).toBe('');
    expect(goalFormErrors({ ...ok, endDate: '2026-12-02' }).end).toBe('');
  });

  it('wants a title, a target above 0 and, for a Lift PR, an exercise', () => {
    expect(goalFormErrors({ ...ok, title: '  ', target: 0, needsExercise: true })).toMatchObject({
      title: 'frm.enterTitle', target: 'frm.enterTarget', exercise: 'frm.enterExercise',
    });
    expect(goalFormErrors({ ...ok, target: NaN }).target).toBe('frm.enterTarget');
  });

  it('wants the end date after the start date', () => {
    expect(goalFormErrors({ ...ok, endDate: '2026-12-01' }).end).toBe('goalForm.errEnd');
    expect(goalFormErrors({ ...ok, endDate: '2026-11-30' }).end).toBe('goalForm.errEnd');
  });
});
