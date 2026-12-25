'use client';

import {
  ForecastSummary,
  MonitoringReport,
  RISK_LEVEL_COLORS,
  RiskLevel,
  Task,
} from '@/lib/types';
import { asStringList, formatDateTimeVN, formatDateVN, RISK_SCORE_TEXT } from './config';

interface RiskForecastTabProps {
  riskScore: number;
  riskLevel: RiskLevel;
  forecastSummary: ForecastSummary;
  latestRiskReport: MonitoringReport | null;
  riskyTasks: Task[];
}

export default function RiskForecastTab({
  riskScore,
  riskLevel,
  forecastSummary,
  latestRiskReport,
  riskyTasks,
}: RiskForecastTabProps) {
  const rootCauses = asStringList(forecastSummary.root_causes);
  const priorityActions = asStringList(forecastSummary.priority_actions);

  return (
    <div className="space-y-5">
      {/* Tóm tắt phân tích AI gần nhất */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-base">🤖</span>
            <h3 className="text-sm font-bold text-slate-900">Phân tích Dự báo Rủi ro gần nhất (Luồng 9)</h3>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${RISK_LEVEL_COLORS[riskLevel]}`}>
              {riskLevel} · {riskScore.toFixed(1)}/100
            </span>
          </div>
          <div className="text-[11px] text-slate-500">
            {latestRiskReport ? (
              <span>
                Cập nhật: <strong>{formatDateTimeVN(latestRiskReport.created_at)}</strong>
                {forecastSummary.ai_source ? ` · Nguồn: ${forecastSummary.ai_source}` : ''}
              </span>
            ) : (
              <span>Chưa có báo cáo DEADLINE_RISK — hãy bấm chạy Luồng 9</span>
            )}
          </div>
        </div>

        <p className="mt-2.5 text-sm leading-relaxed text-slate-700">
          {latestRiskReport?.summary ||
            latestRiskReport?.ai_summary ||
            'Chưa có tóm tắt AI cho dự án này. Khi bạn kích hoạt Luồng 9 (hoặc Cron 08:00 hằng ngày), hệ thống sẽ tính velocity 14 ngày, dự báo ngày hoàn thành từng task và xuất khuyến nghị tại đây.'}
        </p>

        {/* Các chỉ số forecast chính */}
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] text-slate-500">Velocity (14 ngày)</div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {forecastSummary.velocity_points_per_day !== undefined
                ? `${forecastSummary.velocity_points_per_day} SP/ngày`
                : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] text-slate-500">Dự báo hoàn thành</div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {formatDateVN(forecastSummary.forecast_completion_date)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] text-slate-500">Lệch so với Deadline</div>
            <div
              className={`mt-0.5 text-sm font-bold ${
                (forecastSummary.estimated_slip_days ?? 0) > 0
                  ? 'text-red-600'
                  : 'text-emerald-600'
              }`}
            >
              {forecastSummary.estimated_slip_days !== undefined
                ? `${forecastSummary.estimated_slip_days > 0 ? '+' : ''}${forecastSummary.estimated_slip_days} ngày`
                : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] text-slate-500">Task rủi ro / trễ dự báo</div>
            <div className={`mt-0.5 text-sm font-bold ${RISK_SCORE_TEXT[riskLevel]}`}>
              {riskyTasks.length} task
            </div>
          </div>
        </div>

        {(rootCauses.length > 0 || priorityActions.length > 0) && (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {rootCauses.length > 0 && (
              <div className="rounded-xl border border-orange-200 bg-white p-3">
                <h4 className="text-xs font-bold text-orange-700">Nguyên nhân gốc rễ</h4>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700">
                  {rootCauses.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {priorityActions.length > 0 && (
              <div className="rounded-xl border border-indigo-200 bg-white p-3">
                <h4 className="text-xs font-bold text-indigo-700">Hành động ưu tiên</h4>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700">
                  {priorityActions.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bảng task rủi ro cao hoặc dự báo trễ hạn */}
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Danh sách Task rủi ro cao / Dự báo trễ hạn ({riskyTasks.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            Lọc: <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">HIGH/CRITICAL</code> hoặc <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">forecast_due_at &gt; due_date</code>
          </span>
        </div>

        {riskyTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-500">
            Chưa phát hiện task nào ở mức rủi ro cao hoặc dự báo trễ hạn.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Phụ trách</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Deadline gốc</th>
                  <th className="px-4 py-3">Dự báo hoàn thành</th>
                  <th className="px-4 py-3 text-right">Điểm rủi ro</th>
                  <th className="px-4 py-3">Mức độ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {riskyTasks.map((task) => {
                  const level: RiskLevel = task.risk_level || 'LOW';
                  const isLateForecast = Boolean(
                    task.forecast_due_at &&
                      task.due_date &&
                      new Date(task.forecast_due_at) > new Date(task.due_date)
                  );
                  return (
                    <tr key={task.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{task.title}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                          <span>{task.story_points} SP</span>
                          <span>• {task.priority}</span>
                          {task.is_bottleneck && (
                            <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-700">
                              Bottleneck
                            </span>
                          )}
                          {isLateForecast && (
                            <span className="rounded bg-orange-100 px-1.5 py-0.5 font-semibold text-orange-700">
                              Dự báo trễ hạn
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {task.assignee_name || <span className="italic text-slate-400">Chưa gán</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {task.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{formatDateVN(task.due_date)}</td>
                      <td className={`px-4 py-3 font-medium ${isLateForecast ? 'text-red-600' : 'text-slate-700'}`}>
                        {formatDateVN(task.forecast_due_at)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900">
                        {Number(task.risk_score || 0).toFixed(1)}%
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${RISK_LEVEL_COLORS[level]}`}>
                          {level}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
