// v2 (NCC#450, #131): the Roadmaps part of the Goals screen. A roadmap is an
// ordered list of goals; each goal can carry tasks (Task.goalId). The goal
// rows themselves are Goals.tsx's own, passed in as `renderGoal`, so a goal
// looks and works the same inside a roadmap as outside one.

import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react';
import { RowActions, type MenuItem } from '../../components/kit/Menu';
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

/** A thin bar for "n of m". */
function Bar({ percent, label }: { percent: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className="goal-bar"
    >
      <div className="h-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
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
        className="flex items-center gap-2 min-h-11 text-xs text-text-muted active:text-text"
      >
        <span className="underline underline-offset-2">
          {open
            ? t('roadmaps.hideTasks')
            : linked.length
              ? t('roadmaps.showCount', { count: linked.length })
              : t('roadmaps.showTasks')}
        </span>
        <span>{t('roadmaps.tasksDone', { done, total: linked.length })}</span>
      </button>
      {open && (
        <div className="mt-1">
          {linked.length === 0 && <div className="text-xs text-text-muted">{t('roadmaps.noTasks')}</div>}
          {linked.map((task) => (
            <div key={task.id} className="flex items-center gap-2 min-h-12 text-sm">
              <button
                type="button"
                role="checkbox"
                aria-checked={task.completed}
                aria-label={task.title}
                onClick={() => void toggleComplete(task.id)}
                className="tick ms-3"
              >
                <Check size={14} aria-hidden="true" />
              </button>
              <span dir="auto" className={`user-text truncate ${task.completed ? 'line-through text-text-muted' : ''}`}>{task.title}</span>
            </div>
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
  renderGoal: (g: Goal, extra: MenuItem[]) => ReactNode;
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
    const from = document.activeElement as HTMLElement | null;
    await commitPendingDelete();
    await moveGoal(roadmap.id, goalId, direction);
    // The row moved in the page, which drops its focus: give it back.
    requestAnimationFrame(() => from?.focus());
  };
  const actionsFor = (goalId: string, i: number): MenuItem[] => [
    ...(i > 0 ? [{ label: t('roadmaps.moveUp'), onSelect: () => void move(goalId, -1), mark: <ArrowUp size={18} aria-hidden="true" /> }] : []),
    ...(i < inRoadmap.length - 1
      ? [{ label: t('roadmaps.moveDown'), onSelect: () => void move(goalId, 1), mark: <ArrowDown size={18} aria-hidden="true" /> }]
      : []),
    { label: t('roadmaps.takeOut'), onSelect: () => void setGoalRoadmap(goalId, null), mark: <X size={18} aria-hidden="true" /> },
  ];

  return (
    <section className="card space-y-2" aria-label={roadmap.title}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 dir="auto" className="user-text font-heading font-semibold text-sm truncate">{roadmap.title}</h2>
          <div className="text-xs text-text-muted">{progress.total > 0 ? summary : t('roadmaps.noGoals')}</div>
        </div>
        <RowActions label={roadmap.title} onEdit={onEdit} onDelete={() => void remove()} />
      </div>

      {progress.total > 0 && (
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <Bar percent={progress.percent} label={summary} />
          </div>
          <span className="text-xs text-text-muted whitespace-nowrap">{formatPercent(Math.round(progress.percent), 0)}</span>
        </div>
      )}
      {next ? (
        <div className="text-xs text-text-muted truncate">{t('roadmaps.next', { title: next.title })}</div>
      ) : progress.total > 0 ? (
        <div className="text-xs text-success">{t('roadmaps.allDone')}</div>
      ) : null}

      <ol className="space-y-0">
        {inRoadmap.map((g, i) => (
          <li key={g.id} className="border-t border-border/40 first:border-0">
            <div className="flex items-start gap-2">
              <span className="text-xs text-text-muted w-4 pt-5 text-end shrink-0" aria-hidden="true">
                {i + 1}
              </span>
              <div className="flex-1 min-w-0">{renderGoal(g, actionsFor(g.id, i))}</div>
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
