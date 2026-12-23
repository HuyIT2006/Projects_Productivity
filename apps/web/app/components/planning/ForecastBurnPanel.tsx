'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BurnRateLevel,
  BurnRateSummary,
  EmailNotification,
  ForecastSummary,
  RISK_LEVEL_COLORS,
  RiskLevel,
} from '@/lib/types';

interface RiskyTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_date: string | null;
  forecast_due_at: string | null;
  risk_score: number;
  risk_level: RiskLevel;
  assignee_name: string | null;
}

interface OvertimeMember {
  id: string;
  full_name: string;
  email: string;
  weekly_capacity_hours: number;
  logged_hours_7d: number;
  overtime_hours: number;
  utilization_pct: number;
  active_tasks: number;
}

interface ForecastApiResponse {
  risk: {
    risk_score: number | null;
    risk_level: RiskLevel;
    summary: string | null;
    forecast_summary: ForecastSummary;
    created_at: string | null;
  };
  burn_rate: BurnRateSummary;
  risky_tasks: RiskyTask[];
  overtime_members: OvertimeMember[];
  latest_weekly_report: {
    id: string;
    report_type: string;
    risk_score: number | null;
    summary: string;
    created_at: string;
  } | null;
}

type TriggerKey = 'forecast-risk' | 'weekly-report' | 'burn-rate';

