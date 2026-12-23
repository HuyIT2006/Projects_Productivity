// =============================================
// TypeScript types cho dự án Productivity System
// =============================================

export interface Member {
  id: string;
  full_name: string;
  email: string;
  telegram_id: string | null;
  skills: string[];
  max_workload: number;
  productivity_score: number;
  hourly_rate?: number;
  weekly_capacity_hours?: number;
  email_notifications?: boolean;
  created_at: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  start_date: string;
  deadline: string;
  status: string;
  created_at: string;
}

export interface Task {
  id: string;
  project_id: string;
  assignee_id: string | null;
  title: string;
  description: string;
  story_points: number;
  required_skills: string[];
  priority: string;
  status: TaskStatus;
  due_date: string | null;
  is_bottleneck: boolean;
  estimated_hours?: number;
  logged_hours?: number;
  forecast_due_at?: string | null;
  risk_score?: number;
  risk_level?: RiskLevel;
  created_at: string;
  updated_at: string;
  // Joined fields
  assignee_name?: string;
  lead_time_hours?: number;
}

export interface TaskLog {
  id: string;
  task_id: string;
  changed_by: string | null;
  old_status: string;
  new_status: string;
  comment: string | null;
  logged_at: string;
  // Joined fields
  task_title?: string;
  member_name?: string;
}

export interface ActivityEntry {
  id: string;
  task_id: string;
  member_id: string | null;
  action_type: string;
  old_value: string | null;
  new_value: string | null;
  lead_time_hours: number | null;
  metadata: Record<string, unknown>;
  created_at: string;
  // Joined fields
  task_title?: string;
  member_name?: string;
}

// =============================================
// Constants
// =============================================

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type BurnRateLevel = 'NORMAL' | 'WARNING' | 'CRITICAL';
export type EmailNotificationStatus = 'SENT' | 'FAILED' | 'SKIPPED';

export interface EmailNotification {
  id: string;
  project_id: string | null;
  flow_name: string;
  recipient_email: string;
  subject: string;
  dedup_key: string;
  status: EmailNotificationStatus;
  error_message: string | null;
  payload_summary: Record<string, unknown>;
  sent_at: string;
}

export interface ForecastSummary {
  days_to_deadline?: number;
  forecast_days_remaining?: number;
  forecast_completion_date?: string;
  estimated_slip_days?: number;
  velocity_points_per_day?: number;
  risk_level?: RiskLevel;
  ai_source?: string;
  root_causes?: string[];
  priority_actions?: string[];
  top_risk_task_ids?: string[];
}

export interface BurnRateSummary {
  total_estimated_hours: number;
  total_logged_hours: number;
  burn_rate_pct: number;
  estimated_cost: number;
  actual_cost: number;
  cost_burn_pct: number;
  burn_rate_score: number | null;
  level: BurnRateLevel;
  overtime_count: number;
  ai_summary?: string | null;
  created_at?: string | null;
}

export const RISK_LEVEL_COLORS: Record<RiskLevel, string> = {
  LOW: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200',
  MEDIUM: 'bg-amber-100 text-amber-700 ring-1 ring-amber-200',
  HIGH: 'bg-orange-100 text-orange-700 ring-1 ring-orange-200',
  CRITICAL: 'bg-red-100 text-red-700 ring-1 ring-red-200',
};

export const TASK_STATUSES: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];

export const STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: '📝 To Do',
  IN_PROGRESS: '🔄 In Progress',
  IN_REVIEW: '👀 In Review',
  DONE: '✅ Done',
};

export const STATUS_COLORS: Record<TaskStatus, { bg: string; border: string; header: string }> = {
  TODO: { bg: 'bg-slate-50', border: 'border-slate-200', header: 'bg-slate-200 text-slate-700' },
  IN_PROGRESS: { bg: 'bg-blue-50', border: 'border-blue-200', header: 'bg-blue-200 text-blue-700' },
  IN_REVIEW: { bg: 'bg-amber-50', border: 'border-amber-200', header: 'bg-amber-200 text-amber-700' },
  DONE: { bg: 'bg-emerald-50', border: 'border-emerald-200', header: 'bg-emerald-200 text-emerald-700' },
};

export const PRIORITY_COLORS: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-600',
  MEDIUM: 'bg-blue-100 text-blue-600',
  HIGH: 'bg-orange-100 text-orange-600',
  URGENT: 'bg-red-100 text-red-600',
};
