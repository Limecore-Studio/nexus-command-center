import { lazy, Suspense, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import AppHeader from '../../components/AppHeader';
import StatCard from '../../components/StatCard';
import { RowActions } from '../../components/kit/Menu';
import ShareModal from '../../components/ShareModal';
import HeatmapCalendar from '../../components/HeatmapCalendar';
import { deleteWithUndo, useUndoStore } from '../../store/useUndoStore';
import { haptic } from '../../lib/haptic';
import { useTaskStore, TaskFilter } from '../../store/useTaskStore';
import { useSessionStore } from '../../store/useSessionStore';
import { isOverdue, isToday, formatShortDate, localDateKey, formatLocale } from '../../utils/formatters';
import { Task } from '../../types/tasks';
import { SHARING_ENABLED, listTaskShares, shareTaskByEmail, revokeTaskShare } from '../../lib/sharing';
import Glyph from '../../components/Glyph';
import { Check, ListChecks } from 'lucide-react';
import { EmptyState } from '../../components/kit/Layout';

// v1.24 (NCC#425): the task form, a sheet over this list.
const TaskFormSheet = lazy(() => import('./TaskFormSheet'));

const filterKeys: { key: TaskFilter; labelKey: string }[] = [
  { key: 'all', labelKey: 'tasks.filterAll' },
  { key: 'today', labelKey: 'tasks.filterToday' },
  { key: 'overdue', labelKey: 'tasks.filterOverdue' },
  { key: 'done', labelKey: 'tasks.filterDone' },
];

export default function TasksOverview() {
  const { t } = useTranslation();
  const tasks = useTaskStore((s) => s.tasks);
  const filter = useTaskStore((s) => s.filter);
  const setFilter = useTaskStore((s) => s.setFilter);
  const toggleCompleteRaw = useTaskStore((s) => s.toggleComplete);
  // v1.22 (limecore#130): checking a task off is the user's own action.
  const toggleComplete = (id: string) => {
    haptic.light();
    return toggleCompleteRaw(id);
  };
  const deleteTask = useTaskStore((s) => s.deleteTask);
  const currentUserId = useSessionStore((s) => s.user?.id);
  const [sharing, setSharing] = useState<Task | null>(null);

  // v1.22 (NCC#293): a deleted task is hidden while its Undo waits.
  const undoHidden = useUndoStore((s) => s.hidden);
  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (undoHidden.has(t.id)) return false;
      if (filter === 'today') return !t.completed && t.dueDate && isToday(t.dueDate);
      if (filter === 'overdue') return !t.completed && t.dueDate && isOverdue(t.dueDate);
      if (filter === 'done') return t.completed;
      return true;
    });
  }, [tasks, filter, undoHidden]);

  const groups = useMemo(() => {
    const overdue: Task[] = [];
    const today: Task[] = [];
    const upcoming: Task[] = [];
    const done: Task[] = [];
    for (const t of filtered) {
      if (t.completed) {
        done.push(t);
      } else if (t.dueDate && isOverdue(t.dueDate)) {
        overdue.push(t);
      } else if (t.dueDate && isToday(t.dueDate)) {
        today.push(t);
      } else {
        upcoming.push(t);
      }
    }
    return { overdue, today, upcoming, done };
  }, [filtered]);

  const dueToday = tasks.filter((t) => !t.completed && t.dueDate && isToday(t.dueDate)).length;
  const overdueCount = tasks.filter((t) => !t.completed && t.dueDate && isOverdue(t.dueDate)).length;

  // Heatmap: completed-tasks-per-day. We have no completedAt field, so we
  // use updatedAt as a proxy when completed=true. Imperfect — editing a
  // task's title would move it — but the best signal available without a
  // schema change. Most users finish what they edit, so the noise is low.
  const completedByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (!t.completed) continue;
      const key = localDateKey(new Date(t.updatedAt));
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [tasks]);

  // ?task=new or ?task=<id> opens the form over the list; /tasks/add redirects here.
  const [params, setParams] = useSearchParams();
  const formFor = params.get('task');
  const openForm = (id: string | null) => setParams({ task: id ?? 'new' });
  const closeForm = () => setParams({}, { replace: true });
  const onEdit = (id: string) => openForm(id);
  const onShare = (task: Task) => setSharing(task);

  const itemProps = (t: Task) => ({
    task: t,
    onToggle: toggleComplete,
    onEdit,
    onDelete: (id: string) => deleteWithUndo(id, tasks.find((x) => x.id === id)?.title ?? '', () => deleteTask(id)),
    onShare,
    sharedFromOther: !!(t.ownerId && currentUserId && t.ownerId !== currentUserId),
  });

  return (
    // v1.24 (NCC#425): capped at 1,200 px like the other dashboards.
    <div className="desktop:max-w-[75rem] desktop:mx-auto">
      <AppHeader
        title={t('nav.tasks')}
        action={
          <button
            data-add
            onClick={() => openForm(null)}
            className="chip press-spring"
          >
            + {t('tasks.new')}
          </button>
        }
      />
      {/* v1.9 Item 14 — desktop arrangement. Below 1201px this is the same
          single `space-y-3` stack it has always been. Above it, the task-group
          cards tile two-up while the things that are controls or summaries for
          the whole screen — the stat row, the year heatmap, the filter chips —
          span both columns, because splitting those across a column boundary
          would read as two unrelated widgets. */}
      <div className="space-y-3 desktop:space-y-0 desk-grid">
        <div className="grid grid-cols-2 gap-2 desk-span">
          <StatCard value={dueToday} label={t('tasks.dueToday')} highlight />
          <StatCard
            value={overdueCount}
            label={t('tasks.overdue')}
            sub={overdueCount > 0 ? t('tasks.actionNeeded') : t('tasks.allClear')}
            tone={overdueCount > 0 ? 'danger' : 'success'}
          />
        </div>

        {/* v2 (NCC#463): the Braindump has no tab; it used to open only from its Home widget. */}
        <nav className="panel desk-span">
          <Link to="/braindump" className="flex items-center gap-3 px-4 py-3 press-spring">
            <Glyph name="sparkle" size={15} className="text-text-muted" />
            <span className="flex-1 text-sm font-heading font-semibold">{t('domains.braindump')}</span>
            <span className="text-text-faint rtl:rotate-180" aria-hidden>›</span>
          </Link>
        </nav>

        {tasks.some((t) => t.completed) && (
          <div className="card desk-span">
            <div className="flex items-center justify-between mb-2">
              <span className="font-heading font-semibold text-sm">{t('tasks.completionStreak')}</span>
              <span className="text-[0.5625rem] uppercase tracking-wider text-text-muted">{t('tasks.days365')}</span>
            </div>
            <HeatmapCalendar data={completedByDay} tint="primary" unit="task" />
          </div>
        )}

        <div className="flex gap-2 overflow-x-auto no-scrollbar desk-span">
          {/* v1.24 (NCC#425): the selected filter carries a check as well as
              the accent underline, so it doesn't rest on colour alone. */}
          {filterKeys.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={`chip flex-shrink-0 inline-flex items-center gap-1 ${filter === f.key ? 'chip-on' : ''}`}
            >
              {filter === f.key && <Check size={14} aria-hidden="true" />}
              {t(f.labelKey)}
            </button>
          ))}
        </div>

        {groups.overdue.length > 0 && (
          <div className="card">
            <div className="text-[0.625rem] font-heading font-semibold uppercase tracking-wider text-danger mb-2">
              {t('tasks.overdue')}
            </div>
            {groups.overdue.map((t) => (
              <TaskItem key={t.id} {...itemProps(t)} />
            ))}
          </div>
        )}

        {groups.today.length > 0 && (
          <div className="card">
            <div className="text-[0.625rem] font-heading font-semibold uppercase tracking-wider text-warning mb-2">
              {t('tasks.filterToday')}
            </div>
            {groups.today.map((t) => (
              <TaskItem key={t.id} {...itemProps(t)} />
            ))}
          </div>
        )}

        {groups.upcoming.length > 0 && (
          <div className="card">
            <div className="text-[0.625rem] font-heading font-semibold uppercase tracking-wider text-text-muted mb-2">
              {t('tasks.upcoming')}
            </div>
            {groups.upcoming.map((t) => (
              <TaskItem key={t.id} {...itemProps(t)} />
            ))}
          </div>
        )}

        {groups.done.length > 0 && filter === 'done' && (
          <div className="card">
            <div className="text-[0.625rem] font-heading font-semibold uppercase tracking-wider text-success mb-2">
              {t('tasks.completed')}
            </div>
            {groups.done.map((t) => (
              <TaskItem key={t.id} {...itemProps(t)} />
            ))}
          </div>
        )}

        {/* v1.24 (NCC#425): B6 empty state, right under the filters. Its
            button opens the same New task form as "+ New". */}
        {filtered.length === 0 && (
          <div className="card desk-span">
            <EmptyState
              icon={<ListChecks size={28} aria-hidden="true" />}
              text={filter === 'all' ? t('tasks.emptyAll') : t('tasks.emptyFilter')}
              actionLabel={t('tasks.newTask')}
              onAction={() => openForm(null)}
            />
          </div>
        )}
      </div>
      {formFor && (
        <Suspense fallback={null}>
          <TaskFormSheet key={formFor} editId={formFor === 'new' ? null : formFor} onClose={closeForm} />
        </Suspense>
      )}
      {sharing && (
        <ShareModal
          title={t('tasks.shareTitle', { title: sharing.title })}
          subjectId={sharing.id}
          onClose={() => setSharing(null)}
          list={listTaskShares}
          invite={shareTaskByEmail}
          revoke={revokeTaskShare}
        />
      )}
    </div>
  );
}

