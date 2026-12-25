import { BurnRateLevel, EmailNotificationStatus, RiskLevel } from '@/lib/types';

export type MonitoringFlowKey = 'forecast-risk' | 'weekly-report' | 'burn-rate';

export interface MonitoringFlowConfig {
  key: MonitoringFlowKey;
  number: string;
  flowName: string;
  title: string;
  subtitle: string;
  cronLabel: string;
  dedupLabel: string;
  accent: {
    border: string;
    badge: string;
    button: string;
    iconBg: string;
  };
  icon: string;
}

export const MONITORING_FLOWS: MonitoringFlowConfig[] = [
  {
    key: 'forecast-risk',
    number: 'Luồng 9',
    flowName: 'flow9_risk_scoring',
    title: 'Dự báo & Chấm điểm Rủi ro',
    subtitle: 'Tính velocity 14 ngày, dự báo ngày hoàn thành và phân tích nguyên nhân trễ hạn bằng Gemini AI.',
    cronLabel: '08:00 hằng ngày (Asia/Ho_Chi_Minh)',
    dedupLabel: 'Chống trùng email 24h theo dự án & mức rủi ro',
    accent: {
      border: 'border-orange-200 hover:border-orange-300',
      badge: 'bg-orange-50 text-orange-700 border-orange-200',
      button: 'bg-orange-600 hover:bg-orange-700 shadow-orange-200',
      iconBg: 'bg-orange-100 text-orange-700',
    },
    icon: '🎯',
  },
  {
    key: 'weekly-report',
    number: 'Luồng 10',
    flowName: 'flow10_weekly_report',
    title: 'Báo cáo Điều hành Tuần AI',
    subtitle: 'Tổng hợp KPI 7 ngày, hiệu suất thành viên và xuất bản tin điều hành WEEKLY_EXECUTIVE gửi PM.',
    cronLabel: '08:30 Thứ Hai hằng tuần (Asia/Ho_Chi_Minh)',
    dedupLabel: 'Chống trùng newsletter 6 ngày theo tuần ISO',
    accent: {
      border: 'border-indigo-200 hover:border-indigo-300',
      badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      button: 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200',
      iconBg: 'bg-indigo-100 text-indigo-700',
    },
    icon: '📰',
  },
  {
    key: 'burn-rate',
    number: 'Luồng 12',
    flowName: 'flow12_burn_rate',
    title: 'Burn Rate & Cảnh báo Overtime',
    subtitle: 'Giám sát tốc độ tiêu hao giờ/chi phí, phát hiện nhân sự quá tải và gợi ý san tải bằng AI.',
    cronLabel: 'Mỗi 4 giờ (Asia/Ho_Chi_Minh)',
    dedupLabel: 'Chống trùng cảnh báo 24h, tách email PM & member',
    accent: {
      border: 'border-rose-200 hover:border-rose-300',
      badge: 'bg-rose-50 text-rose-700 border-rose-200',
      button: 'bg-rose-600 hover:bg-rose-700 shadow-rose-200',
      iconBg: 'bg-rose-100 text-rose-700',
    },
    icon: '🔥',
  },
];

export const BURN_LEVEL_COLORS: Record<BurnRateLevel, string> = {
  NORMAL: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  WARNING: 'bg-amber-100 text-amber-700 border-amber-200',
  CRITICAL: 'bg-red-100 text-red-700 border-red-200',
};

export const BURN_BAR_COLORS: Record<BurnRateLevel, string> = {
  NORMAL: 'bg-emerald-500',
  WARNING: 'bg-amber-500',
  CRITICAL: 'bg-red-500',
};

export const EMAIL_STATUS_COLORS: Record<EmailNotificationStatus, string> = {
  SENT: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  SKIPPED: 'bg-slate-100 text-slate-600 border-slate-200',
  FAILED: 'bg-red-100 text-red-700 border-red-200',
};

export const RISK_SCORE_TEXT: Record<RiskLevel, string> = {
  LOW: 'text-emerald-600',
  MEDIUM: 'text-amber-600',
  HIGH: 'text-orange-600',
  CRITICAL: 'text-red-600',
};

export const FLOW_NAME_LABELS: Record<string, string> = {
  flow9_risk_scoring: 'Luồng 9 (Risk)',
  flow10_weekly_report: 'Luồng 10 (Weekly)',
  flow12_burn_rate: 'Luồng 12 (Burn)',
};

export function formatDateTimeVN(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateVN(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item)).filter((s) => s.trim().length > 0);
}
