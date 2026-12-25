'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  EmailNotification,
  ForecastsResponse,
  Project,
  RISK_LEVEL_COLORS,
} from '@/lib/types';
import {
  BURN_LEVEL_COLORS,
  MonitoringFlowKey,
  RISK_SCORE_TEXT,
} from './config';
import FlowTriggerCards, { FlowRunResult } from './FlowTriggerCards';
import RiskForecastTab from './RiskForecastTab';
import WeeklyReportTab from './WeeklyReportTab';
import BurnRateTab from './BurnRateTab';
import EmailLogsTab from './EmailLogsTab';

type TabKey = 'risk' | 'weekly' | 'burn' | 'emails';

const EMPTY_FORECASTS: ForecastsResponse = {
  project_id: null,
  project: null,
  risk_score: 0,
  risk_level: 'LOW',
  forecast_summary: {},
  latest_risk_report: null,
  burn_rate: {
    logged_hours: 0,
    estimated_hours: 0,
    burn_rate_pct: 0,
    estimated_cost: 0,
    actual_cost: 0,
    cost_burn_pct: 0,
    level: 'NORMAL',
  },
  project_burn_rates: [],
  risky_tasks: [],
  overtime_members: [],
  member_workloads: [],
  latest_weekly_report: null,
  weekly_reports: [],
  latest_burn_report: null,
  reports: [],
  notification_summary: { sent: 0, skipped: 0, failed: 0, total: 0 },
};

