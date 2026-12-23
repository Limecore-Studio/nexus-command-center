import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import TemplateChips from '../../components/TemplateChips';
import { FormSheet } from '../../components/kit/Overlay';
import { TextField, ChipGroup } from '../../components/kit/Fields';
import { DateField, PickerField, TimeField } from '../../components/kit/Pickers';
import { deleteWithUndo, showNotice } from '../../store/useUndoStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useGoalsStore } from '../../store/useGoalsStore';
import { formatTags, parseTags } from '../../lib/taskTags';
import { useTemplatesStore } from '../../store/useTemplatesStore';
import { useShellTier } from '../../lib/useShell';
import { joinDue, splitDue } from '../../lib/taskDue';
import { priorityOptions } from '../../lib/priority';
import type { TaskCategory, TaskPriority } from '../../types/tasks';
import '../../i18n/lazy/forms'; // frm.*
import '../../i18n/lazy/roadmaps'; // roadmaps.*
import { useQueuesNow } from '../../lib/useQueuesNow';

const CATEGORIES: { value: TaskCategory; key: string }[] = [
  { value: 'study', key: 'addtask.catStudy' },
  { value: 'personal', key: 'addtask.catPersonal' },
  { value: 'finance', key: 'addtask.catFinance' },
  { value: 'work', key: 'addtask.catWork' },
];

/**
 * v1.24 (NCC#425): New task and Edit task as one kit form. Full screen on the
 * phone with Cancel and Save in the bottom bar (no top-bar Save: not decided),
 * a side sheet over the task list wider up. "+ New", the FAB's Task tab and
 * the empty state's button all land here.
 */
export default function TaskFormSheet({ editId, onClose }: { editId: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const queuesNow = useQueuesNow();
  const tier = useShellTier();
  const task = useTaskStore((s) => (editId ? s.tasks.find((x) => x.id === editId) : undefined));
  const addTask = useTaskStore((s) => s.addTask);
  const updateTask = useTaskStore((s) => s.updateTask);
  const deleteTask = useTaskStore((s) => s.deleteTask);
  const goals = useGoalsStore((s) => s.goals);
  const templates = useTemplatesStore((s) => s.tasks);
  const refreshTemplates = useTemplatesStore((s) => s.refresh);

  const initial = useMemo(() => {
    const due = splitDue(task?.dueDate);
    return {
      title: task?.title ?? '',
      date: due.date,
      time: due.time,
      priority: (task?.priority ?? 'medium') as TaskPriority,
      category: (task?.category ?? 'personal') as TaskCategory,
      notes: task?.notes ?? '',
      goalId: task?.goalId ?? '',
      tags: formatTags(task?.tags),
    };
  }, [task]);
  const [form, setForm] = useState(initial);
  const [seeded, setSeeded] = useState(initial);
  // The task can arrive after the sheet opens (cold start on a notification).
  if (seeded !== initial && form === seeded) {
    setSeeded(initial);
    setForm(initial);
  }
  const [tried, setTried] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const dirty = JSON.stringify(form) !== JSON.stringify(seeded);

  useEffect(() => {
    void refreshTemplates();
  }, [refreshTemplates]);

  // v2 (NCC#450, #129): only goals a task can count towards, and the one it is
  // already linked to even when that has been completed since.
  const goalOptions = useMemo(
    () => [
      { value: '', label: t('roadmaps.noGoal') },
      ...goals
        .filter((g) => (g.goalType === 'task_checklist' || g.goalType === 'task_count') && (!g.completed || g.id === form.goalId))
        .map((g) => ({ value: g.id, label: g.title })),
    ],
    [goals, form.goalId, t],
  );

  const titleError = tried && !form.title.trim() ? t('frm.enterTitle') : undefined;

  const submit = async () => {
    setTried(true);
    if (!form.title.trim()) return false;
    const payload = {
      title: form.title.trim(),
      dueDate: joinDue(form.date, form.time),
      priority: form.priority,
      category: form.category,
      notes: form.notes.trim() || undefined,
      // undefined = never set, so the push leaves the column out; clearing a
      // link or the tags the task had is pushed (null / []), see Task.goalId.
      goalId: form.goalId || (task?.goalId ? null : task?.goalId),
      tags: parseTags(form.tags).length ? parseTags(form.tags) : task?.tags?.length ? [] : task?.tags,
    };
    if (editId) await updateTask(editId, payload);
    else {
      await addTask(payload);
      showNotice(t('frm.taskAdded'));
    }
    onClose();
  };

  return (
    <FormSheet
      title={editId ? t('addtask.editTitle') : t('addtask.newTitle')}
      variant={tier === 'phone' ? 'full' : 'side'}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={editId ? t('addtask.saveChanges') : t('addtask.saveTask')}
      dirty={dirty}
      deleteLabel={editId ? t('addtask.deleteTask') : undefined}
      onDelete={
        editId
          ? () => {
              deleteWithUndo(editId, form.title, () => deleteTask(editId));
              onClose();
            }
          : undefined
      }
      deleteConfirm={false}
    >
      <div className="flex flex-col gap-4">
        {!editId && templates.length > 0 && (
          <TemplateChips
            templates={templates}
            onPick={(tp) =>
              setForm((f) => ({ ...f, title: tp.title, priority: tp.priority, category: tp.category ?? f.category }))
            }
            label={(tp) => <span dir="auto" className="user-text truncate max-w-[180px]">{tp.title}</span>}
          />
        )}
        <TextField
          label={t('addtask.taskName')}
          placeholder={t('addtask.taskNamePlaceholder')}
          value={form.title}
          onChange={(v) => set('title', v)}
          error={titleError}
          data-autofocus={editId ? undefined : true}
        />
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <DateField
            label={t('frm.dueDate')}
            value={form.date}
            onChange={(d) => setForm((f) => ({ ...f, date: d, time: f.time || '09:00' }))}
          />
          <TimeField label={t('frm.dueTime')} value={form.time} onChange={(v) => set('time', v)} />
        </div>
        <ChipGroup label={t('frm.priority')} value={form.priority} onChange={(v) => set('priority', v)} options={priorityOptions(t)} />
        <ChipGroup
          label={t('addtask.category')}
          value={form.category}
          onChange={(v) => set('category', v)}
          options={CATEGORIES.map((c) => ({ value: c.value, label: t(c.key) }))}
        />
        <TextField
          label={t('roadmaps.tagsField')}
          placeholder={t('roadmaps.tagsPlaceholder')}
          helper={t('roadmaps.tagsHelper')}
          value={form.tags}
          onChange={(v) => set('tags', v)}
        />
        {goalOptions.length > 1 && (
          <PickerField
            label={t('roadmaps.goalField')}
            // A link to a deleted goal reads as none (NCC#481).
            value={goalOptions.some((o) => o.value === form.goalId) ? form.goalId : ''}
            options={goalOptions}
            onChange={(v) => set('goalId', v)}
            helper={t('roadmaps.goalHelper')}
          />
        )}
        <TextField
          label={t('addtask.notes')}
          placeholder={t('addtask.notesPlaceholder')}
          multiline
          value={form.notes}
          onChange={(v) => set('notes', v)}
        />
        {queuesNow && <p className="text-xs text-text-muted">{t('addtask.queued')}</p>}
      </div>
    </FormSheet>
  );
}
