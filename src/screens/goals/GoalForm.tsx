// v2 polish (NCC#526, NCC-1) — New goal and Edit goal, on the kit's form sheet.
// It opens over the Goals list, so the list stays where it was.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Glyph from '../../components/Glyph';
import TypeGrid from '../../components/TypeGrid';
import { TextField } from '../../components/kit/Fields';
import { FormSheet } from '../../components/kit/Overlay';
import { DateField, PickerField } from '../../components/kit/Pickers';
import { useShellTier } from '../../lib/useShell';
import { useStudiesStore } from '../../store/useStudiesStore';
import { defaultTargetValue, type DataSources } from '../../lib/goals';
import { goalFormErrors } from '../../lib/goalFormCheck';
import { roadmapOptions } from '../../lib/roadmaps';
import { GOAL_TYPES, GOAL_TYPE_LABELS, isCumulativeGoal, type Goal, type GoalType, type Roadmap } from '../../types/goals';
// v1.18.1 (NCC#144): typed amounts accept a decimal comma.
import { numberInput } from '../../lib/numberInput';
import { localDateKey } from '../../utils/formatters';
import '../../i18n/lazy/roadmaps'; // roadmaps.*, goalTypes.task_checklist
import '../../i18n/lazy/forms'; // frm.*
import '../../i18n/lazy/goalForm'; // goalForm.*
import './goalForm.css';

export type GoalFormValues = Omit<
  Goal,
  'id' | 'createdAt' | 'updatedAt' | 'syncStatus' | 'completed' | 'completedAt' | 'deletedAt' | 'roadmapId' | 'position'
> & {
  /** The roadmap picked, null for none. */
  roadmapId: string | null;
};

/** The picker's own value for "type a name that isn't in the list". */
const OTHER = '__other';

