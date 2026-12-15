import pool from '../config/database';
import { Task } from '../models/types';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { assertCanChangeTaskStatus, canDeleteTask, canEditTask, ProjectTaskRole } from './taskPermissions';

interface TaskRow extends Task, RowDataPacket {}

export class TaskConflictError extends Error {
  constructor() {
    super('Someone else changed this task while you were editing. Reopen it to see the latest version, then apply your changes again.');
    this.name = 'TaskConflictError';
  }
}

function toDateValue(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string' && value) return value.slice(0, 10);
  return null;
}

async function ensureDueDateWithinProject(
  projectId: number,
  dueDate: string | Date | null | undefined,
): Promise<void> {
  if (dueDate === null || dueDate === undefined || dueDate === '') return;

  const dateValue = toDateValue(dueDate);
  const parsedDate = dateValue && /^\d{4}-\d{2}-\d{2}$/.test(dateValue)
    ? new Date(`${dateValue}T00:00:00.000Z`)
    : null;
  if (!dateValue || !parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== dateValue) {
    throw new Error('Due date must be a valid date.');
  }

  const [projects] = await pool.query<RowDataPacket[]>(
    'SELECT start_date, end_date FROM projects WHERE id = ?',
    [projectId],
  );
  if (!projects.length) throw new Error('Project not found.');

  const startDate = toDateValue(projects[0].start_date);
  const endDate = toDateValue(projects[0].end_date);
  if (startDate && dateValue < startDate) {
    throw new Error('Task due date must be on or after the project start date.');
  }
  if (endDate && dateValue > endDate) {
    throw new Error('Task due date must be on or before the project end date.');
  }
}

async function ensureTaskPermission(taskId: number, userId: number, action: 'edit' | 'delete'): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.created_by AS project_owner, pm.role, t.created_by, t.assigned_to, t.status
     FROM tasks t JOIN projects p ON p.id = t.project_id
     LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ? WHERE t.id = ?`, [userId, taskId]
  );
  if (!rows.length) throw new Error('Task not found.');
  const row = rows[0];
  const role: ProjectTaskRole = Number(row.project_owner) === userId ? 'MANAGER' : row.role;
  const task = { created_by: Number(row.created_by), assigned_to: row.assigned_to, status: row.status };
  if (role === 'VIEWER' || !role) throw new Error('Viewers cannot modify tasks.');
  if (action === 'edit' && !canEditTask(role, task, userId)) {
    throw new Error('Members can only edit open tasks they created or are assigned to.');
  }
  if (action === 'delete' && !canDeleteTask(role, task, userId)) {
    throw new Error('Members can only delete open tasks they created.');
  }
}

async function ensureCanChangeTaskStatus(taskId: number, userId: number, nextStatus: string): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.created_by, pm.role
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ?
     WHERE t.id = ?`,
    [userId, taskId]
  );
  if (!rows.length) throw new Error('Task not found.');

  const role = Number(rows[0].created_by) === userId ? 'MANAGER' : rows[0].role;
  assertCanChangeTaskStatus(role, nextStatus);
}

async function ensureCanCreateTask(projectId: number, userId: number, assignedTo?: number | null): Promise<void> {
  const [members] = await pool.query<RowDataPacket[]>(
    `SELECT p.created_by, pm.role FROM projects p LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ? WHERE p.id = ?`, [userId, projectId]
  );
  if (!members.length || (members[0].created_by !== userId && !members[0].role)) throw new Error('Project not found.');
  if (members[0].created_by !== userId && members[0].role === 'VIEWER') throw new Error('Viewers cannot create tasks.');
  if (assignedTo) {
    const [assignees] = await pool.query<RowDataPacket[]>(
      `SELECT 1 FROM projects p JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ? AND pm.role <> 'VIEWER' WHERE p.id = ? UNION SELECT 1 FROM projects WHERE id = ? AND created_by = ?`,
      [assignedTo, projectId, projectId, assignedTo]
    );
    // Viewers cannot change task status, so they cannot be responsible for a task.
    if (!assignees.length) throw new Error('Tasks can only be assigned to project managers and members, not viewers.');
  }
}

// ── Build query helper ────────────────────────────────────────────────────
export function baseTaskQuery() {
  return `
    SELECT
      t.*,
      p.name       AS project_name,
      u1.name      AS creator_name,
      u2.name      AS assignee_name,
      CASE WHEN p.created_by = ? THEN 'MANAGER'
           ELSE (SELECT pm_current.role FROM project_members pm_current WHERE pm_current.project_id = p.id AND pm_current.user_id = ?)
      END AS current_user_project_role
    FROM tasks t
    JOIN projects p  ON p.id = t.project_id
    JOIN users   u1  ON u1.id = t.created_by
    LEFT JOIN users u2 ON u2.id = t.assigned_to
  `;
}

// ── Get all tasks ─────────────────────────────────────────────────────────
export async function getTasks(
  userId: number,
  filters: { status?: string; priority?: string; projectId?: string; search?: string; completedSince?: Date }
): Promise<TaskRow[]> {
  let query = baseTaskQuery() + ' WHERE (p.created_by = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))';
  const params: (string | number)[] = [userId, userId, userId, userId];

  if (filters.status) {
    query += ' AND t.status = ?';
    params.push(filters.status);
  }
  if (filters.priority) {
    query += ' AND t.priority = ?';
    params.push(filters.priority);
  }
  if (filters.projectId) {
    query += ' AND t.project_id = ?';
    params.push(filters.projectId);
  }
  if (filters.completedSince) {
    query += " AND t.status = 'COMPLETED' AND t.completed_at >= ?";
    params.push(filters.completedSince.toISOString().slice(0, 19).replace('T', ' '));
  }
  if (filters.search) {
    // Literal, case-insensitive substring match (like the project board); % and _ are not wildcards.
    query += ' AND (LOCATE(?, t.title) > 0 OR LOCATE(?, COALESCE(t.description, \'\')) > 0)';
    params.push(filters.search, filters.search);
  }

  query += ' ORDER BY t.created_at DESC';

  const [rows] = await pool.query<TaskRow[]>(query, params);
  return rows;
}

