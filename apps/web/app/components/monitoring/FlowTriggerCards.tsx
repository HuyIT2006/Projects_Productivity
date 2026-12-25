'use client';

import { useState } from 'react';
import { MONITORING_FLOWS, MonitoringFlowConfig, MonitoringFlowKey } from './config';

export interface FlowRunResult {
  status: 'idle' | 'running' | 'success' | 'error';
  httpStatus?: number;
  durationMs?: number;
  message?: string;
  payload?: unknown;
  at?: string;
}

interface FlowTriggerCardsProps {
  projectId: string;
  runs: Record<MonitoringFlowKey, FlowRunResult>;
  onTrigger: (flow: MonitoringFlowKey, force: boolean) => void;
}

export default function FlowTriggerCards({ projectId, runs, onTrigger }: FlowTriggerCardsProps) {
  const [forceMap, setForceMap] = useState<Record<MonitoringFlowKey, boolean>>({
    'forecast-risk': false,
    'weekly-report': false,
    'burn-rate': false,
  });
  const [expandedJson, setExpandedJson] = useState<Record<MonitoringFlowKey, boolean>>({
    'forecast-risk': false,
    'weekly-report': false,
    'burn-rate': false,
  });

  const renderCard = (flow: MonitoringFlowConfig) => {
    const run = runs[flow.key];
    const isRunning = run.status === 'running';
    const force = forceMap[flow.key];

    return (
      <div
        key={flow.key}
        className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-sm transition ${flow.accent.border}`}
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg ${flow.accent.iconBg}`}>
                {flow.icon}
              </div>
              <div>
                <span className={`inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase ${flow.accent.badge}`}>
                  {flow.number}
                </span>
                <h3 className="mt-0.5 text-sm font-bold text-slate-900">{flow.title}</h3>
              </div>
            </div>
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{flow.subtitle}</p>

          <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600 border border-slate-100">
            <div className="flex items-center gap-1.5">
              <span>⏰</span>
              <span className="font-medium text-slate-700">Cron:</span>
              <span>{flow.cronLabel}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span>🛡️</span>
              <span className="font-medium text-slate-700">Dedup:</span>
              <span>{flow.dedupLabel}</span>
            </div>
          </div>
        </div>

        <div className="mt-3.5 space-y-2.5">
          <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={force}
              onChange={(e) =>
                setForceMap((prev) => ({ ...prev, [flow.key]: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              Chế độ test <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">force: true</code> (bỏ qua cooldown email)
            </span>
          </label>

          <button
            type="button"
            disabled={isRunning || !projectId}
            onClick={() => onTrigger(flow.key, force)}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow-sm transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 ${flow.accent.button}`}
          >
            {isRunning ? (
              <>
                <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                <span>Đang gọi n8n...</span>
              </>
            ) : (
              <>
                <span>▶</span>
                <span>Chạy {flow.number} thủ công</span>
              </>
            )}
          </button>

          {run.status !== 'idle' && run.status !== 'running' && (
            <div
              className={`rounded-xl border p-2.5 text-[11px] ${
                run.status === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>
                  {run.status === 'success' ? '✓ Thành công' : '✕ Lỗi'}
                  {run.httpStatus ? ` (HTTP ${run.httpStatus})` : ''}
                </span>
                <span className="text-[10px] opacity-75">
                  {run.durationMs !== undefined ? `${(run.durationMs / 1000).toFixed(1)}s` : ''}
                </span>
              </div>
              {run.message && <p className="mt-1 leading-snug">{run.message}</p>}
              {run.payload !== undefined && (
                <div className="mt-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedJson((prev) => ({ ...prev, [flow.key]: !prev[flow.key] }))
                    }
                    className="font-semibold underline hover:opacity-80"
                  >
                    {expandedJson[flow.key] ? 'Ẩn JSON phản hồi' : 'Xem JSON phản hồi'}
                  </button>
                  {expandedJson[flow.key] && (
                    <pre className="mt-1.5 max-h-48 overflow-auto rounded-lg bg-slate-900 p-2 font-mono text-[10px] text-slate-100">
                      {JSON.stringify(run.payload, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section aria-label="Bảng điều khiển kích hoạt Luồng 9, 10, 12">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-800">
          Bảng điều khiển kích hoạt nhanh (n8n Webhook)
        </h2>
        <span className="text-[11px] text-slate-500">
          Gọi qua proxy server <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">/api/n8n/[flow]</code> — tự đính kèm <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">X-N8N-Secret</code>
        </span>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {MONITORING_FLOWS.map(renderCard)}
      </div>
    </section>
  );
}