export default function MonitoringDashboard() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [data, setData] = useState<ForecastsResponse>(EMPTY_FORECASTS);
  const [notifications, setNotifications] = useState<EmailNotification[]>([]);
  const [emailFlowFilter, setEmailFlowFilter] = useState('');
  const [activeTab, setActiveTab] = useState<TabKey>('risk');

  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isLoadingEmails, setIsLoadingEmails] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [runs, setRuns] = useState<Record<MonitoringFlowKey, FlowRunResult>>({
    'forecast-risk': { status: 'idle' },
    'weekly-report': { status: 'idle' },
    'burn-rate': { status: 'idle' },
  });

  // 1. Tải danh sách dự án từ /api/projects
  useEffect(() => {
    fetch('/api/projects', { cache: 'no-store' })
      .then((res) => res.json())
      .then((list) => {
        const rows: Project[] = Array.isArray(list) ? list : [];
        setProjects(rows);
        if (rows.length > 0) {
          setSelectedProjectId(rows[0].id);
        }
      })
      .catch((err) => {
        console.error('Failed to load projects:', err);
        setFetchError('Không thể tải danh sách dự án từ /api/projects.');
      })
      .finally(() => setIsLoadingProjects(false));
  }, []);

  // 2. Tải dữ liệu forecasts + reports
  const fetchForecasts = useCallback(async (projectId: string) => {
    if (!projectId) return;
    setIsLoadingData(true);
    setFetchError(null);
    try {
      const res = await fetch(`/api/forecasts?projectId=${encodeURIComponent(projectId)}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) {
        setFetchError(json.error || 'Không thể tải dữ liệu giám sát.');
        return;
      }
      setData(json as ForecastsResponse);
    } catch (err) {
      console.error('Failed to fetch forecasts:', err);
      setFetchError('Lỗi kết nối khi tải dữ liệu /api/forecasts.');
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  // 3. Tải lịch sử email notifications
  const fetchNotifications = useCallback(async (projectId: string, flowName: string) => {
    if (!projectId) return;
    setIsLoadingEmails(true);
    try {
      const params = new URLSearchParams({
        projectId,
        limit: '50',
      });
      if (flowName) params.set('flowName', flowName);
      const res = await fetch(`/api/notifications?${params.toString()}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.ok && Array.isArray(json.notifications)) {
        setNotifications(json.notifications);
      } else {
        setNotifications([]);
      }
    } catch (err) {
      console.error('Failed to fetch email notifications:', err);
      setNotifications([]);
    } finally {
      setIsLoadingEmails(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      fetchForecasts(selectedProjectId);
    }
  }, [selectedProjectId, fetchForecasts]);

  useEffect(() => {
    if (selectedProjectId) {
      fetchNotifications(selectedProjectId, emailFlowFilter);
    }
  }, [selectedProjectId, emailFlowFilter, fetchNotifications]);

  // 4. Kích hoạt thủ công Luồng 9 / 10 / 12 qua /api/n8n/[flow]
  const handleTriggerFlow = useCallback(
    async (flow: MonitoringFlowKey, force: boolean) => {
      if (!selectedProjectId) return;
      setRuns((prev) => ({
        ...prev,
        [flow]: { status: 'running' },
      }));

      try {
        const res = await fetch(`/api/n8n/${flow}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_id: selectedProjectId,
            force,
          }),
        });
        const out = await res.json();
        const payload = out?.data;
        const ok = Boolean(out?.ok && res.ok && payload?.ok !== false);

        if (!ok) {
          const errMsg =
            (payload && typeof payload === 'object' && 'error' in payload && String(payload.error)) ||
            out?.error ||
            `n8n trả về lỗi HTTP ${out?.status ?? res.status}`;
          setRuns((prev) => ({
            ...prev,
            [flow]: {
              status: 'error',
              httpStatus: out?.status ?? res.status,
              durationMs: out?.duration_ms,
              message: errMsg,
              payload: payload ?? out,
              at: new Date().toISOString(),
            },
          }));
          return;
        }

        const emailStatus =
          payload && typeof payload === 'object' && 'email_status' in payload
            ? `Email: ${String(payload.email_status)}`
            : '';
        const summaryText =
          payload && typeof payload === 'object' && 'summary' in payload && payload.summary
            ? String(payload.summary)
            : 'Đã thực thi thành công trên n8n.';

        setRuns((prev) => ({
          ...prev,
          [flow]: {
            status: 'success',
            httpStatus: out?.status ?? res.status,
            durationMs: out?.duration_ms,
            message: [summaryText, emailStatus].filter(Boolean).join(' · '),
            payload,
            at: new Date().toISOString(),
          },
        }));

        // Tự động làm mới dữ liệu sau khi workflow hoàn tất
        await Promise.all([
          fetchForecasts(selectedProjectId),
          fetchNotifications(selectedProjectId, emailFlowFilter),
        ]);
      } catch (err) {
        setRuns((prev) => ({
          ...prev,
          [flow]: {
            status: 'error',
            message: err instanceof Error ? err.message : 'Không thể kết nối API proxy n8n.',
            at: new Date().toISOString(),
          },
        }));
      }
    },
    [selectedProjectId, emailFlowFilter, fetchForecasts, fetchNotifications]
  );

  const handleRefreshAll = () => {
    if (!selectedProjectId) return;
    fetchForecasts(selectedProjectId);
    fetchNotifications(selectedProjectId, emailFlowFilter);
  };

  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
    { key: 'risk', label: 'Dự báo & Rủi ro (Luồng 9)', count: data.risky_tasks.length },
    { key: 'weekly', label: 'Báo cáo Tuần AI (Luồng 10)', count: data.weekly_reports.length },
    { key: 'burn', label: 'Burn Rate & Overtime (Luồng 12)', count: data.overtime_members.length },
    { key: 'emails', label: 'Lịch sử Email (Email Logs)', count: data.notification_summary.total },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      {/* Header riêng */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md shadow-xs">
        <div className="mx-auto max-w-7xl px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-orange-500 to-rose-600 text-xl text-white shadow-md shadow-rose-200">
                🛡️
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  Giám sát Rủi ro, Báo cáo &amp; Burn Rate (Luồng 9–10–12)
                </h1>
                <p className="text-xs text-slate-500">
                  Trang độc lập theo dõi dự báo tiến độ, báo cáo điều hành tuần AI, tiêu hao giờ làm &amp; nhật ký email chống trùng
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 shadow-2xs focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500">
                <span className="mr-2 text-xs font-semibold uppercase text-slate-500">📁 Dự án:</span>
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  disabled={isLoadingProjects || projects.length === 0}
                  className="max-w-[210px] cursor-pointer truncate bg-transparent text-sm font-semibold text-slate-900 focus:outline-none"
                >
                  {projects.length === 0 ? (
                    <option value="">Đang tải...</option>
                  ) : (
                    projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <button
                type="button"
                onClick={handleRefreshAll}
                disabled={isLoadingData || !selectedProjectId}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
              >
                <span className={isLoadingData ? 'animate-spin' : ''}>↻</span>
                <span>Làm mới</span>
              </button>

              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50"
              >
                <span>←</span>
                <span>Bảng Kanban</span>
              </Link>

              <Link
                href="/planning"
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 shadow-2xs transition hover:bg-indigo-100"
              >
                <span>🧭</span>
                <span>Lập kế hoạch AI</span>
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-5 sm:px-6 lg:px-8">
        {fetchError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            ⚠️ {fetchError}
          </div>
        )}

        {/* 4 thẻ KPI tổng quan */}
        <section aria-label="KPI tổng quan" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Forecast Risk */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Forecast Risk
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${RISK_LEVEL_COLORS[data.risk_level]}`}>
                {data.risk_level}
              </span>
            </div>
            <div className={`mt-2 text-2xl font-extrabold ${RISK_SCORE_TEXT[data.risk_level]}`}>
              {data.risk_score.toFixed(1)}
              <span className="ml-1 text-sm font-semibold text-slate-400">/100</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {data.risky_tasks.length} task rủi ro cao hoặc dự báo trễ hạn
            </div>
          </div>

          {/* 2. Burn Rate (%) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Burn Rate
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${BURN_LEVEL_COLORS[data.burn_rate.level]}`}>
                {data.burn_rate.level}
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">
              {data.burn_rate.burn_rate_pct.toFixed(1)}%
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {data.burn_rate.logged_hours}h / {data.burn_rate.estimated_hours}h ước tính
            </div>
          </div>

          {/* 3. Thành viên Overtime */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Thành viên Overtime
              </span>
              <span className="text-base">👥</span>
            </div>
            <div
              className={`mt-2 text-2xl font-extrabold ${
                data.overtime_members.length > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {data.overtime_members.length}
              <span className="ml-1 text-sm font-semibold text-slate-400">
                / {data.member_workloads.length}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Vượt hoặc tiệm cận <code className="rounded bg-slate-100 px-1 py-0.2 font-mono text-[10px]">weekly_capacity_hours</code>
            </div>
          </div>

          {/* 4. Thông báo Email */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Thông báo Email
              </span>
              <span className="text-base">✉️</span>
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">
              {data.notification_summary.total}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="text-emerald-700">SENT: {data.notification_summary.sent}</span>
              <span className="text-slate-500">SKIPPED: {data.notification_summary.skipped}</span>
              <span className="text-red-600">FAILED: {data.notification_summary.failed}</span>
            </div>
          </div>
        </section>

        {/* Bảng điều khiển kích hoạt 3 luồng */}
        <FlowTriggerCards
          projectId={selectedProjectId}
          runs={runs}
          onTrigger={handleTriggerFlow}
        />

        {/* Khu vực 4 tab chi tiết */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap gap-1 border-b border-slate-200 px-4 pt-3">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-2 rounded-t-xl border-b-2 px-3.5 py-2.5 text-xs font-bold transition ${
                    isActive
                      ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700'
                      : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                        isActive ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="p-5">
            {isLoadingData && activeTab !== 'emails' ? (
              <div className="flex h-44 items-center justify-center">
                <div className="text-center">
                  <div className="inline-block h-7 w-7 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
                  <p className="mt-2 text-xs text-slate-500">Đang tải dữ liệu giám sát...</p>
                </div>
              </div>
            ) : activeTab === 'risk' ? (
              <RiskForecastTab
                riskScore={data.risk_score}
                riskLevel={data.risk_level}
                forecastSummary={data.forecast_summary}
                latestRiskReport={data.latest_risk_report}
                riskyTasks={data.risky_tasks}
              />
            ) : activeTab === 'weekly' ? (
              <WeeklyReportTab
                latestWeeklyReport={data.latest_weekly_report}
                weeklyReports={data.weekly_reports}
              />
            ) : activeTab === 'burn' ? (
              <BurnRateTab
                projectBurnRates={data.project_burn_rates}
                currentProjectId={selectedProjectId}
                memberWorkloads={data.member_workloads}
                latestBurnReport={data.latest_burn_report}
              />
            ) : (
              <EmailLogsTab
                notifications={notifications}
                flowFilter={emailFlowFilter}
                onFlowFilterChange={setEmailFlowFilter}
                isLoading={isLoadingEmails}
              />
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
