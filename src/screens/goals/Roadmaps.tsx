// v2 (NCC#450, #131): the Roadmaps part of the Goals screen. A roadmap is an
// ordered list of goals; each goal can carry tasks (Task.goalId). The goal
// rows themselves are Goals.tsx's own, passed in as `renderGoal`, so a goal
// looks and works the same inside a roadmap as outside one.

import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { RowActions } from '../../components/kit/Menu';
import { useConfirm } from '../../components/ConfirmDialog';
import { TextField } from '../../components/kit/Fields';
import { FormSheet } from '../../components/kit/Overlay';
import { useShellTier } from '../../lib/useShell';
import { commitPendingDelete, deleteWithUndo, showNotice } from '../../store/useUndoStore';
import { useRoadmapsStore } from '../../store/useRoadmapsStore';
import { useTaskStore } from '../../store/useTaskStore';
import { linkedTasks } from '../../lib/goals';
import { goalsInRoadmap, nextGoal, roadmapProgress } from '../../lib/roadmaps';
import { formatPercent } from '../../utils/formatters';
import type { Goal, Roadmap } from '../../types/goals';
import '../../i18n/lazy/roadmaps'; // roadmaps.*
import '../../i18n/lazy/del'; // del.*
import '../../i18n/lazy/goalForm'; // goalForm.errRoadmapName, goalForm.roadmapAdded

const iconBtn =
  'w-8 h-8 inline-flex items-center justify-center rounded-sm border border-border text-text-muted active:bg-surface2 disabled:opacity-30';

