// Goals screen. Lists active + completed goals, each with live progress
// computed from every relevant module's current state. Tap an active goal
// to expand actions (mark complete / edit / delete). Tap + Goal to add.
//
// Progress is derived live (see `lib/goals.ts`) — no cached "currentValue"
// on the row, so editing a workout / undoing a task / refreshing the
// portfolio immediately moves every relevant bar.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import AppHeader from '../components/AppHeader';
import GoalPaceBar from '../components/GoalPaceBar';
import { pacingFor } from '../lib/goalPacing';
import RowActions from '../components/RowActions';
import { useGoalDataSources } from '../lib/useGoalDataSources';
import { useGoalsStore } from '../store/useGoalsStore';
import { haptic } from '../lib/haptic';
import { useStudiesStore } from '../store/useStudiesStore';
import {
  computeGoalProgress,
  formatGoalValue,
  defaultTargetValue,
  type DataSources,
} from '../lib/goals';
import {
  GOAL_TYPES,
  GOAL_TYPE_LABELS,
  isCumulativeGoal,
  type Goal,
  type GoalType,
} from '../types/goals';
import Glyph from '../components/Glyph';
import { PickerField } from '../components/kit/Pickers';
import { useRoadmapsStore } from '../store/useRoadmapsStore';
import { appendPosition, roadmapOptions } from '../lib/roadmaps';
import { GoalTasks, RoadmapCard, RoadmapForm } from './goals/Roadmaps';
import type { Roadmap } from '../types/goals';
import '../i18n/lazy/roadmaps'; // roadmaps.*, goalTypes.task_checklist
import '../i18n/lazy/forms'; // frm.*
// v1.18.1 (NCC#144): typed amounts accept a decimal comma.
import { numberInput } from '@/lib/numberInput';
import { localDateKey, formatPercent } from '@/utils/formatters';

