export type ProjectTaskRole = 'MANAGER' | 'MEMBER' | 'VIEWER' | null | undefined;

const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'COMPLETED'];

export function assertCanChangeTaskStatus(role: ProjectTaskRole, nextStatus: string): void {
  if (!TASK_STATUSES.includes(nextStatus)) throw new Error('Choose a valid task status.');
  if (role === 'MANAGER') return;
  if (role === 'MEMBER' && nextStatus === 'IN_PROGRESS') return;
  if (role === 'VIEWER' || !role) throw new Error('Viewers can only view tasks.');
  if (role === 'MEMBER') throw new Error('Members can only move tasks to In Progress.');
  throw new Error('You do not have permission to change this task status.');
}

interface TaskOwnership {
  created_by: number;
  assigned_to?: number | null;
  status: string;
}

/**
 * Managers may edit any task. Members may edit open tasks they created or are
 * assigned to. Viewers may not edit tasks.
 */
export function canEditTask(role: ProjectTaskRole, task: TaskOwnership, userId: number): boolean {
  if (role === 'MANAGER') return true;
  if (role !== 'MEMBER' || task.status === 'COMPLETED') return false;
  return Number(task.created_by) === userId || Number(task.assigned_to) === userId;
}

/** Managers may delete any task; members only open tasks they created themselves. */
export function canDeleteTask(role: ProjectTaskRole, task: TaskOwnership, userId: number): boolean {
  if (role === 'MANAGER') return true;
  return role === 'MEMBER' && task.status !== 'COMPLETED' && Number(task.created_by) === userId;
}