/** A thin bar for "n of m". */
function Bar({ percent, label }: { percent: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className="h-1.5 rounded-full bg-surface2 overflow-hidden"
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// A goal's tasks: tick them off and add more without leaving the screen.
// ───────────────────────────────────────────────────────────────────────────

export function GoalTasks({ goal }: { goal: Goal }) {
  const { t } = useTranslation();
  const tasks = useTaskStore((s) => s.tasks);
  const addTask = useTaskStore((s) => s.addTask);
  const toggleComplete = useTaskStore((s) => s.toggleComplete);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const linked = useMemo(
    () => linkedTasks(goal.id, tasks).sort((a, b) => Number(a.completed) - Number(b.completed) || a.createdAt.localeCompare(b.createdAt)),
    [goal.id, tasks],
  );
  const done = linked.filter((x) => x.completed).length;

  const add = async () => {
    const title = draft.trim();
    if (!title) return;
    setDraft('');
    await addTask({ title, priority: 'medium', category: 'personal', goalId: goal.id });
  };

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="text-[0.625rem] text-text-muted underline-offset-2 active:text-text min-h-8"
      >
        {open ? t('roadmaps.hideTasks') : t('roadmaps.showTasks')} · {t('roadmaps.tasksDone', { done, total: linked.length })}
      </button>
      {open && (
        <div className="mt-1 space-y-1">
          {linked.length === 0 && <div className="text-[0.625rem] text-text-muted">{t('roadmaps.noTasks')}</div>}
          {linked.map((task) => (
            <label key={task.id} className="flex items-center gap-2 min-h-8 text-xs">
              <input type="checkbox" checked={task.completed} onChange={() => void toggleComplete(task.id)} className="shrink-0" />
              <span className={`truncate ${task.completed ? 'line-through text-text-muted' : ''}`}>{task.title}</span>
            </label>
          ))}
          <form
            className="flex gap-2 pt-1"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <input
              className="input flex-1 min-w-0"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t('roadmaps.addTaskPlaceholder')}
              aria-label={t('roadmaps.addTaskPlaceholder')}
            />
            <button type="submit" className="chip press-spring" disabled={!draft.trim()}>
              {t('roadmaps.addTask')}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Roadmap name form
// ───────────────────────────────────────────────────────────────────────────

export function RoadmapForm({ initial, onDone }: { initial: Roadmap | null; onDone: () => void }) {
  const { t } = useTranslation();
  const tier = useShellTier();
  const addRoadmap = useRoadmapsStore((s) => s.addRoadmap);
  const updateRoadmap = useRoadmapsStore((s) => s.updateRoadmap);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [tried, setTried] = useState(false);

  const submit = async () => {
    setTried(true);
    if (!title.trim()) return false;
    if (initial) await updateRoadmap(initial.id, { title });
    else {
      await addRoadmap({ title });
      showNotice(t('goalForm.roadmapAdded'));
    }
    onDone();
  };

  return (
    <FormSheet
      title={initial ? t('roadmaps.edit') : t('roadmaps.new')}
      variant={tier === 'phone' ? 'full' : 'side'}
      onClose={onDone}
      onSubmit={submit}
      submitLabel={initial ? t('common.save') : t('common.add')}
      dirty={title !== (initial?.title ?? '')}
    >
      <TextField
        label={t('roadmaps.name')}
        placeholder={t('roadmaps.namePlaceholder')}
        maxLength={200}
        value={title}
        onChange={setTitle}
        error={tried && !title.trim() ? t('goalForm.errRoadmapName') : undefined}
        data-autofocus
      />
    </FormSheet>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// One roadmap
// ───────────────────────────────────────────────────────────────────────────

export function RoadmapCard({
  roadmap,
  goals,
  renderGoal,
  onEdit,
  onAddGoal,
}: {
  roadmap: Roadmap;
  goals: Goal[];
  renderGoal: (g: Goal) => ReactNode;
  onEdit: () => void;
  onAddGoal: () => void;
}) {
  const { t } = useTranslation();
  const deleteRoadmap = useRoadmapsStore((s) => s.deleteRoadmap);
  const moveGoal = useRoadmapsStore((s) => s.moveGoal);
  const setGoalRoadmap = useRoadmapsStore((s) => s.setGoalRoadmap);
  const inRoadmap = goalsInRoadmap(roadmap.id, goals);
  const progress = roadmapProgress(roadmap.id, goals);
  const next = nextGoal(roadmap.id, goals);
  const summary = t('roadmaps.progress', { done: progress.done, total: progress.total });
  const confirm = useConfirm();

  // NCC#526: a roadmap with goals in it asks; an empty one goes at once.
  const remove = async () => {
    const count = inRoadmap.length;
    if (!count) deleteWithUndo(roadmap.id, roadmap.title, () => deleteRoadmap(roadmap.id));
    else if (await confirm({ title: t('del.title', { name: roadmap.title }), message: t('del.roadmapBody', { count }), confirmLabel: t('common.delete') }))
      await deleteRoadmap(roadmap.id);
  };
  // A goal waiting for its Undo window is made final first, so a move never
  // swaps places with a row that isn't shown.
  const move = async (goalId: string, direction: -1 | 1) => {
    await commitPendingDelete();
    await moveGoal(roadmap.id, goalId, direction);
  };

  return (
    <section className="card space-y-2" aria-label={roadmap.title}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-heading font-semibold text-sm truncate">{roadmap.title}</h2>
          <div className="text-[0.625rem] text-text-muted">{progress.total > 0 ? summary : t('roadmaps.noGoals')}</div>
        </div>
        <RowActions label={roadmap.title} onEdit={onEdit} onDelete={() => void remove()} />
      </div>

      {progress.total > 0 && (
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <Bar percent={progress.percent} label={summary} />
          </div>
          <span className="text-[0.625rem] text-text-muted whitespace-nowrap">{formatPercent(Math.round(progress.percent), 0)}</span>
        </div>
      )}
      {next ? (
        <div className="text-[0.625rem] text-text-muted truncate">{t('roadmaps.next', { title: next.title })}</div>
      ) : progress.total > 0 ? (
        <div className="text-[0.625rem] text-success">{t('roadmaps.allDone')}</div>
      ) : null}

      <ol className="space-y-0">
        {inRoadmap.map((g, i) => (
          <li key={g.id} className="border-t border-border/40 first:border-0">
            <div className="flex items-start gap-2">
              <span className="text-[0.625rem] text-text-muted w-4 pt-3 text-right shrink-0" aria-hidden="true">
                {i + 1}
              </span>
              <div className="flex-1 min-w-0">{renderGoal(g)}</div>
              <div className="flex flex-col gap-1 pt-2 shrink-0">
                <button type="button" className={iconBtn} disabled={i === 0} onClick={() => void move(g.id, -1)} aria-label={t('roadmaps.moveUp')} title={t('roadmaps.moveUp')}>
                  <ArrowUp size={14} aria-hidden="true" />
                </button>
                <button type="button" className={iconBtn} disabled={i === inRoadmap.length - 1} onClick={() => void move(g.id, 1)} aria-label={t('roadmaps.moveDown')} title={t('roadmaps.moveDown')}>
                  <ArrowDown size={14} aria-hidden="true" />
                </button>
                <button type="button" className={iconBtn} onClick={() => void setGoalRoadmap(g.id, null)} aria-label={t('roadmaps.takeOut')} title={t('roadmaps.takeOut')}>
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>

      <button type="button" onClick={onAddGoal} className="chip press-spring">
        + {t('roadmaps.addGoal')}
      </button>
    </section>
  );
}
