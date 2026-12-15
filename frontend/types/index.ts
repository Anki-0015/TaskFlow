// Shared TypeScript interfaces for the frontend

export interface User {
  id: number;
  name: string;
  username: string;
  email: string;
  role: 'admin' | 'member';
  avatar?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: number;
  name: string;
  description?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  status: 'PLANNING' | 'ACTIVE' | 'COMPLETED' | 'ON_HOLD';
  created_by: number;
  current_user_project_role?: 'MANAGER' | 'MEMBER' | 'VIEWER';
  creator_name?: string;
  task_count?: number;
  completed_count?: number;
  created_at: string;
  updated_at: string;
  members?: ProjectMember[];
}

export interface ProjectMember {
  id: number;
  name: string;
  username: string;
  role: 'MANAGER' | 'MEMBER' | 'VIEWER';
  is_owner?: boolean;
}

export interface ProjectInvitation {
  id: number;
  project_id: number;
  project_name: string;
  role: 'MANAGER' | 'MEMBER' | 'VIEWER';
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  created_at: string;
  invited_by_name: string;
  invited_by_username: string;
  /** Whether the invited user can open the project now (false after removal). */
  has_access?: boolean | number;
}

export interface ProjectMessage {
  id: number;
  project_id: number;
  user_id: number;
  author_name: string;
  author_username: string;
  body: string;
  created_at: string;
}

export interface Task {
  id: number;
  project_id: number;
  title: string;
  description?: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
  due_date?: string | null;
  completed_at?: string | null;
  /** Incremented on every write; used to detect concurrent edits. */
  version?: number;
  created_by: number;
  assigned_to?: number | null;
  project_name?: string;
  creator_name?: string;
  assignee_name?: string | null;
  current_user_project_role?: 'MANAGER' | 'MEMBER' | 'VIEWER';
  created_at: string;
  updated_at: string;
}

export interface DashboardStats {
  projects: {
    total_projects: number;
    active_projects: number;
    completed_projects: number;
    planning_projects: number;
    on_hold_projects: number;
  };
  tasks: {
    total_tasks: number;
    completed_tasks: number;
    in_progress_tasks: number;
    todo_tasks: number;
  };
}

export interface DashboardProjectProgress {
  id: number;
  name: string;
  status: Project['status'];
  end_date?: string | null;
  task_count: number;
  completed_count: number;
  overdue_count: number;
  last_activity: string;
}

export interface DashboardActivity {
  id: number;
  title: string;
  status: Task['status'];
  priority: Task['priority'];
  project_id: number;
  project_name: string;
  assignee_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DashboardData {
  today: string;
  tasks: {
    total: number;
    todo: number;
    in_progress: number;
    completed: number;
    overdue: number;
    due_this_week: number;
    my_open: number;
    my_overdue: number;
    completed_last_7_days: number;
    unassigned: number;
  };
  projects: {
    total: number;
    active: number;
    planning: number;
    on_hold: number;
    completed: number;
  };
  my_tasks: Task[];
  deadlines: Task[];
  project_progress: DashboardProjectProgress[];
  completion_trend: { date: string; count: number }[];
  recent_activity: DashboardActivity[];
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
}

export interface LoginResponse {
  user: User;
}
