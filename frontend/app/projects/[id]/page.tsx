'use client';

import { use, useEffect, useState, useCallback } from 'react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { ProjectService } from '@/services/project.service';
import { TaskService } from '@/services/task.service';
import { Project, Task, ProjectMember } from '@/types';
import { PageLoader, EmptyState } from '@/components/ui/index';
import Card from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import ProjectForm from '@/components/projects/ProjectForm';
import InviteModal from '@/components/projects/InviteModal';
import ProjectChat from '@/components/projects/ProjectChat';
import TaskForm from '@/components/tasks/TaskForm';
import TaskBoard from '@/components/tasks/TaskBoard';
import Avatar from '@/components/ui/Avatar';
import { ConfirmDialog } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { formatDate } from '@/utils/date';
import { canDeleteTask, canEditTask, getNextTaskStatus, getTaskStatusActionLabel } from '@/utils/taskPermissions';

interface Params { id: string }

type TaskViewMode = 'list' | 'board';
const VIEW_STORAGE_KEY = 'taskflow-project-task-view';

function readStoredView(): TaskViewMode {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'board';
  } catch {
    return 'board';
  }
}

export default function ProjectDetailPage({ params }: { params: Promise<Params> }) {
  const { id } = use(params);
  const router  = useRouter();
  const { user } = useAuth();

  const [project,  setProject]  = useState<Project | null>(null);
  const [tasks,    setTasks]    = useState<Task[]>([]);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [showEdit, setShowEdit] = useState(false);
  const [showTask, setShowTask] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [activeProjectTab, setActiveProjectTab] = useState<'tasks' | 'chat'>('tasks');
  const [taskViewMode, setTaskViewMode] = useState<TaskViewMode>(readStoredView);
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [delProject, setDelProject] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [delTask,     setDelTask]    = useState<Task | null>(null);
  const [actionLoad,  setActionLoad] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [pRes, tRes, mRes] = await Promise.all([
        ProjectService.getById(Number(id)),
        TaskService.getAll({ projectId: id }),
        ProjectService.getMembers(Number(id)),
      ]);
      if (pRes.success) setProject(pRes.data!);
      if (tRes.success) setTasks(tRes.data || []);
      if (mRes.success) setMembers(mRes.data || []);
    } catch {
      showToast('Could not load this project. Please try again.', 'error');
    } finally {
      setLoading(false);
    }
  }, [id]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- This starts an async data fetch; its results update the page after the requests resolve.
  useEffect(() => { loadData(); }, [loadData]);

  // Membership changes elsewhere (an invitee accepting, a removal); refresh the team
  // when the user returns to this tab and before showing the invite dialog.
  const refreshMembers = useCallback(() => {
    ProjectService.getMembers(Number(id))
      .then((res) => { if (res.success) setMembers(res.data || []); })
      .catch(() => { /* keep the current list; the next refresh will retry */ });
  }, [id]);

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refreshMembers(); };
    window.addEventListener('focus', refreshMembers);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refreshMembers);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshMembers]);

  async function handleDeleteProject() {
    if (!project) return;
    setActionLoad(true);
    try {
      await ProjectService.delete(project.id);
      showToast('Project deleted.', 'success');
      router.push('/projects');
    } catch {
      showToast('Failed to delete project.', 'error');
      setActionLoad(false);
    }
    setDelProject(false);
  }

  async function handleLeaveProject() {
    if (!project || !user) return;
    setActionLoad(true);
    try {
      await ProjectService.removeMember(project.id, user.id);
      showToast(`You left ${project.name}.`, 'success');
      router.push('/projects');
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      showToast(message || 'Could not leave the project.', 'error');
      setActionLoad(false);
      setLeaving(false);
    }
  }

  async function handleDeleteTask() {
    if (!delTask) return;
    setActionLoad(true);
    try {
      await TaskService.delete(delTask.id);
      setTasks((prev) => prev.filter((t) => t.id !== delTask.id));
      showToast('Task deleted.', 'success');
    } catch {
      showToast('Failed to delete task.', 'error');
    } finally {
      setActionLoad(false);
      setDelTask(null);
    }
  }

  async function toggleStatus(task: Task) {
    const next = getNextTaskStatus(task);
    if (!next) return;
    try {
      const res = await TaskService.updateStatus(task.id, next);
      if (res.success) setTasks((prev) => prev.map((t) => (t.id === task.id ? res.data! : t)));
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
      setTasks((prev) => prev.map((item) => item.id === task.id ? res.data! : item));
    } catch {
      showToast('Failed to update task status.', 'error');
    }
  }

  function changeViewMode(mode: TaskViewMode) {
    setTaskViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, mode);
    } catch {
      // Ignore unavailable storage.
    }
  }

  function openNewTask() {
    setEditTask(null);
    setShowTask(true);
  }

  const priorityDot: Record<string, string> = {
    HIGH: 'bg-red-400', MEDIUM: 'bg-yellow-400', LOW: 'bg-green-400',
  };
  const completeCount = tasks.filter((task) => task.status === 'COMPLETED').length;
  const progress = tasks.length ? Math.round(completeCount / tasks.length * 100) : 0;
  const canManageProject = project?.current_user_project_role === 'MANAGER';
  const canDeleteProject = Boolean(project && user && project.created_by === user.id);
  const canEditTasks = canManageProject || Boolean(user && members.some((member) => member.id === user.id && member.role !== 'VIEWER'));

  return (
    <DashboardLayout title={project?.name || 'Project'}>
      {loading ? (
        <PageLoader />
      ) : !project ? (
        <EmptyState icon="question" title="Project not found" action={
          <Link href="/projects"><Button variant="secondary">Back to Projects</Button></Link>
        } />
      ) : (
        <div className="animate-fade-in space-y-6">
          {/* Breadcrumb */}
          <div className="flex items-center gap-2 text-xs font-medium text-gray-500">
            <Link href="/projects" className="hover:text-blue-600">Projects</Link>
            <span>/</span>
            <span className="text-gray-900 font-medium">{project.name}</span>
          </div>

          {/* Project header card */}
          <Card className="project-overview overflow-hidden">
            <div className="flex flex-col justify-between gap-5 px-5 py-6 sm:flex-row sm:items-start sm:px-7 sm:py-7">
              <div className="flex-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">{project.name}</h2>
                  <Badge label={project.status} />
                </div>
                {project.description && (
                  <p className="text-sm text-gray-500 mt-2">{project.description}</p>
                )}
                <div className="mt-4 flex items-center gap-2 text-xs text-gray-500">
                  <span className="brand-mark flex h-8 w-8 items-center justify-center rounded-full text-[10px] font-semibold text-white" aria-hidden="true">
                    {(project.creator_name || 'U').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
                  </span>
                  <span>Created by <strong className="font-medium text-gray-700">{project.creator_name || 'Unknown'}</strong></span>
                </div>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-500">
                  {project.start_date && <span>Start date: {formatDate(project.start_date)}</span>}
                  {project.end_date   && <span>End date: {formatDate(project.end_date)}</span>}
                  <span>Tasks: {tasks.length} · Done: {tasks.filter(t => t.status === 'COMPLETED').length}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {canManageProject && <Button variant="secondary" size="sm" onClick={() => setShowEdit(true)}>Edit</Button>}
                {canDeleteProject && <Button variant="danger" size="sm" onClick={() => setDelProject(true)}>Delete</Button>}
                {!canDeleteProject && user && <Button variant="secondary" size="sm" onClick={() => setLeaving(true)}>Leave project</Button>}
              </div>
            </div>
            <div className="border-t border-gray-100 bg-gray-50/70 px-5 py-4 sm:px-7">
              <div className="mb-2 flex justify-between text-[11px]"><span className="font-semibold uppercase tracking-[.1em] text-gray-500">Project progress</span><span className="font-bold text-gray-800">{progress}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-blue-600 transition-all" style={{ width: `${progress}%` }} /></div>
            </div>
          </Card>

          <Card className="project-team">
            <div className="px-5 py-4">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold tracking-tight text-gray-900">Project team</h3>
                  <p className="text-xs text-gray-500">People with access to this project.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge label={`${members.length} member${members.length !== 1 ? 's' : ''}`} />
                  {canManageProject && (
                    <Button size="sm" onClick={() => { refreshMembers(); setShowInvite(true); }} id="invite-people-btn">
                      <svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5">
                        <path d="M1 14s-1 0-1-1 1-4 6-4 6 3 6 4-1 1-1 1H1zm5-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/>
                        <path fillRule="evenodd" d="M13.5 5a.5.5 0 0 1 .5.5V7h1.5a.5.5 0 0 1 0 1H14v1.5a.5.5 0 0 1-1 0V8h-1.5a.5.5 0 0 1 0-1H13V5.5a.5.5 0 0 1 .5-.5z"/>
                      </svg>
                      Invite people
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {members.map((member) => (
                  <div key={member.id} className="team-member-chip flex items-center gap-2 rounded-2xl border border-gray-100 bg-gray-50 px-3 py-2">
                    <Avatar name={member.name} />
                    <span>
                      <span className="block text-xs font-medium text-gray-900">{member.name}</span>
                      <span className="block text-[11px] text-gray-500">@{member.username} · {member.role.toLowerCase()}</span>
                    </span>
                  </div>
                ))}
                {members.length === 0 && (
                  <p className="text-xs text-gray-400">No members yet. Invite people to collaborate.</p>
                )}
              </div>
            </div>
          </Card>

          <div role="tablist" aria-label="Project workspace tabs" className="project-tablist inline-flex max-w-full flex-wrap gap-1">
            <button
              id="project-tasks-tab"
              type="button"
              role="tab"
              aria-selected={activeProjectTab === 'tasks'}
              aria-controls="project-tasks-panel"
              onClick={() => setActiveProjectTab('tasks')}
              className="project-tab px-4 py-2.5 text-sm font-semibold transition-colors"
            >
              Tasks <span className="ml-1 text-xs">({tasks.length})</span>
            </button>
            <button
              id="project-chat-tab"
              type="button"
              role="tab"
              aria-selected={activeProjectTab === 'chat'}
              aria-controls="project-chat-panel"
              onClick={() => setActiveProjectTab('chat')}
              className="project-tab px-4 py-2.5 text-sm font-semibold transition-colors"
            >
              Group Chat
            </button>
          </div>

          {activeProjectTab === 'tasks' ? (
            <section id="project-tasks-panel" role="tabpanel" aria-labelledby="project-tasks-tab" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-gray-900">Project tasks</h3>
                <div className="flex items-center gap-3">
                  <div className="view-toggle inline-flex rounded-xl border p-1" role="group" aria-label="Project task view">
                    {(['list', 'board'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={taskViewMode === mode}
                        onClick={() => changeViewMode(mode)}
                        className="view-toggle-button rounded-lg px-3 py-2 text-xs font-semibold capitalize transition-colors"
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                  {canEditTasks && <Button size="sm" onClick={openNewTask}>＋ Add task</Button>}
                </div>
              </div>

              {tasks.length === 0 && taskViewMode === 'list' ? (
                <EmptyState
                  icon="check"
                  title="No tasks yet"
                  description="Add tasks to this project."
                  action={canEditTasks ? <Button size="sm" onClick={openNewTask}>Add task</Button> : undefined}
                />
              ) : taskViewMode === 'board' ? (
                <TaskBoard
                  tasks={tasks}
                  onMoveTask={moveTask}
                  onEditTask={(task) => { setEditTask(task); setShowTask(true); }}
                  onDeleteTask={setDelTask}
                  onAddTask={canEditTasks ? openNewTask : undefined}
                  currentUserId={user?.id}
                />
              ) : (
                <div className="space-y-2">
                  {tasks.map((task) => (
                    <Card key={task.id} className="task-row group">
                      <div className="px-4 py-3 flex items-center gap-3">
                        <button
                          disabled={!getNextTaskStatus(task)}
                          onClick={() => toggleStatus(task)}
                          aria-label={getTaskStatusActionLabel(task)}
                          className={`flex-shrink-0 w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
                            task.status === 'COMPLETED' && task.current_user_project_role === 'MANAGER'
                              ? 'bg-green-500 border-green-500 text-white'
                              : 'border-gray-300 hover:border-blue-400'
                          } disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                          {task.status === 'COMPLETED' && task.current_user_project_role === 'MANAGER' && <span className="text-[10px] font-bold">✓</span>}
                          {task.current_user_project_role === 'MEMBER' && task.status !== 'IN_PROGRESS' && <span className="text-[10px] font-bold">→</span>}
                        </button>

                        <span className={`flex-shrink-0 w-2 h-2 rounded-full ${priorityDot[task.priority]}`} />
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-medium ${task.status === 'COMPLETED' ? 'line-through text-gray-400' : 'text-gray-900'}`}>
                            {task.title}
                          </p>
                          <div className="flex flex-wrap gap-2 mt-0.5 text-xs text-gray-400">
                            <Badge label={task.status} />
                            <Badge label={task.priority} />
                            {task.due_date && <span>Due: {formatDate(task.due_date)}</span>}
                            {task.assignee_name && <span>→ {task.assignee_name}</span>}
                          </div>
                        </div>

                        {(canEditTask(task, user?.id) || canDeleteTask(task, user?.id)) && <div className="flex-shrink-0 flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                          {canEditTask(task, user?.id) && <Button variant="ghost" size="sm" onClick={() => { setEditTask(task); setShowTask(true); }}>Edit</Button>}
                          {canDeleteTask(task, user?.id) && <Button variant="ghost" size="sm" className="text-red-500 hover:bg-red-50" aria-label={`Delete ${task.title}`} onClick={() => setDelTask(task)}>✕</Button>}
                        </div>}
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section id="project-chat-panel" role="tabpanel" aria-labelledby="project-chat-tab">
              <ProjectChat projectId={project.id} projectName={project.name} />
            </section>
          )}
        </div>
      )}

      {/* Edit project */}
      {project && showEdit && (
        <ProjectForm
          isOpen={showEdit}
          onClose={() => setShowEdit(false)}
          onSuccess={(p) => setProject(p)}
          initial={project}
        />
      )}

      {/* Invite modal */}
      {project && (
        <InviteModal
          isOpen={showInvite}
          onClose={() => setShowInvite(false)}
          projectId={project.id}
          existingMembers={members}
          onMembersChange={setMembers}
        />
      )}

      {/* Task form */}
      {project && (
        <TaskForm
          isOpen={showTask}
          onClose={() => { setShowTask(false); setEditTask(null); }}
          onSuccess={(t) => {
            if (editTask) {
              setTasks((prev) => prev.map((tk) => (tk.id === t.id ? t : tk)));
            } else {
              setTasks((prev) => [t, ...prev]);
            }
          }}
          initial={editTask}
          projects={[project]}
          defaultProjectId={project.id}
          members={members}
          allowProjectSelection={false}
        />
      )}

      {/* Confirm delete project */}
      <ConfirmDialog
        isOpen={delProject}
        onClose={() => setDelProject(false)}
        onConfirm={handleDeleteProject}
        title="Delete Project"
        message={`Delete "${project?.name}" and all its tasks?`}
        loading={actionLoad}
      />

      {/* Confirm delete task */}
      <ConfirmDialog
        isOpen={leaving}
        onClose={() => setLeaving(false)}
        onConfirm={handleLeaveProject}
        title="Leave project"
        message={`Leave "${project?.name}"? You will lose access, and tasks assigned to you here will become unassigned.`}
        confirmLabel="Leave"
        loading={actionLoad}
      />

      <ConfirmDialog
        isOpen={Boolean(delTask)}
        onClose={() => setDelTask(null)}
        onConfirm={handleDeleteTask}
        title="Delete Task"
        message={`Delete task "${delTask?.title}"?`}
        loading={actionLoad}
      />
    </DashboardLayout>
  );
}