function TaskItem({
  task,
  onToggle,
  onEdit,
  onDelete,
  onShare,
  sharedFromOther,
}: {
  task: Task;
  onToggle: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onShare: (t: Task) => void;
  sharedFromOther: boolean;
}) {
  const { t } = useTranslation();
  const tagText =
    task.completed
      ? { text: t('tasks.done'), tone: 'green' }
      : task.dueDate && isOverdue(task.dueDate)
      ? { text: formatShortDate(task.dueDate), tone: 'red' }
      : task.dueDate && isToday(task.dueDate)
      ? { text: timeOf(task.dueDate), tone: 'amber' }
      : task.dueDate
      ? { text: formatShortDate(task.dueDate), tone: 'muted' }
      : null;

  const toneClasses: Record<string, string> = {
    red: 'bg-danger/15 text-danger border-danger/30',
    green: 'bg-success/15 text-success border-success/30',
    amber: 'bg-warning/15 text-warning border-warning/30',
    muted: 'bg-surface2 text-text-muted border-border',
  };

  return (
    <div className="flex items-center gap-2 min-h-12">
      <button
        type="button"
        role="checkbox"
        aria-checked={task.completed}
        onClick={() => onToggle(task.id)}
        className="tick"
        aria-label={task.title}
      >
        <Glyph name="check" size={14} />
      </button>
      {/* A phone puts the tags on a second line (NCC#526); wider screens keep them beside the title. */}
      <span className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-x-2 gap-y-0.5 py-1">
        <span dir="auto" className={`user-text sm:flex-1 min-w-0 text-sm truncate ${task.completed ? 'line-through text-text-muted' : ''}`}>
          {task.title}
        </span>
        {/* v2 (NCC#450, #130): the task's own tags, as typed. */}
        {task.tags && task.tags.length > 0 && (
          <span className="flex items-center gap-1 min-w-0 sm:shrink-0">
            {task.tags.slice(0, 2).map((tag) => (
              <span key={tag} dir="auto" className="user-text text-[0.625rem] px-1.5 py-0.5 rounded-sm bg-surface2 text-text-muted border border-border max-w-[7rem] truncate">
                {tag}
              </span>
            ))}
            {task.tags.length > 2 && <span className="text-[0.625rem] text-text-muted">+{task.tags.length - 2}</span>}
          </span>
        )}
      </span>
      {sharedFromOther && (
        <span className="text-[0.5625rem] px-1.5 py-0.5 rounded-sm bg-primary/15 text-primary border border-primary/30 whitespace-nowrap">
          {t('tasks.shared')}
        </span>
      )}
      {tagText && (
        <span className={`text-[0.625rem] px-1.5 py-0.5 rounded-sm border whitespace-nowrap ${toneClasses[tagText.tone]}`}>
          {tagText.text}
        </span>
      )}
      <RowActions
        label={task.title}
        onShare={SHARING_ENABLED && !sharedFromOther ? () => onShare(task) : undefined}
        onEdit={() => onEdit(task.id)}
        onDelete={!sharedFromOther ? () => onDelete(task.id) : undefined}
      />
    </div>
  );
}

function timeOf(iso: string): string {
  return new Intl.DateTimeFormat(formatLocale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
