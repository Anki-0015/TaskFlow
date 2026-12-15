import { Project, Task } from '@/types';

// Mirrors backend/src/services/taskPermissions.ts.
/** Managers edit any task; members edit open tasks they created or are assigned to. */
export function canEditTask(task: Task, userId?: number): boolean {
  if (task.current_user_project_role === 'MANAGER') return true;
  if (task.current_user_project_role !== 'MEMBER' || task.status === 'COMPLETED' || !userId) return false;
  return task.created_by === userId || task.assigned_to === userId;
}

/** Managers delete any task; members delete open tasks they created. */
export function canDeleteTask(task: Task, userId?: number): boolean {
  if (task.current_user_project_role === 'MANAGER') return true;
  return task.current_user_project_role === 'MEMBER' && task.status !== 'COMPLETED' && Boolean(userId) && task.created_by === userId;
}

export function canCreateProjectTasks(project: Project): boolean {
  return project.current_user_project_role === 'MANAGER' || project.current_user_project_role === 'MEMBER';
}

export function getNextTaskStatus(task: Task): Task['status'] | null {
  if (task.current_user_project_role === 'MANAGER') {
    return task.status === 'COMPLETED' ? 'TODO' : 'COMPLETED';
  }

  if (task.current_user_project_role === 'MEMBER' && task.status !== 'IN_PROGRESS') {
    return 'IN_PROGRESS';
  }

  return null;
}

export function getTaskStatusActionLabel(task: Task): string {
  if (task.current_user_project_role === 'MANAGER') {
    return task.status === 'COMPLETED' ? `Reopen ${task.title}` : `Complete ${task.title}`;
  }

  if (task.current_user_project_role === 'MEMBER') {
    return task.status === 'IN_PROGRESS'
      ? `${task.title} is in progress`
      : `Move ${task.title} to In Progress`;
  }

  return `${task.title} status is view only`;
}
