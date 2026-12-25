'use client';

import { useState } from 'react';
import { MonitoringReport } from '@/lib/types';
import { asStringList, formatDateTimeVN } from './config';

interface WeeklyReportTabProps {
  latestWeeklyReport: MonitoringReport | null;
  weeklyReports: MonitoringReport[];
}

export default function WeeklyReportTab({
  latestWeeklyReport,
  weeklyReports,
}: WeeklyReportTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activeReport =
    weeklyReports.find((r) => r.id === selectedId) || latestWeeklyReport || weeklyReports[0] || null;

  if (!activeReport) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
        <div className="text-3xl">📰</div>
        <h3 className="mt-2 text-sm font-bold text-slate-800">
          Chưa có báo cáo tuần nào (WEEKLY_EXECUTIVE / WEEKLY_REPORT)
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
          Hãy bấm nút <strong>Chạy Luồng 10 thủ công</strong> ở phía trên để Gemini AI tổng hợp KPI 7 ngày và tạo báo cáo điều hành đầu tiên.
        </p>
      </div>
    );
  }

  const fs = activeReport.forecast_summary || {};
  const metrics = activeReport.metrics || {};
  const highlights = asStringList(fs.highlights);
  const risks = asStringList(fs.risks);
  const nextActions = asStringList(fs.next_actions);
  const weekLabel =
    (typeof fs.week_label === 'string' && fs.week_label) ||
    (typeof metrics.week_label === 'string' && metrics.week_label) ||
    null;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      {/* Nội dung báo cáo đang chọn */}
      <div className="lg:col-span-2 space-y-4">
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 to-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                {activeReport.report_type}
              </span>
              {weekLabel && (
                <span className="rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                  Tuần {weekLabel}
                </span>
              )}
              {typeof fs.ai_source === 'string' && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  Nguồn: {fs.ai_source}
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-500">
              {formatDateTimeVN(activeReport.created_at)}
            </span>
          </div>

          <h3 className="mt-3 text-sm font-bold text-slate-900">
            Tóm tắt điều hành (Executive Summary)
          </h3>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
            {activeReport.summary || activeReport.ai_summary}
          </p>

          {/* KPI nhỏ từ metrics JSONB */}
          {Object.keys(metrics).length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                <div className="text-[10px] uppercase text-slate-500">Tiến độ tổng</div>
                <div className="mt-0.5 text-base font-bold text-indigo-700">
                  {metrics.completion_rate_pct !== undefined ? `${metrics.completion_rate_pct}%` : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                <div className="text-[10px] uppercase text-slate-500">Done 7 ngày</div>
                <div className="mt-0.5 text-base font-bold text-emerald-700">
                  {metrics.completed_tasks_7d !== undefined ? String(metrics.completed_tasks_7d) : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                <div className="text-[10px] uppercase text-slate-500">Bottleneck</div>
                <div className="mt-0.5 text-base font-bold text-amber-700">
                  {metrics.bottleneck_tasks !== undefined ? String(metrics.bottleneck_tasks) : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                <div className="text-[10px] uppercase text-slate-500">Quá hạn</div>
                <div className="mt-0.5 text-base font-bold text-red-600">
                  {metrics.overdue_tasks !== undefined ? String(metrics.overdue_tasks) : '—'}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Highlights / Risks / Next Actions */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
            <h4 className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
              <span>✨</span> Điểm sáng (Highlights)
            </h4>
            {highlights.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-700">
                {highlights.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs italic text-slate-400">Chưa có mục chi tiết.</p>
            )}
          </div>

          <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4">
            <h4 className="flex items-center gap-1.5 text-xs font-bold text-red-800">
              <span>⚠️</span> Rủi ro (Risks)
            </h4>
            {risks.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-700">
                {risks.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs italic text-slate-400">Chưa có mục chi tiết.</p>
            )}
          </div>

          <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4">
            <h4 className="flex items-center gap-1.5 text-xs font-bold text-blue-800">
              <span>🎯</span> Hành động tuần tới
            </h4>
            {nextActions.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-700">
                {nextActions.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs italic text-slate-400">Chưa có mục chi tiết.</p>
            )}
          </div>
        </div>
      </div>

      {/* Lịch sử các tuần trước */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
          Lịch sử báo cáo tuần ({weeklyReports.length})
        </h4>
        <div className="mt-3 space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {weeklyReports.map((report) => {
            const isSelected = report.id === activeReport.id;
            const rWeek =
              (typeof report.forecast_summary?.week_label === 'string' && report.forecast_summary.week_label) ||
              (typeof report.metrics?.week_label === 'string' && report.metrics.week_label) ||
              null;
            return (
              <button
                key={report.id}
                type="button"
                onClick={() => setSelectedId(report.id)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? 'border-indigo-400 bg-indigo-50 ring-1 ring-indigo-200'
                    : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-800">
                    {rWeek ? `Tuần ${rWeek}` : report.report_type}
                  </span>
                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 border border-slate-200">
                    {report.report_type === 'WEEKLY_EXECUTIVE' ? 'EXEC' : 'LEGACY'}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">
                  {report.summary || report.ai_summary}
                </p>
                <div className="mt-1.5 text-[10px] text-slate-400">
                  {formatDateTimeVN(report.created_at)}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
