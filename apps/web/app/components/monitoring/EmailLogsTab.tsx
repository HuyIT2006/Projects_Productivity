'use client';

import { EmailNotification } from '@/lib/types';
import { EMAIL_STATUS_COLORS, FLOW_NAME_LABELS, formatDateTimeVN } from './config';

interface EmailLogsTabProps {
  notifications: EmailNotification[];
  flowFilter: string;
  onFlowFilterChange: (flowName: string) => void;
  isLoading: boolean;
}

const FILTER_OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: 'flow9_risk_scoring', label: 'Luồng 9' },
  { value: 'flow10_weekly_report', label: 'Luồng 10' },
  { value: 'flow12_burn_rate', label: 'Luồng 12' },
];

export default function EmailLogsTab({
  notifications,
  flowFilter,
  onFlowFilterChange,
  isLoading,
}: EmailLogsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = flowFilter === opt.value;
            return (
              <button
                key={opt.value || 'all'}
                type="button"
                onClick={() => onFlowFilterChange(opt.value)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-slate-500">
          Hiển thị <strong>{notifications.length}</strong> bản ghi gần nhất từ <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">email_notifications</code>
        </span>
      </div>

      {isLoading ? (
        <div className="flex h-40 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50">
          <div className="h-6 w-6 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
        </div>
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center text-xs text-slate-500">
          Chưa có lịch sử gửi email nào cho bộ lọc hiện tại.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Luồng</th>
                <th className="px-4 py-3">Người nhận</th>
                <th className="px-4 py-3">Tiêu đề (Subject)</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">Ghi chú / Lỗi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {notifications.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80">
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {FLOW_NAME_LABELS[item.flow_name] || item.flow_name}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{item.recipient_email}</td>
                  <td className="px-4 py-3 text-slate-700">
                    <div className="max-w-xs truncate font-medium" title={item.subject}>
                      {item.subject}
                    </div>
                    <div className="mt-0.5 max-w-xs truncate font-mono text-[10px] text-slate-400" title={item.dedup_key}>
                      {item.dedup_key}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        EMAIL_STATUS_COLORS[item.status] || 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                    {formatDateTimeVN(item.sent_at)}
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {item.error_message ? (
                      <span
                        className={`text-[11px] ${
                          item.status === 'FAILED' ? 'font-medium text-red-600' : 'text-slate-600'
                        }`}
                      >
                        {item.error_message}
                      </span>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
