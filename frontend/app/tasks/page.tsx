'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { TaskService } from '@/services/task.service';
import { ProjectService } from '@/services/project.service';
import { Task, Project } from '@/types';
import { PageLoader, EmptyState, Select } from '@/components/ui/index';
import Card from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import TaskForm from '@/components/tasks/TaskForm';
import TaskBoard from '@/components/tasks/TaskBoard';
import { ConfirmDialog } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { formatDate } from '@/utils/date';
import { canCreateProjectTasks, canDeleteTask, canEditTask, getNextTaskStatus, getTaskStatusActionLabel } from '@/utils/taskPermissions';

const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'COMPLETED'];
const SEARCH_MAX = 100;

// useSearchParams needs a Suspense boundary for static rendering.
export default function TasksPage() {
  return (
    <Suspense fallback={null}>
      <TasksPageContent />
    </Suspense>
  );
}

function TasksPageContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tasks,    setTasks]    = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editing,  setEditing]  = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [delLoad,  setDelLoad]  = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');

  // Filters
  const [search,    setSearch]    = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  // Status and the dashboard's "completed since" period live in the URL, read reactively,
  // so links such as /tasks?status=COMPLETED work on client navigation too.
  const statusParam = searchParams.get('status') || '';
  const status = TASK_STATUSES.includes(statusParam) ? statusParam : '';
  const completedSinceParam = searchParams.get('completedSince') || '';
  const completedSinceDate = completedSinceParam ? new Date(completedSinceParam) : null;
  const completedSince = completedSinceDate && !Number.isNaN(completedSinceDate.getTime()) ? completedSinceParam : '';

  function setUrlFilters(next: { status?: string; completedSince?: string }) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value); else params.delete(key);
    }
    const query = params.toString();
    router.replace(query ? `/tasks?${query}` : '/tasks', { scroll: false });
  }
  // Changing the status filter by hand ends the dashboard's "this week" view.
  const setStatus = (value: string) => setUrlFilters({ status: value, completedSince: '' });
  const [priority,  setPriority]  = useState('');
  const [projectId, setProjectId] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    // Responses for a superseded query are ignored, so a slow earlier search
    // cannot replace the results of a newer one.
    let cancelled = false;
    Promise.all([
      TaskService.getAll({
        status: status || undefined,
        priority: priority || undefined,
        projectId: projectId || undefined,
        search: debouncedSearch || undefined,
        completedSince: completedSince || undefined,
      }),
      ProjectService.getAll(),
    ])
      .then(([tRes, pRes]) => {
        if (cancelled) return;
        if (!tRes.success) throw new Error(tRes.message);
        setTasks(tRes.data || []);
        if (pRes.success) setProjects(pRes.data || []);
        setLoadError('');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        setLoadError(message || 'Could not load tasks. Check your connection and try again.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [status, priority, projectId, debouncedSearch, completedSince, reloadKey]);

  function retryLoad() {
    setLoading(true);
    setLoadError('');
    setReloadKey((key) => key + 1);
  }

  function matchesFilters(task: Task) {
    const query = debouncedSearch.toLowerCase();
    return (!status || task.status === status)
      && (!priority || task.priority === priority)
      && (!projectId || String(task.project_id) === projectId)
      && (!completedSince || task.status === 'COMPLETED')
      && (!query || `${task.title} ${task.description || ''}`.toLowerCase().includes(query));
  }

  // Apply a created or changed task to the list while respecting the active filters,
  // then refresh from the server in the background so the list stays exact.
  function applyTaskChange(task: Task) {
    setTasks((prev) => {
      const exists = prev.some((item) => item.id === task.id);
      if (!matchesFilters(task)) return prev.filter((item) => item.id !== task.id);
      return exists ? prev.map((item) => (item.id === task.id ? task : item)) : [task, ...prev];
    });
    setReloadKey((key) => key + 1);
  }

  async function handleDelete() {
    if (!deleting) return;
    setDelLoad(true);
    try {
      await TaskService.delete(deleting.id);
      setTasks((prev) => prev.filter((t) => t.id !== deleting.id));
      showToast('Task deleted.', 'success');
    } catch {
      showToast('Failed to delete task.', 'error');
    } finally {
      setDelLoad(false);
      setDeleting(null);
    }
  }

  async function toggleStatus(task: Task) {
    const next = getNextTaskStatus(task);
    if (!next) return;
    try {
      const res = await TaskService.updateStatus(task.id, next);
      if (res.success && res.data) applyTaskChange(res.data);
    } catch {
      showToast('Failed to update status.', 'error');
    }
  }

  async function moveTask(task: Task, nextStatus: Task['status']) {
    try {
      const res = await TaskService.updateStatus(task.id, nextStatus);
      if (!res.success || !res.data) {
        showToast(res.message || 'Failed to update task status.', 'error');
        return;
      }
      applyTaskChange(res.data);
    } catch {
      showToast('Failed to update task status.', 'error');
    }
  }

  const priorityDot: Record<string, string> = {
    HIGH: 'bg-red-400', MEDIUM: 'bg-yellow-400', LOW: 'bg-green-400',
  };

  const groupedTasks = [
    { status: 'TODO', label: 'To do' },
    { status: 'IN_PROGRESS', label: 'In progress' },
    { status: 'COMPLETED', label: 'Completed' },
  ].map((group) => ({ ...group, tasks: tasks.filter((task) => task.status === group.status) }));
  const completedCount = tasks.filter((task) => task.status === 'COMPLETED').length;
  const inProgressCount = tasks.filter((task) => task.status === 'IN_PROGRESS').length;
  const todoCount = tasks.filter((task) => task.status === 'TODO').length;

  const statusOpts = [
    { value: '', label: 'All Statuses' },
    { value: 'TODO', label: 'To Do' },
    { value: 'IN_PROGRESS', label: 'In Progress' },
    { value: 'COMPLETED', label: 'Completed' },
  ];
  const priorityOpts = [
    { value: '', label: 'All Priorities' },
    { value: 'LOW', label: 'Low' },
    { value: 'MEDIUM', label: 'Medium' },
    { value: 'HIGH', label: 'High' },
  ];
  const projectOpts = [
    { value: '', label: 'All Projects' },
    ...projects.map((p) => ({ value: String(p.id), label: p.name })),
  ];
  const taskableProjects = projects.filter(canCreateProjectTasks);

  return (
    <DashboardLayout title="Tasks">
      <div className="animate-fade-in space-y-7">
        {/* Header */}
        <div className="page-intro flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="page-eyebrow">Stay on track</p>
            <h2 className="page-title">All tasks</h2>
            <p className="page-description">{tasks.length} matching task{tasks.length !== 1 ? 's' : ''}</p>
          </div>
          {taskableProjects.length > 0 && <Button size="lg" className="self-end sm:self-auto" onClick={() => { setEditing(null); setShowForm(true); }}><span aria-hidden="true">＋</span> New task</Button>}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: 'To do', value: todoCount, color: 'text-gray-700' },
            { label: 'In progress', value: inProgressCount, color: 'text-blue-700' },
            { label: 'Completed', value: completedCount, color: 'text-green-700' },
          ].map((item) => (
            <Card key={item.label} className="dashboard-stat flex min-h-[96px] flex-col justify-center px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-[.14em] text-gray-500">{item.label}</p>
              <p className={`mt-1.5 text-2xl font-bold tracking-tight ${item.color}`}>{item.value}</p>
            </Card>
          ))}
        </div>

        {/* Filters */}
        <Card className="filter-panel p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">View</p>
            <div className="view-toggle inline-flex rounded-xl border p-1" role="group" aria-label="Task view">
              {(['list', 'board'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={viewMode === mode}
                  onClick={() => setViewMode(mode)}
                  className="view-toggle-button rounded-lg px-3 py-2 text-xs font-semibold capitalize transition-colors"
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Input
              id="task-search"
              type="search"
              aria-label="Search tasks"
              placeholder="Search tasks..."
              maxLength={SEARCH_MAX}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Select
              id="filter-status"
              aria-label="Filter by status"
              value={status}
              options={statusOpts}
              onChange={(e) => setStatus(e.target.value)}
            />
            <Select
              id="filter-priority"
              aria-label="Filter by priority"
              value={priority}
              options={priorityOpts}
              onChange={(e) => setPriority(e.target.value)}
            />
            <Select
              id="filter-project"
              aria-label="Filter by project"
              value={projectId}
              options={projectOpts}
              onChange={(e) => setProjectId(e.target.value)}
            />
          </div>
          {completedSince && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-gray-600">
              <span className="rounded-full bg-green-50 px-2.5 py-1 font-medium text-green-700">
                Completed since {formatDate(new Date(completedSince))}
              </span>
              <button type="button" className="font-medium text-blue-600 hover:underline" onClick={() => setUrlFilters({ completedSince: '' })}>
                Show all completed tasks
              </button>
            </div>
          )}
        </Card>

        {/* Task list */}
        {loading ? (
          <PageLoader />
        ) : loadError ? (
          <Card className="p-6">
            <div role="alert" className="flex flex-col items-start gap-3">
              <p className="text-sm font-semibold text-gray-900">Tasks could not be loaded</p>
              <p className="text-sm text-gray-600">{loadError}</p>
              <Button variant="secondary" onClick={retryLoad}>Retry</Button>
            </div>
          </Card>
        ) : tasks.length === 0 && viewMode === 'list' ? (
          <EmptyState
            icon="check"
            title="No tasks found"
            description="Create a task or adjust your filters."
            action={taskableProjects.length > 0 ? <Button onClick={() => setShowForm(true)}>Create Task</Button> : undefined}
          />
        ) : (
          viewMode === 'board' ? (
            <TaskBoard
              tasks={tasks}
              onMoveTask={moveTask}
              onEditTask={(task) => { setEditing(task); setShowForm(true); }}
              onDeleteTask={setDeleting}
              showProject
              showFilters={false}
              currentUserId={user?.id}
            />
          ) : <div className="space-y-6">
            {groupedTasks.filter((group) => group.tasks.length > 0).map((group) => (
              <section key={group.status} aria-labelledby={`task-group-${group.status}`} className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h3 id={`task-group-${group.status}`} className="text-xs font-bold uppercase tracking-[.14em] text-gray-500">{group.label}</h3>
                  <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-semibold text-gray-500">{group.tasks.length}</span>
                </div>
                {group.tasks.map((task) => (
              <Card key={task.id} className="task-row group">
                <div className="flex items-start gap-3 px-4 py-4 sm:px-5">
                  {/* Checkbox */}
                  <button
                    disabled={!getNextTaskStatus(task)}
                    onClick={() => toggleStatus(task)}
                    aria-label={getTaskStatusActionLabel(task)}
                    className={`mt-0.5 flex-shrink-0 w-5 h-5 rounded-md border-2 flex items-center justify-center transition-colors ${
                      task.status === 'COMPLETED' && task.current_user_project_role === 'MANAGER'
                        ? 'bg-green-500 border-green-500 text-white'
                        : 'border-gray-300 hover:border-blue-400'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    {task.status === 'COMPLETED' && task.current_user_project_role === 'MANAGER' && <span className="text-[10px] font-bold">✓</span>}
                    {task.current_user_project_role === 'MEMBER' && task.status !== 'IN_PROGRESS' && <span className="text-[10px] font-bold">→</span>}
                  </button>

                  {/* Priority dot */}
                  <span className={`flex-shrink-0 w-2 h-2 rounded-full ${priorityDot[task.priority]}`} />

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-semibold ${task.status === 'COMPLETED' ? 'line-through text-gray-400' : 'text-gray-900'}`}>
                      {task.title}
                    </p>
                    {task.description && <p className="mt-1 line-clamp-2 text-xs text-gray-500">{task.description}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {task.project_name && (
                        <Link href={`/projects/${task.project_id}`} className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100" onClick={(event) => event.stopPropagation()}>
                          {task.project_name} ↗
                        </Link>
                      )}
                      <Badge label={task.status} />
                      <Badge label={task.priority} />
                      {task.due_date && (
                        <span className="text-xs text-gray-400">Due: {formatDate(task.due_date)}</span>
                      )}
                      {task.assignee_name && <span className="text-xs text-gray-500">Assigned to {task.assignee_name}</span>}
                    </div>
                  </div>

                  {/* Actions */}
                  {(canEditTask(task, user?.id) || canDeleteTask(task, user?.id)) && <div className="flex-shrink-0 flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                    {canEditTask(task, user?.id) && <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => { setEditing(task); setShowForm(true); }}
                    >
                      Edit
                    </Button>}
                    {canDeleteTask(task, user?.id) && <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-500 hover:bg-red-50"
                      onClick={() => setDeleting(task)}
                    >
                      <span aria-hidden="true">×</span><span className="sr-only">Delete task</span>
                    </Button>}
                  </div>}
                </div>
              </Card>
                ))}
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Task form */}
      <TaskForm
        isOpen={showForm}
        onClose={() => { setShowForm(false); setEditing(null); }}
        onSuccess={applyTaskChange}
        initial={editing}
        projects={taskableProjects}
      />

      {/* Confirm delete */}
      <ConfirmDialog
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        title="Delete Task"
        message={`Delete task "${deleting?.title}"?`}
        loading={delLoad}
      />
    </DashboardLayout>
  );
}