// ── Get single task ───────────────────────────────────────────────────────
export async function getTaskById(id: number, userId: number): Promise<TaskRow> {
  const [rows] = await pool.query<TaskRow[]>(
    baseTaskQuery() + ' WHERE t.id = ? AND (p.created_by = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))',
    [userId, userId, id, userId, userId]
  );
  if (rows.length === 0) throw new Error('Task not found.');
  return rows[0];
}

// ── Create task ───────────────────────────────────────────────────────────
export async function createTask(data: Partial<Task>, userId: number): Promise<TaskRow> {
  const { project_id, title, description, priority, due_date, assigned_to } = data;
  const targetProjectId = Number(project_id);
  await ensureCanCreateTask(targetProjectId, userId, assigned_to);
  await ensureDueDateWithinProject(targetProjectId, due_date);

  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO tasks (project_id, title, description, priority, status, due_date, created_by, assigned_to)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      project_id,
      title,
      description || null,
      priority || 'MEDIUM',
      'TODO',
      due_date || null,
      userId,
      assigned_to || null,
    ]
  );

  return getTaskById(result.insertId, userId);
}

// ── Update task ───────────────────────────────────────────────────────────
export async function updateTask(
  id: number,
  data: Partial<Task>,
  userId: number
): Promise<TaskRow> {
  const currentTask = await getTaskById(id, userId);
  await ensureTaskPermission(id, userId, 'edit');

  const { project_id, title, description, priority, status, assigned_to } = data;
  const expectedVersion = (data as { expected_version?: number }).expected_version;
  // An empty string clears the date, like null.
  const due_date = data.due_date === '' ? null : data.due_date;
  if (status !== undefined && status !== currentTask.status) {
    await ensureCanChangeTaskStatus(id, userId, status);
  }
  const targetProjectId = Number(project_id ?? currentTask.project_id);
  const projectChanged = targetProjectId !== Number(currentTask.project_id);
  // Only validate the assignee when the request changes it or moves the task;
  // an edit to unrelated fields should not fail because of an existing value.
  const assigneeTouched = assigned_to !== undefined || projectChanged;
  const targetAssignee = assigned_to === undefined ? currentTask.assigned_to : assigned_to;
  await ensureCanCreateTask(targetProjectId, userId, assigneeTouched ? targetAssignee : null);

  if (due_date !== undefined || projectChanged) {
    await ensureDueDateWithinProject(
      targetProjectId,
      due_date === undefined ? currentTask.due_date : due_date,
    );
  }

  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE tasks
     SET project_id  = COALESCE(?, project_id),
         title       = COALESCE(?, title),
         description = CASE WHEN ? THEN ? ELSE description END,
         priority    = COALESCE(?, priority),
         status      = COALESCE(?, status),
         completed_at = CASE WHEN status = 'COMPLETED' THEN COALESCE(completed_at, UTC_TIMESTAMP()) ELSE NULL END,
         due_date    = CASE WHEN ? THEN ? ELSE due_date END,
         assigned_to = CASE WHEN ? THEN ? ELSE assigned_to END,
         version     = version + 1
     WHERE id = ? AND (? IS NULL OR version = ?)`,
    [
      project_id ?? null,
      title,
      description !== undefined ? 1 : 0,
      description ?? null,
      priority,
      status,
      due_date !== undefined ? 1 : 0,
      due_date ?? null,
      assigned_to !== undefined ? 1 : 0,
      assigned_to ?? null,
      id,
      expectedVersion ?? null,
      expectedVersion ?? null,
    ]
  );
  if (result.affectedRows === 0) throw new TaskConflictError();

  return getTaskById(id, userId);
}

// ── Patch status ──────────────────────────────────────────────────────────
export async function patchTaskStatus(
  id: number,
  status: string,
  userId: number
): Promise<TaskRow> {
  await getTaskById(id, userId);
  await ensureCanChangeTaskStatus(id, userId, status);
  await pool.query(
    `UPDATE tasks
     SET status = ?,
         completed_at = CASE WHEN status = 'COMPLETED' THEN COALESCE(completed_at, UTC_TIMESTAMP()) ELSE NULL END,
         version = version + 1
     WHERE id = ?`,
    [status, id],
  );
  return getTaskById(id, userId);
}

// ── Delete task ───────────────────────────────────────────────────────────
export async function deleteTask(id: number, userId: number): Promise<void> {
  await getTaskById(id, userId);
  await ensureTaskPermission(id, userId, 'delete');
  await pool.query('DELETE FROM tasks WHERE id = ?', [id]);
}

// ── Tasks for a specific project ──────────────────────────────────────────
export async function getTasksByProject(projectId: number, userId: number): Promise<TaskRow[]> {
  const [rows] = await pool.query<TaskRow[]>(
    baseTaskQuery() + ' WHERE t.project_id = ? AND (p.created_by = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?)) ORDER BY t.created_at DESC',
    [userId, userId, projectId, userId, userId]
  );
  return rows;
}