const TRIGGER_BUTTONS: Array<{
  key: TriggerKey;
  label: string;
  short: string;
  className: string;
}> = [
  {
    key: 'forecast-risk',
    label: 'Chạy Dự báo & Rủi ro (Luồng 9)',
    short: 'Luồng 9',
    className: 'bg-orange-600 hover:bg-orange-700 text-white',
  },
  {
    key: 'weekly-report',
    label: 'Tạo Báo cáo Tuần (Luồng 10)',
    short: 'Luồng 10',
    className: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  },
  {
    key: 'burn-rate',
    label: 'Kiểm tra Burn Rate & Overtime (Luồng 12)',
    short: 'Luồng 12',
    className: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
];

const BURN_COLORS: Record<BurnRateLevel, string> = {
  NORMAL: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200',
  WARNING: 'bg-amber-100 text-amber-700 ring-1 ring-amber-200',
  CRITICAL: 'bg-red-100 text-red-700 ring-1 ring-red-200',
};

const EMAIL_STATUS_COLORS: Record<string, string> = {
  SENT: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200',
  FAILED: 'bg-red-100 text-red-700 ring-1 ring-red-200',
  SKIPPED: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
};

const fmtDate = (d: string | null) =>
  d ? new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

const fmtTime = (d: string | null) =>
  d ? new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '—';

interface ForecastBurnPanelProps {
  projectId: string;
  onRefreshParent: () => Promise<unknown>;
}

export default function ForecastBurnPanel({ projectId, onRefreshParent }: ForecastBurnPanelProps) {
  const [forecast, setForecast] = useState<ForecastApiResponse | null>(null);
  const [notifications, setNotifications] = useState<EmailNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [runningKey, setRunningKey] = useState<TriggerKey | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [tab, setTab] = useState<'overview' | 'emails'>('overview');

  const loadData = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const [fRes, nRes] = await Promise.all([
        fetch(`/api/forecasts?projectId=${encodeURIComponent(projectId)}`, { cache: 'no-store' }),
        fetch(`/api/notifications?projectId=${encodeURIComponent(projectId)}&limit=30`, { cache: 'no-store' }),
      ]);
      if (fRes.ok) {
        setForecast(await fRes.json());
      }
      if (nRes.ok) {
        const list = await nRes.json();
        setNotifications(Array.isArray(list) ? list : []);
      }
    } catch (error) {
      console.error('Failed to load forecast/notifications:', error);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    (async () => {
      try {
        const [fRes, nRes] = await Promise.all([
          fetch(`/api/forecasts?projectId=${encodeURIComponent(projectId)}`, { cache: 'no-store' }),
          fetch(`/api/notifications?projectId=${encodeURIComponent(projectId)}&limit=30`, { cache: 'no-store' }),
        ]);
        if (cancelled) return;
        if (fRes.ok) {
          setForecast(await fRes.json());
        }
        if (nRes.ok) {
          const list = await nRes.json();
          setNotifications(Array.isArray(list) ? list : []);
        }
      } catch (error) {
        if (!cancelled) console.error('Failed to load forecast/notifications:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const triggerWorkflow = async (key: TriggerKey, label: string) => {
    if (!projectId) return;
    setRunningKey(key);
    setFeedback(null);
    try {
      const res = await fetch(`/api/n8n/${key}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projectId, force: true }),
      });
      const out = await res.json();
      if (!res.ok || !out.ok) {
        setFeedback({
          type: 'error',
          message: `${label} thất bại: ${out.error || `HTTP ${res.status}`}`,
        });
      } else {
        const summary =
          out.data && typeof out.data === 'object' && 'summary' in out.data && typeof out.data.summary === 'string'
            ? out.data.summary
            : out.data && typeof out.data === 'object' && 'message' in out.data && typeof out.data.message === 'string'
              ? out.data.message
              : 'Đã chạy xong và cập nhật dữ liệu mới nhất.';
        setFeedback({
          type: 'success',
          message: `${label} hoàn tất (${out.duration_ms ?? 0}ms): ${summary}`,
        });
        await Promise.all([loadData(), onRefreshParent()]);
      }
    } catch {
      setFeedback({
        type: 'error',
        message: `${label} lỗi kết nối tới API Next.js.`,
      });
    } finally {
      setRunningKey(null);
    }
  };

  const riskScore = forecast?.risk?.risk_score ?? null;
  const riskLevel: RiskLevel = forecast?.risk?.risk_level ?? 'LOW';
  const burnPct = forecast?.burn_rate?.burn_rate_pct ?? 0;
  const burnLevel: BurnRateLevel = forecast?.burn_rate?.level ?? 'NORMAL';
  const overtimeCount = forecast?.burn_rate?.overtime_count ?? 0;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Dự báo Rủi ro, Burn Rate & Cảnh báo Email (Luồng 9, 10, 12)
          </h2>
          <p className="text-xs text-slate-500">
            Theo dõi rủi ro trễ hạn, tốc độ tiêu hao giờ làm, overtime và lịch sử gửi email tự động.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {TRIGGER_BUTTONS.map((btn) => (
            <button
              key={btn.key}
              onClick={() => triggerWorkflow(btn.key, btn.short)}
              disabled={!projectId || runningKey !== null}
              className={`rounded-lg px-3 py-2 text-xs font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${btn.className}`}
            >
              {runningKey === btn.key ? `⏳ Đang chạy ${btn.short}…` : btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI nhanh */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500">Forecast Risk</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${RISK_LEVEL_COLORS[riskLevel]}`}>
              {riskLevel}
            </span>
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {riskScore === null ? '—' : `${riskScore}%`}
          </p>
          <p className="text-xs text-slate-400">
            Cập nhật: {fmtTime(forecast?.risk?.created_at ?? null)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500">Burn Rate</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${BURN_COLORS[burnLevel]}`}>
              {burnLevel}
            </span>
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{burnPct}%</p>
          <p className="text-xs text-slate-400">
            {forecast?.burn_rate?.total_logged_hours ?? 0}h / {forecast?.burn_rate?.total_estimated_hours ?? 0}h ước tính
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <span className="text-xs font-medium uppercase tracking-wide text-slate-500">Thành viên Overtime</span>
          <p className={`mt-1 text-2xl font-bold ${overtimeCount > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
            {overtimeCount}
          </p>
          <p className="text-xs text-slate-400">
            Vượt weekly capacity / đạt tải tối đa
          </p>
        </div>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div
          className={`mb-4 rounded-lg border px-3 py-2 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Tabs */}
      <div className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setTab('overview')}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            tab === 'overview' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Tổng quan ({(forecast?.risky_tasks.length ?? 0) + overtimeCount})
        </button>
        <button
          onClick={() => setTab('emails')}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            tab === 'emails' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Email Logs ({notifications.length})
        </button>
        <button
          onClick={loadData}
          disabled={loading}
          className="ml-auto rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          {loading ? 'Đang tải…' : '↻ Tải lại'}
        </button>
      </div>

      {tab === 'overview' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              Task rủi ro / Dự báo trễ hạn
            </h3>
            {forecast?.risky_tasks.length ? (
              <div className="space-y-2">
                {forecast.risky_tasks.slice(0, 6).map((t) => (
                  <div key={t.id} className="rounded-lg border border-slate-200 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">{t.title}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${RISK_LEVEL_COLORS[t.risk_level] || RISK_LEVEL_COLORS.LOW}`}>
                        {t.risk_level} {t.risk_score}%
                      </span>
                    </div>
                    <p className="mt-1 text-slate-500">
                      {t.assignee_name || 'Chưa giao'} · Hạn: {fmtDate(t.due_date)} · Dự báo: {fmtDate(t.forecast_due_at)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-slate-200 p-4 text-xs italic text-slate-400">
                Chưa có task rủi ro cao hoặc dự báo trễ hạn.
              </p>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                Thành viên Overtime / Đầy tải
              </h3>
              {forecast?.overtime_members.length ? (
                <div className="space-y-2">
                  {forecast.overtime_members.map((m) => (
                    <div key={m.id} className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800">{m.full_name}</span>
                        <span className="font-semibold text-red-600">
                          {m.logged_hours_7d}h / {m.weekly_capacity_hours}h ({m.utilization_pct}%)
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-500">
                        Task đang mở: {m.active_tasks} · Overtime: {m.overtime_hours}h
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-slate-200 p-4 text-xs italic text-slate-400">
                  Không có thành viên nào vượt ngưỡng overtime.
                </p>
              )}
            </div>

            {forecast?.latest_weekly_report && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 text-xs">
                <div className="flex items-center justify-between font-semibold text-indigo-800">
                  <span>Báo cáo tuần gần nhất</span>
                  <span className="font-normal text-indigo-500">{fmtTime(forecast.latest_weekly_report.created_at)}</span>
                </div>
                <p className="mt-1 text-slate-700">{forecast.latest_weekly_report.summary}</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 uppercase text-slate-500">
                <th className="py-2 pr-3">Flow</th>
                <th className="py-2 pr-3">Người nhận</th>
                <th className="py-2 pr-3">Tiêu đề</th>
                <th className="py-2 pr-3">Trạng thái</th>
                <th className="py-2 pr-3">Thời gian</th>
                <th className="py-2">Lỗi</th>
              </tr>
            </thead>
            <tbody>
              {notifications.map((n) => (
                <tr key={n.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-600">{n.flow_name}</td>
                  <td className="py-2 pr-3 text-slate-700">{n.recipient_email}</td>
                  <td className="py-2 pr-3 font-medium text-slate-800">{n.subject}</td>
                  <td className="py-2 pr-3">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${EMAIL_STATUS_COLORS[n.status] || EMAIL_STATUS_COLORS.SKIPPED}`}>
                      {n.status}
                    </span>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap text-slate-500">{fmtTime(n.sent_at)}</td>
                  <td className="py-2 text-red-600">{n.error_message || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!notifications.length && (
            <p className="py-6 text-center text-xs italic text-slate-400">
              Chưa có lịch sử gửi email nào cho dự án này.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