export default function Goals() {
  const { t } = useTranslation();
  const goals = useGoalsStore((s) => s.goals);
  const addGoal = useGoalsStore((s) => s.addGoal);
  const updateGoal = useGoalsStore((s) => s.updateGoal);
  const markCompleted = useGoalsStore((s) => s.markCompleted);
  const deleteGoal = useGoalsStore((s) => s.deleteGoal);

  // Live data from every relevant module, so progress refreshes when any
  // source changes. v1.22 (NCC#263): shared with the Dashboard and Life.
  const dataSources = useGoalDataSources();
  const baseCurrency = dataSources.baseCurrency;

  // v2 (NCC#450, #131): roadmaps group goals. A goal whose roadmap is gone
  // (deleted on another device) reads as having none.
  const roadmaps = useRoadmapsStore((s) => s.roadmaps);
  const loadRoadmaps = useRoadmapsStore((s) => s.load);
  useEffect(() => {
    void loadRoadmaps();
  }, [loadRoadmaps]);
  const roadmapIds = useMemo(() => new Set(roadmaps.map((r) => r.id)), [roadmaps]);
  const inRoadmap = (g: Goal) => g.roadmapId != null && roadmapIds.has(g.roadmapId);

  const [adding, setAdding] = useState(false);
  /** The roadmap a goal being added goes into (from a roadmap's own button). */
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [roadmapForm, setRoadmapForm] = useState<Roadmap | 'new' | null>(null);

  const ungrouped = goals.filter((g) => !inRoadmap(g));
  const active = ungrouped.filter((g) => !g.completed);
  const completed = ungrouped.filter((g) => g.completed);

  const editingNow = adding || editing != null || roadmapForm != null;
  const closeForms = () => {
    setAdding(false);
    setAddingTo(null);
    setEditing(null);
    setRoadmapForm(null);
  };

  const renderGoal = (g: Goal) => (
    <GoalRow
      goal={g}
      data={dataSources}
      baseCurrency={baseCurrency}
      onEdit={() => setEditing(g)}
      onComplete={() => {
        if (!g.completed) haptic.success(); // v1.22 (limecore#130)
        void markCompleted(g.id, !g.completed);
      }}
      onDelete={() => deleteGoal(g.id)}
    />
  );

  return (
    <>
      <AppHeader
        title={t('goals.title')}
        back="/"
        backLabel={t('nav.home')}
        showAvatar={false}
        action={
          !editingNow && (
            <div className="flex gap-1.5">
              <button onClick={() => setRoadmapForm('new')} className="chip press-spring">
                + {t('roadmaps.new')}
              </button>
              <button
                onClick={() => setAdding(true)}
                className="chip press-spring"
              >
                + {t('goals.new')}
              </button>
            </div>
          )
        }
      />
      <div className="space-y-3">
        {roadmapForm != null && (
          <RoadmapForm initial={roadmapForm === 'new' ? null : roadmapForm} onDone={closeForms} />
        )}

        {(adding || editing != null) && (
          <GoalForm
            initial={editing}
            baseCurrency={baseCurrency}
            roadmaps={roadmaps}
            initialRoadmapId={addingTo}
            onCancel={closeForms}
            onSave={async ({ roadmapId, ...g }) => {
              // The roadmap fields are only written when they change (or are
              // set), so a goal that never had one keeps pushing without them.
              const before = editing && inRoadmap(editing) ? editing.roadmapId! : null;
              if (editing) {
                await updateGoal(editing.id, {
                  ...g,
                  ...(roadmapId !== before
                    ? roadmapId
                      ? { roadmapId, position: appendPosition(roadmapId, goals) }
                      : { roadmapId: null, position: null }
                    : {}),
                });
              } else {
                await addGoal({
                  ...g,
                  ...(roadmapId ? { roadmapId, position: appendPosition(roadmapId, goals) } : {}),
                });
              }
              closeForms();
            }}
          />
        )}

        {!editingNow && roadmaps.length > 0 && (
          <div className="space-y-3">
            {roadmaps.map((r) => (
              <RoadmapCard
                key={r.id}
                roadmap={r}
                goals={goals}
                renderGoal={renderGoal}
                onEdit={() => setRoadmapForm(r)}
                onAddGoal={() => {
                  setAddingTo(r.id);
                  setAdding(true);
                }}
              />
            ))}
          </div>
        )}

        {goals.length === 0 && roadmaps.length === 0 && !editingNow && (
          <div className="card text-center text-xs text-text-muted py-6">
            {t('goals.noGoalsTitle')}
            <div className="text-[0.625rem] mt-2">
              {t('goals.noGoalsBody')}
            </div>
            <div className="mt-4">{t('roadmaps.empty')}</div>
            <div className="text-[0.625rem] mt-2">{t('roadmaps.emptyBody')}</div>
          </div>
        )}

        {active.length > 0 && !editingNow && (
          <div className="card space-y-3">
            <div className="text-[0.625rem] uppercase tracking-wider text-text-muted">
              {roadmaps.length > 0 ? t('roadmaps.otherGoals') : t('goals.active')}
            </div>
            {active.map((g) => (
              <GoalRow
                key={g.id}
                goal={g}
                data={dataSources}
                baseCurrency={baseCurrency}
                onEdit={() => setEditing(g)}
                onComplete={() => {
                  haptic.success(); // v1.22 (limecore#130)
                  void markCompleted(g.id, true);
                }}
                onDelete={() => deleteGoal(g.id)}
              />
            ))}
          </div>
        )}

        {completed.length > 0 && !editingNow && (
          <div className="card space-y-3 opacity-80">
            <div className="text-[0.625rem] uppercase tracking-wider text-success">{t('goals.completed')}</div>
            {completed.map((g) => (
              <GoalRow
                key={g.id}
                goal={g}
                data={dataSources}
                baseCurrency={baseCurrency}
                onEdit={() => setEditing(g)}
                onComplete={() => markCompleted(g.id, false)}
                onDelete={() => deleteGoal(g.id)}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Goal row
// ───────────────────────────────────────────────────────────────────────────

function GoalRow({
  goal,
  data,
  baseCurrency,
  onEdit,
  onComplete,
  onDelete,
}: {
  goal: Goal;
  data: DataSources;
  baseCurrency: string;
  onEdit: () => void;
  onComplete: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const progress = useMemo(() => computeGoalProgress(goal, data), [goal, data]);
  // v2 (NCC#450): a checklist goal's target is its number of linked tasks.
  const shown = useMemo(() => ({ ...goal, targetValue: progress.targetValue }), [goal, progress.targetValue]);
  const hasTasks = goal.goalType === 'task_checklist' || goal.goalType === 'task_count';
  // Fallback guards against a stored goal whose type was retired (e.g. the
  // v1.4 `reading_count` removal) — the v17 migration deletes such rows, but
  // this keeps the row from crashing if one is mid-flight from a cloud pull.
  const rawMeta = GOAL_TYPE_LABELS[goal.goalType] ?? { label: goal.goalType, unit: '', icon: 'goals' };
  const meta = { ...rawMeta, label: t(`goalTypes.${goal.goalType}`, { defaultValue: rawMeta.label }) };
  // v1.14 — pacing against an evenly distributed reference trajectory. The
  // old `paceLabel` is gone from this screen: it returned English to all ten
  // locales, and "behind by 1.5" is a verdict with no action in it.
  // v1.19 (NCC#197): a GPA is a level, not a running total, so the even
  // trajectory pacing doesn't apply (and on a lower-is-better scale its
  // "done" would be the wrong way round): done when reached, else silent.
  const pacing = goal.goalType === 'gpa'
    ? { ...pacingFor(progress.currentValue, shown), status: progress.reached ? ('done' as const) : ('unknown' as const) }
    : pacingFor(progress.currentValue, shown);

  // The sentence under the bar, and the bar's own accessible name.
  //
  // Behind is the only one that changes shape: it names the work that CLOSES
  // the gap rather than the size of the gap, because a goal is reached at an
  // uneven pace and a quiet week is not a failure. `remainingPerWeek` is null
  // on the final day — there is no week left to spread anything over — and
  // that case falls back to the plain remainder rather than printing a rate
  // for a week that does not exist.
  const paceText = (() => {
    if (pacing.status === 'done') return t('goals.paceDone');
    if (pacing.status === 'unknown') return null;
    if (pacing.status === 'ahead') return t('goals.paceAhead');
    if (pacing.status === 'on') return t('goals.paceOn');
    if (pacing.remainingPerWeek != null) {
      return t('goals.paceBehind', {
        amount: formatGoalValue(goal, pacing.remainingPerWeek, baseCurrency, data.gradeScale),
      });
    }
    return t('goals.paceBehindNoTime', {
      amount: formatGoalValue(goal, pacing.remaining, baseCurrency, data.gradeScale),
    });
  })();

  return (
    <div className="py-2 border-b border-border/40 last:border-0">
      <div className="flex items-start gap-2">
        <Glyph name={meta.icon} size={15} className="text-text-muted mt-1" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="font-heading font-semibold text-sm truncate">{goal.title}</div>
            <RowActions
              onEdit={onEdit}
              onDelete={onDelete}
              confirmMsg={t('goals.deleteConfirm', { title: goal.title })}
            />
          </div>
          <div className="flex items-center gap-2 mt-1">
            <GoalPaceBar
              progress={pacing.status === 'unknown' ? progress.percent / 100 : pacing.progress}
              elapsed={pacing.elapsed}
              status={pacing.status}
              label={paceText ?? t('goals.noDeadline')}
            />
            <span className="text-[0.625rem] text-text-muted whitespace-nowrap">
              {formatPercent(Math.round(progress.percent), 0)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[0.625rem] text-text-muted mt-1">
            <span>
              {formatGoalValue(goal, progress.currentValue, baseCurrency, data.gradeScale)}
              {' / '}
              {formatGoalValue(goal, progress.targetValue, baseCurrency, data.gradeScale)}
            </span>
            <span>
              {progress.daysRemaining != null
                ? `${t('goals.daysLeft', { days: progress.daysRemaining })}${paceText ? ` · ${paceText}` : ''}`
                : t('goals.noDeadline')}
            </span>
          </div>
          {goal.goalType === 'task_checklist' && progress.targetValue === 0 && (
            <div className="text-[0.625rem] text-text-muted mt-1">{t('roadmaps.checklistHint')}</div>
          )}
          {hasTasks && <GoalTasks goal={goal} />}
          {progress.reached && !goal.completed && (
            <button
              onClick={onComplete}
              className="text-[0.625rem] mt-2 px-2 py-1 rounded-sm border border-success/40 bg-success/5 text-success active:bg-success/10"
            >
              {t('goals.markComplete')}
            </button>
          )}
          {goal.completed && (
            <button
              onClick={onComplete}
              className="text-[0.625rem] mt-2 px-2 py-1 rounded-sm border border-border text-text-muted active:text-text"
            >
              {t('goals.reopen')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Goal create/edit form
// ───────────────────────────────────────────────────────────────────────────

type GoalFormValues = Omit<
  Goal,
  'id' | 'createdAt' | 'updatedAt' | 'syncStatus' | 'completed' | 'completedAt' | 'deletedAt' | 'roadmapId' | 'position'
> & {
  /** The roadmap picked, null for none. */
  roadmapId: string | null;
};

function GoalForm({
  initial,
  baseCurrency,
  roadmaps,
  initialRoadmapId,
  onCancel,
  onSave,
}: {
  initial: Goal | null;
  baseCurrency: string;
  roadmaps: Roadmap[];
  initialRoadmapId: string | null;
  onCancel: () => void;
  onSave: (g: GoalFormValues) => Promise<void>;
}) {
  const { t } = useTranslation();
  // v1.19 (NCC#197): a GPA target's default fits the account's scale.
  const gradeScale = useStudiesStore((s) => s.gradeScale);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [goalType, setGoalType] = useState<GoalType>(initial?.goalType ?? 'workout_count');
  const [targetValue, setTargetValue] = useState<string>(
    initial ? String(initial.targetValue) : String(defaultTargetValue('workout_count')),
  );
  const [targetDate, setTargetDate] = useState<string>(initial?.targetDate ?? '');
  const [startDate, setStartDate] = useState<string>(
    initial?.startDate ?? localDateKey(new Date()),
  );
  const [exerciseName, setExerciseName] = useState<string>(initial?.exerciseName ?? '');
  // v2 (NCC#450): a goal whose roadmap is gone starts with none.
  const [roadmapId, setRoadmapId] = useState<string>(
    initial ? (initial.roadmapId && roadmaps.some((r) => r.id === initial.roadmapId) ? initial.roadmapId : '') : initialRoadmapId ?? '',
  );

  const onPickType = (gt: GoalType) => {
    setGoalType(gt);
    // Auto-suggest a sensible target when the user picks a new type — only
    // if they haven't typed something custom yet.
    if (!initial || targetValue === String(defaultTargetValue(initial.goalType, gradeScale))) {
      setTargetValue(String(defaultTargetValue(gt, gradeScale)));
    }
  };

  const meta = GOAL_TYPE_LABELS[goalType];
  const needsExercise = goalType === 'lift_pr';
  const isCumulative = isCumulativeGoal(goalType);
  // v2 (NCC#450): the target of a checklist goal is its linked tasks, not typed.
  const isChecklist = goalType === 'task_checklist';

  // Save always works: a missing value shows at its field, which takes focus.
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const targetNum = isChecklist ? defaultTargetValue('task_checklist') : numberInput(targetValue);
  const errors = {
    title: !title.trim() ? t('frm.enterTitle') : '',
    target: !Number.isFinite(targetNum) || targetNum <= 0 ? t('frm.enterTarget') : '',
    exercise: needsExercise && !exerciseName.trim() ? t('frm.enterExercise') : '',
  };
  const invalid = (key: keyof typeof errors) =>
    tried && errors[key] ? { 'aria-invalid': true as const, 'aria-describedby': `goal-${key}-error` } : {};
  const errorLine = (key: keyof typeof errors) =>
    tried && errors[key] && (
      <p className="kit-error mt-1" id={`goal-${key}-error`} role="alert">{errors[key]}</p>
    );

  const save = async () => {
    const missing = (['title', 'target', 'exercise'] as const).find((k) => errors[k]);
    if (missing) {
      setTried(true);
      form.current?.querySelector<HTMLInputElement>(`[data-field="${missing}"]`)?.focus();
      return;
    }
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
    <div className="card space-y-3" ref={form}>
      <div className="font-heading font-semibold text-sm">{initial ? t('goals.editGoal') : t('goals.newGoal')}</div>

      <div>
        <input
          className="input"
          data-field="title"
          {...invalid('title')}
          placeholder={t('goals.titlePlaceholder')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus
        />
        {errorLine('title')}
      </div>

      <div>
        <div className="text-[0.625rem] uppercase tracking-wider text-text-muted mb-1">{t('goals.type')}</div>
        <div className="grid grid-cols-3 gap-1.5">
          {GOAL_TYPES.map((gt) => {
            const m = GOAL_TYPE_LABELS[gt];
            return (
              <button
                key={gt}
                type="button"
                onClick={() => onPickType(gt)}
                className={`chip text-[0.6875rem] ${goalType === gt ? 'chip-on' : ''}`}
              >
                {/* NCC#353: `icon` is a Glyph name, not a character to print. */}
                <Glyph name={m.icon} size={12} className="inline-block shrink-0 align-[-2px] mr-1" />
                {t(`goalTypes.${gt}`, { defaultValue: m.label })}
              </button>
            );
          })}
        </div>
      </div>

      {isChecklist ? (
        <div className="text-[0.625rem] text-text-muted">{t('roadmaps.checklistHint')}</div>
      ) : (
        <div>
          <div className="text-[0.625rem] uppercase tracking-wider text-text-muted mb-1">
            {t('goals.target')} {meta.unit ? `(${meta.unit})` : ''}
          </div>
          <input
            className="input"
            data-field="target"
            {...invalid('target')}
            inputMode="decimal"
            placeholder={String(defaultTargetValue(goalType, gradeScale))}
            value={targetValue}
            onChange={(e) => setTargetValue(e.target.value)}
          />
          {errorLine('target')}
          {goalType === 'task_count' && (
            <div className="text-[0.625rem] text-text-muted mt-1">{t('roadmaps.linkedHint')}</div>
          )}
        </div>
      )}

      {needsExercise && (
        <div>
          <div className="text-[0.625rem] uppercase tracking-wider text-text-muted mb-1">
            {t('goals.exerciseName')}
          </div>
          <input
            className="input"
            data-field="exercise"
            {...invalid('exercise')}
            placeholder={t('goals.exercisePlaceholder')}
            value={exerciseName}
            onChange={(e) => setExerciseName(e.target.value)}
            autoCapitalize="words"
          />
          {errorLine('exercise')}
          <div className="text-[0.625rem] text-text-muted mt-1">
            {t('goals.exerciseHint')}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="text-[0.625rem] uppercase tracking-wider text-text-muted mb-1">
            {t('goals.startDate')}
          </div>
          <input
            type="date"
            className="input"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          {isCumulative && (
            <div className="text-[0.5625rem] text-text-muted mt-1">
              {t('goals.startHint')}
            </div>
          )}
        </div>
        <div>
          <div className="text-[0.625rem] uppercase tracking-wider text-text-muted mb-1">
            {t('goals.targetDate')} {goalType === 'lift_pr' || goalType === 'gpa' ? t('goals.optional') : ''}
          </div>
          <input
            type="date"
            className="input"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
          />
        </div>
      </div>

      {roadmaps.length > 0 && (
        <PickerField
          label={t('roadmaps.field')}
          value={roadmapId}
          options={[{ value: '', label: t('roadmaps.none') }, ...roadmapOptions(roadmaps)]}
          onChange={setRoadmapId}
        />
      )}

      <div className="flex gap-2">
        <button className="btn flex-1" onClick={save}>
          {initial ? t('common.save') : t('common.add')}
        </button>
        <button className="btn-ghost flex-1" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