export default function GoalForm({
  initial,
  baseCurrency,
  roadmaps,
  initialRoadmapId,
  workouts,
  onClose,
  onSave,
}: {
  initial: Goal | null;
  baseCurrency: string;
  roadmaps: Roadmap[];
  initialRoadmapId: string | null;
  workouts: DataSources['workouts'];
  onClose: () => void;
  onSave: (g: GoalFormValues) => Promise<void>;
}) {
  const { t } = useTranslation();
  const tier = useShellTier();
  // v1.19 (NCC#197): a GPA target's default fits the account's scale.
  const gradeScale = useStudiesStore((s) => s.gradeScale);
  const [start] = useState(() => ({
    title: initial?.title ?? '',
    goalType: (initial?.goalType ?? 'workout_count') as GoalType,
    targetValue: initial ? String(initial.targetValue) : String(defaultTargetValue('workout_count')),
    targetDate: initial?.targetDate ?? '',
    startDate: initial?.startDate ?? localDateKey(new Date()),
    exerciseName: initial?.exerciseName ?? '',
    // v2 (NCC#450): a goal whose roadmap is gone starts with none.
    roadmapId: initial
      ? (initial.roadmapId && roadmaps.some((r) => r.id === initial.roadmapId) ? initial.roadmapId : '')
      : initialRoadmapId ?? '',
  }));
  const [form, setForm] = useState(start);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const { title, goalType, targetValue, targetDate, startDate, exerciseName, roadmapId } = form;

  // Lift PR: the exercises already logged, or any other name typed by hand.
  const logged = useMemo(() => {
    const names = new Map<string, string>();
    for (const w of workouts) {
      for (const s of w.sets) {
        const name = s.exercise.trim();
        if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
      }
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  }, [workouts]);
  const loggedName = (name: string) => logged.find((n) => n.toLowerCase() === name.trim().toLowerCase());
  const [pickedOther, setPickedOther] = useState<boolean | null>(null);
  const other = pickedOther ?? (start.exerciseName !== '' && !loggedName(start.exerciseName));
  const typed = logged.length === 0 || other;

  const onPickType = (gt: GoalType) => {
    // Auto-suggest a sensible target when the user picks a new type — only
    // if they haven't typed something custom yet.
    const untouched = !initial || targetValue === String(defaultTargetValue(initial.goalType, gradeScale));
    setForm((f) => ({
      ...f,
      goalType: gt,
      targetValue: untouched ? String(defaultTargetValue(gt, gradeScale)) : f.targetValue,
    }));
  };

  const meta = GOAL_TYPE_LABELS[goalType];
  const needsExercise = goalType === 'lift_pr';
  // v2 (NCC#450): the target of a checklist goal is its linked tasks, not typed.
  const isChecklist = goalType === 'task_checklist';
  const unit =
    goalType === 'net_worth' ? (initial?.goalType === 'net_worth' && initial.currency) || baseCurrency
      : goalType === 'task_count' ? t('goalForm.unit_tasks')
        : goalType === 'workout_count' ? t('goalForm.unit_workouts')
          : goalType === 'study_hours' ? t('goalForm.unit_hours')
            : meta.unit;
  const startHelp = !isCumulativeGoal(goalType)
    ? null
    : goalType === 'workout_count' ? t('goalForm.only_workouts')
      : goalType === 'study_hours' ? t('goalForm.only_hours')
        : t('goalForm.only_tasks');

  // Add / Save always works: a missing value shows at its field, which takes focus.
  const [tried, setTried] = useState(false);
  const targetNum = isChecklist ? defaultTargetValue('task_checklist') : numberInput(targetValue);
  const errors = goalFormErrors({
    title, target: targetNum, needsExercise, exercise: exerciseName, startDate, endDate: targetDate,
  });
  const shown = (key: keyof typeof errors) => (tried && errors[key] ? t(errors[key]) : undefined);

  const submit = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return false;
    await onSave({
      title: title.trim(),
      goalType,
      targetValue: targetNum,
      roadmapId: roadmapId || null,
      targetDate: targetDate || undefined,
      startDate,
      exerciseName: needsExercise ? exerciseName.trim() : undefined,
      // v1.21.1 (NCC#255): editing keeps the currency the target is in.
      currency: goalType === 'net_worth'
        ? (initial?.goalType === 'net_worth' && initial.currency) || baseCurrency
        : undefined,
    });
  };

  return (
    <FormSheet
      title={initial ? t('goalForm.editTitle') : t('goalForm.newTitle')}
      variant={tier === 'phone' ? 'full' : 'side'}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={initial ? t('common.save') : t('common.add')}
      dirty={JSON.stringify(form) !== JSON.stringify(start)}
    >
      <div className="flex flex-col gap-4">
        <TextField
          label={t('goalForm.title')}
          placeholder={t('goalForm.placeholder')}
          value={title}
          onChange={(v) => set('title', v)}
          error={shown('title')}
          data-autofocus={initial ? undefined : true}
        />

        <TypeGrid
          label={t('goals.type')}
          value={goalType}
          onChange={onPickType}
          options={GOAL_TYPES.map((gt) => ({
            value: gt,
            label: t(`goalTypes.${gt}`, { defaultValue: GOAL_TYPE_LABELS[gt].label }),
            // NCC#353: `icon` is a Glyph name, not a character to print.
            icon: <Glyph name={GOAL_TYPE_LABELS[gt].icon} size={16} />,
          }))}
        />

        {isChecklist ? (
          <p className="text-xs text-text-muted">{t('roadmaps.checklistHint')}</p>
        ) : (
          <TextField
            label={unit ? t('goalForm.targetUnit', { unit }) : t('goals.target')}
            inputMode="decimal"
            placeholder={String(defaultTargetValue(goalType, gradeScale))}
            value={targetValue}
            onChange={(v) => set('targetValue', v)}
            error={shown('target')}
            helper={goalType === 'task_count' ? t('roadmaps.linkedHint') : undefined}
          />
        )}

        {needsExercise && logged.length > 0 && (
          <PickerField
            label={t('goalForm.exercise')}
            value={other ? OTHER : loggedName(exerciseName) ?? ''}
            options={[...logged.map((n) => ({ value: n, label: n })), { value: OTHER, label: t('goalForm.otherExercise') }]}
            onChange={(v) => {
              setPickedOther(v === OTHER);
              set('exerciseName', v === OTHER ? '' : v);
            }}
            error={typed ? undefined : shown('exercise')}
          />
        )}
        {needsExercise && typed && (
          <TextField
            label={logged.length > 0 ? t('goalForm.exerciseName') : t('goalForm.exercise')}
            placeholder={t('goalForm.exercisePlaceholder')}
            helper={t('goalForm.exerciseHint')}
            autoCapitalize="words"
            value={exerciseName}
            onChange={(v) => set('exerciseName', v)}
            error={shown('exercise')}
          />
        )}

        <div>
          <div className="date-pair">
            <DateField label={t('goalForm.starts')} value={startDate} onChange={(d) => set('startDate', d)} />
            <DateField
              label={t('goalForm.ends')}
              value={targetDate}
              onChange={(d) => set('targetDate', d)}
              error={shown('end')}
              onClear={() => set('targetDate', '')}
              clearLabel={t('goalForm.clearEnd')}
              placeholder="–"
            />
          </div>
          {startHelp && <p className="kit-helper mt-1">{startHelp}</p>}
        </div>

        {roadmaps.length > 0 && (
          <PickerField
            label={t('roadmaps.field')}
            value={roadmapId}
            options={[{ value: '', label: t('roadmaps.none') }, ...roadmapOptions(roadmaps)]}
            onChange={(v) => set('roadmapId', v)}
          />
        )}
      </div>
    </FormSheet>
  );
}
