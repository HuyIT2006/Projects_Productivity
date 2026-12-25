'use client';

import { BurnRateSummary, MonitoringReport, OvertimeMember } from '@/lib/types';
import {
  asStringList,
  BURN_BAR_COLORS,
  BURN_LEVEL_COLORS,
  formatDateTimeVN,
} from './config';

interface BurnRateTabProps {
  projectBurnRates: BurnRateSummary[];
  currentProjectId: string;
  memberWorkloads: OvertimeMember[];
  latestBurnReport: MonitoringReport | null;
}

export default function BurnRateTab({
  projectBurnRates,
  currentProjectId,
  memberWorkloads,
  latestBurnReport,
}: BurnRateTabProps) {
  const rebalanceSuggestions = asStringList(latestBurnReport?.forecast_summary?.rebalance_suggestions);
  const overtimePlan = asStringList(latestBurnReport?.forecast_summary?.overtime_reduction_plan);

  return (
    <div className="space-y-5">
      {/* Thanh tiến độ tiêu hao giờ làm từng dự án */}
      <div>
        <h3 className="mb-2.5 text-sm font-bold text-slate-900">
          Tiến độ tiêu hao giờ làm theo dự án (Burn Rate)
        </h3>
        {projectBurnRates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Chưa có dữ liệu dự án.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {projectBurnRates.map((proj) => {
              const widthPct = Math.min(100, Math.max(0, proj.burn_rate_pct));
              const isCurrent = proj.project_id === currentProjectId;
              return (
                <div
                  key={proj.project_id || proj.project_name}
                  className={`rounded-2xl border p-4 ${
                    isCurrent
                      ? 'border-indigo-300 bg-indigo-50/40 ring-1 ring-indigo-100'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate text-sm font-bold text-slate-900">
                        {proj.project_name}
                      </span>
                      {isCurrent && (
                        <span className="shrink-0 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          Đang chọn
                        </span>
                      )}
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${BURN_LEVEL_COLORS[proj.level]}`}>
                      {proj.level}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-end justify-between text-xs">
                    <span className="text-slate-600">
                      Đã log: <strong>{proj.logged_hours}h</strong> / Ước tính: <strong>{proj.estimated_hours}h</strong>
                    </span>
                    <span className="text-sm font-extrabold text-slate-900">
                      {proj.burn_rate_pct.toFixed(1)}%
                    </span>
                  </div>

                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-2.5 rounded-full transition-all duration-500 ${BURN_BAR_COLORS[proj.level]}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>

                  {(proj.estimated_cost ?? 0) > 0 && (
                    <div className="mt-2 text-[11px] text-slate-500">
                      Chi phí ước tính: <strong>{(proj.estimated_cost ?? 0).toLocaleString('vi-VN')}</strong> · Thực tế: <strong>{(proj.actual_cost ?? 0).toLocaleString('vi-VN')}</strong> ({proj.cost_burn_pct ?? 0}%)
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Khuyến nghị san tải mới nhất từ Luồng 12 */}
      {latestBurnReport && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase text-rose-800">
              Cảnh báo & Đề xuất san tải AI gần nhất (BURNOUT_WARNING)
            </h3>
            <span className="text-[11px] text-slate-500">
              {formatDateTimeVN(latestBurnReport.created_at)}
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-700">
            {latestBurnReport.summary || latestBurnReport.ai_summary}
          </p>
          {(rebalanceSuggestions.length > 0 || overtimePlan.length > 0) && (
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {rebalanceSuggestions.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <h4 className="text-[11px] font-bold text-indigo-700">Đề xuất san tải</h4>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-700">
                    {rebalanceSuggestions.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {overtimePlan.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <h4 className="text-[11px] font-bold text-rose-700">Kế hoạch giảm overtime</h4>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-700">
                    {overtimePlan.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bảng tải công việc từng thành viên */}
      <div>
        <h3 className="mb-2.5 text-sm font-bold text-slate-900">
          Tải công việc & Overtime từng thành viên ({memberWorkloads.length})
        </h3>
        {memberWorkloads.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Chưa có dữ liệu thành viên.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Thành viên</th>
                  <th className="px-4 py-3">Giờ 7 ngày / Capacity</th>
                  <th className="px-4 py-3">Giờ ước tính đang mở</th>
                  <th className="px-4 py-3 text-right">Utilization</th>
                  <th className="px-4 py-3 text-right">Task mở</th>
                  <th className="px-4 py-3 text-right">Overtime</th>
                  <th className="px-4 py-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {memberWorkloads.map((m) => (
                  <tr key={m.member_id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{m.full_name}</div>
                      <div className="text-[11px] text-slate-500">{m.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800">
                          {m.logged_hours_7d}h / {m.weekly_capacity_hours}h
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-1.5 rounded-full ${BURN_BAR_COLORS[m.level]}`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round((m.logged_hours_7d / Math.max(1, m.weekly_capacity_hours)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{m.open_estimated_hours}h</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900">
                      {m.utilization_pct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {m.active_tasks}/{m.max_workload}
                      <span className="ml-1 text-[10px] text-slate-400">({m.active_points} SP)</span>
                    </td>
                    <td className={`px-4 py-3 text-right font-bold ${m.overtime_hours > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                      {m.overtime_hours > 0 ? `+${m.overtime_hours}h` : '0h'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${BURN_LEVEL_COLORS[m.level]}`}>
                        {m.is_overtime ? `OVERTIME (${m.level})` : m.level}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
