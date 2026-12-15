'use client';

import { useEffect, useState, FormEvent } from 'react';
import { Task, Project, ProjectMember } from '@/types';
import { TaskService } from '@/services/task.service';
import { ProjectService } from '@/services/project.service';
import { showToast } from '@/components/ui/Toast';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import DatePicker from '@/components/ui/DatePicker';
import { Select, Textarea } from '@/components/ui/index';
import { formatDate } from '@/utils/date';

interface TaskFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (task: Task) => void;
  initial?: Task | null;
  projects: Project[];
  defaultProjectId?: number;
  /** Members of the task's project. When omitted, the form loads members for the selected project itself. */
  members?: ProjectMember[];
  allowProjectSelection?: boolean;
}

function getFormValues(
  initial: TaskFormProps['initial'],
  defaultProjectId: number | undefined,
  projects: Project[],
  members: ProjectMember[],
) {
  const projectId = String(initial?.project_id || defaultProjectId || projects[0]?.id || '');
  const project = projects.find((item) => String(item.id) === projectId);
  const projectStart = project?.start_date?.slice(0, 10);
  const projectEnd = project?.end_date?.slice(0, 10);
  let dueDate = initial?.due_date?.slice(0, 10) || '';

  if ((projectStart && dueDate < projectStart) || (projectEnd && dueDate > projectEnd)) {
    dueDate = '';
  }

  return {
    project_id: projectId,
    title: initial?.title || '',
    description: initial?.description || '',
    priority: initial?.priority || 'MEDIUM',
    status: initial?.status || 'TODO',
    due_date: dueDate,
    // If the assignee is no longer a project member, show and submit "Unassigned" consistently.
    assigned_to: initial?.assigned_to && (members.length === 0 || members.some((m) => m.id === initial.assigned_to))
      ? String(initial.assigned_to)
      : '',
  };
}

type FormValues = ReturnType<typeof getFormValues>;

/** Viewers cannot work on tasks, so they are never assignees. */
function assignableMembers(members: ProjectMember[] | undefined): ProjectMember[] {
  return (members ?? []).filter((member) => member.role !== 'VIEWER');
}

function toPayload(form: FormValues, isEdit: boolean): Partial<Task> {
  return {
    project_id:  Number(form.project_id),
    title:       form.title.trim(),
    description: form.description || null,
    priority:    form.priority as Task['priority'],
    status:      isEdit ? form.status as Task['status'] : 'TODO',
    due_date:    form.due_date || null,
    assigned_to: form.assigned_to ? Number(form.assigned_to) : null,
  };
}

export default function TaskForm({
  isOpen,
  onClose,
  onSuccess,
  initial,
  projects,
  defaultProjectId,
  members: membersProp,
  allowProjectSelection = true,
}: TaskFormProps) {
  const isEdit = Boolean(initial);
  const [loadedMembers, setLoadedMembers] = useState<{ projectId: string; members: ProjectMember[] } | null>(null);

  const [form, setForm] = useState(() => getFormValues(initial, defaultProjectId, projects, assignableMembers(membersProp)));
  // The values the form opened with; an edit only sends fields that differ from these,
  // so it cannot undo changes another person made to other fields meanwhile.
  const [baseline, setBaseline] = useState<FormValues>(form);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState('');
  const projectRangesKey = projects.map((project) => `${project.id}:${project.start_date || ''}:${project.end_date || ''}`).join('|');

  // Reset when the form opens or its task/project date ranges change; the range key avoids resets caused only by a new array identity.
  useEffect(() => {
    if (!isOpen) return;
    const values = getFormValues(initial, defaultProjectId, projects, assignableMembers(membersProp));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Resetting form fields when the modal opens.
    setForm(values);
    setBaseline(values);
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- See the comment above the effect.
  }, [isOpen, initial?.id, defaultProjectId, projectRangesKey]);

  // Without a members prop (Dashboard, All tasks) load members of the selected project,
  // so the assignee can be chosen on create and changed or cleared when moving a task.
  useEffect(() => {
    if (!isOpen || membersProp || !form.project_id) return;
    let cancelled = false;
    const projectId = form.project_id;
    ProjectService.getMembers(Number(projectId))
      .then((res) => {
        if (cancelled) return;
        const list = (res.success && res.data ? res.data : []).filter((member) => member.role !== 'VIEWER');
        setLoadedMembers({ projectId, members: list });
        // An assignee who is not in this project's team cannot be kept.
        setForm((prev) => prev.project_id === projectId && prev.assigned_to && !list.some((m) => String(m.id) === prev.assigned_to)
          ? { ...prev, assigned_to: '' }
          : prev);
      })
      .catch(() => { if (!cancelled) setLoadedMembers({ projectId, members: [] }); });
    return () => { cancelled = true; };
  }, [isOpen, membersProp, form.project_id]);

  // Viewers cannot work on tasks, so they are not offered as assignees.
  const members = (membersProp
    ?? (loadedMembers && loadedMembers.projectId === form.project_id ? loadedMembers.members : []))
    .filter((member) => member.role !== 'VIEWER');

  const selectedProject = projects.find((project) => String(project.id) === form.project_id);
  const projectStartDate = selectedProject?.start_date?.slice(0, 10);
  const projectEndDate = selectedProject?.end_date?.slice(0, 10);

  function handleChange(key: string, value: string) {
    if (key === 'project_id') {
      const nextProject = projects.find((project) => String(project.id) === value);
      const nextStart = nextProject?.start_date?.slice(0, 10);
      const nextEnd = nextProject?.end_date?.slice(0, 10);
      setForm((prev) => ({
        ...prev,
        project_id: value,
        due_date: (nextStart && prev.due_date < nextStart) || (nextEnd && prev.due_date > nextEnd)
          ? ''
          : prev.due_date,
      }));
      setError('');
      return;
    }
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!form.title.trim()) { setError('Task title is required.'); return; }
    if (!form.project_id)   { setError('Please select a project.'); return; }
    if (form.due_date && projectStartDate && form.due_date < projectStartDate) {
      setError(`Due date must be on or after ${formatDate(projectStartDate)}.`);
      return;
    }
    if (form.due_date && projectEndDate && form.due_date > projectEndDate) {
      setError(`Due date must be on or before ${formatDate(projectEndDate)}.`);
      return;
    }

    setLoading(true);
    try {
      const payload = toPayload(form, isEdit);
      let res;
      if (isEdit) {
        const original = toPayload(baseline, true);
        // A stale assignee is shown as "Unassigned"; make sure saving clears it on the server too.
        if (!form.assigned_to && initial!.assigned_to) original.assigned_to = initial!.assigned_to;
        const changes = Object.fromEntries(
          (Object.keys(payload) as (keyof typeof payload)[])
            .filter((key) => payload[key] !== original[key])
            .map((key) => [key, payload[key]]),
        ) as Partial<Task>;
        if (Object.keys(changes).length === 0) {
          onClose();
          return;
        }
        res = await TaskService.update(initial!.id, { ...changes, expected_version: initial!.version });
      } else {
        res = await TaskService.create(payload);
      }

      if (res.success && res.data) {
        showToast(isEdit ? 'Task updated.' : 'Task created.', 'success');
        onSuccess(res.data);
        onClose();
      } else {
        setError(res.message || 'Failed.');
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  const projectOptions = projects.map((p) => ({ value: String(p.id), label: p.name }));
  const priorityOptions = [
    { value: 'LOW',    label: 'Low'    },
    { value: 'MEDIUM', label: 'Medium' },
    { value: 'HIGH',   label: 'High'   },
  ];
  const statusOptions = [
    { value: 'TODO',        label: 'To Do'       },
    { value: 'IN_PROGRESS', label: 'In Progress' },
    { value: 'COMPLETED',   label: 'Completed'   },
  ];
  const currentStatusOption = statusOptions.find((option) => option.value === form.status) || statusOptions[0];
  const editableStatusOptions = !isEdit
    ? [{ value: 'TODO', label: 'To Do' }]
    : initial?.current_user_project_role === 'MANAGER'
      ? statusOptions
      : initial?.current_user_project_role === 'MEMBER'
        ? statusOptions.filter((option) => option.value === 'IN_PROGRESS' || option.value === form.status)
        : [currentStatusOption];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? 'Edit Task' : 'New Task'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {allowProjectSelection && (
          <Select
            id="task-project"
            label="Project *"
            value={form.project_id}
            options={projectOptions}
            onChange={(e) => handleChange('project_id', e.target.value)}
          />
        )}
        <Input
          id="task-title"
          label="Task Title *"
          placeholder="e.g. Design homepage wireframes"
          value={form.title}
          onChange={(e) => handleChange('title', e.target.value)}
          required
        />
        {members.length > 0 && <Select id="task-assignee" label="Assign to" value={form.assigned_to} options={[{ value: '', label: 'Unassigned' }, ...members.map((member) => ({ value: String(member.id), label: `${member.name} (@${member.username})` }))]} onChange={(e) => handleChange('assigned_to', e.target.value)} />}
        <Textarea
          id="task-desc"
          label="Description"
          placeholder="Task details..."
          value={form.description || ''}
          onChange={(e) => handleChange('description', e.target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Select
            id="task-priority"
            label="Priority"
            value={form.priority}
            options={priorityOptions}
            onChange={(e) => handleChange('priority', e.target.value)}
          />
          <Select
            id="task-status"
            label="Status"
            value={form.status}
            options={editableStatusOptions}
            disabled={!isEdit || !initial?.current_user_project_role || initial.current_user_project_role === 'VIEWER'}
            onChange={(e) => handleChange('status', e.target.value)}
          />
        </div>
        <DatePicker
          id="task-due"
          label="Due Date"
          value={form.due_date || ''}
          min={projectStartDate}
          max={projectEndDate}
          onChange={(value) => handleChange('due_date', value)}
        />
        {(projectStartDate || projectEndDate) && (
          <p className="-mt-2 text-xs text-gray-400">
            {projectStartDate && projectEndDate
              ? `Choose a date between ${formatDate(projectStartDate)} and ${formatDate(projectEndDate)}.`
              : projectStartDate
                ? `Choose ${formatDate(projectStartDate)} or later.`
                : `Choose ${formatDate(projectEndDate)} or earlier.`}
          </p>
        )}

        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={loading}>
            {isEdit ? 'Save Changes' : 'Create Task'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
