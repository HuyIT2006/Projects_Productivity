'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

interface ProductivityScoreItem {
  id: string;
  member_id: string;
  full_name: string;
  email: string;
  skills: string[];
  tasks_completed: number;
  tasks_overdue: number;
  tasks_on_time: number;
  total_story_points: number;
  avg_lead_time_hours: number | null;
  stuck_task_count: number;
  bottleneck_count: number;
  active_task_count: number;
  completion_score: number;
  timeliness_score: number;
  velocity_score: number;
  quality_score: number;
  final_score: number;
  score_grade: string;
  score_trend: 'IMPROVING' | 'STABLE' | 'DECLINING';
  ai_summary: string | null;
  created_at: string;
}

const GRADE_STYLE: Record<string, string> = {
  'A+': 'bg-emerald-600 text-white',
  A: 'bg-emerald-500 text-white',
  'B+': 'bg-blue-600 text-white',
  B: 'bg-blue-500 text-white',
  'C+': 'bg-amber-500 text-white',
  C: 'bg-amber-400 text-gray-900',
  D: 'bg-orange-500 text-white',
  F: 'bg-red-600 text-white',
};

const TREND_STYLE: Record<string, { label: string; cls: string }> = {
  IMPROVING: { label: '📈 Tăng', cls: 'bg-emerald-100 text-emerald-700' },
  STABLE: { label: '➖ Ổn định', cls: 'bg-slate-100 text-slate-600' },
  DECLINING: { label: '📉 Giảm', cls: 'bg-red-100 text-red-700' },
};

export default function ProductivityScoresPanel({ projectId }: { projectId?: string }) {
  const [scores, setScores] = useState<ProductivityScoreItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(true);
  const sliderRef = useRef<HTMLDivElement>(null);
  const autoTriggeredRef = useRef<Set<string>>(new Set());

  const loadScores = useCallback(async () => {
    const url = projectId
      ? `/api/productivity-scores?project_id=${projectId}`
      : `/api/productivity-scores`;
    const res = await fetch(url);
    const data = await res.json();
    const list = Array.isArray(data) ? data : [];
    setScores(list);
    return list;
  }, [projectId]);

  const runScoring = useCallback(
    async (isAuto = false) => {
      if (isRunning) return;
      setIsRunning(true);
      setStatusMessage(
        isAuto
          ? 'Đang tự động chạy ngầm Luồng 8 (n8n + Gemini AI) để chấm điểm thành viên...'
          : 'Đang chạy Luồng 8 (n8n + Gemini AI)...'
      );
      try {
        const res = await fetch('/api/productivity-scores/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project_id: projectId || null, period_days: 7 }),
        });
        const payload = await res.json();
        const updated = await loadScores();
        if (!res.ok) {
          setStatusMessage(payload?.error || 'Không thể chạy n8n Flow 8');
        } else if (updated.length === 0) {
          setStatusMessage('Dự án chưa có thành viên hoặc task để chấm điểm.');
        } else {
          setStatusMessage(null);
        }
      } catch (err) {
        console.error('Error running Flow 8:', err);
        setStatusMessage('Lỗi kết nối tới n8n Webhook Flow 8');
      } finally {
        setIsRunning(false);
      }
    },
    [projectId, isRunning, loadScores]
  );

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setStatusMessage(null);

    loadScores()
      .then((list) => {
        if (!active) return;
        const key = projectId || 'ALL';
        if (list.length === 0 && !autoTriggeredRef.current.has(key)) {
          autoTriggeredRef.current.add(key);
          runScoring(true);
        }
      })
      .catch(console.error)
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, loadScores, runScoring]);

  const scroll = (dir: 'left' | 'right') => {
    sliderRef.current?.scrollBy({ left: dir === 'right' ? 340 : -340, behavior: 'smooth' });
  };

  return (
    <div className="rounded-2xl border border-emerald-200 bg-white shadow-sm overflow-hidden">
      {/* Header */}
      <div
        className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between cursor-pointer bg-gradient-to-r from-emerald-50 to-teal-50 px-5 py-3.5 select-none"
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex items-center gap-3">
          <span className="text-xl">🏆</span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-gray-900">
                Bảng Điểm Năng Suất Thành Viên
              </span>
              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                Luồng 8 · Auto n8n
              </span>
              {scores.length > 0 && (
                <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                  {scores.length} thành viên
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {isRunning
                ? 'Đang chạy ngầm Luồng 8 trên n8n & Gemini AI...'
                : isLoading
                  ? 'Đang tải bảng điểm...'
                  : scores.length === 0
                    ? statusMessage || 'Chưa có dữ liệu chấm điểm cho dự án này'
                    : 'Tổng hợp từ Luồng 5 (Tiến độ) & Luồng 6 (Stuck/Bottleneck) + Nhận xét AI'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            onClick={(e) => {
              e.stopPropagation();
              runScoring(false);
            }}
            disabled={isRunning}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition"
          >
            {isRunning ? (
              <>
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
                <span>Đang chấm...</span>
              </>
            ) : (
              <>
                <span>⚡</span>
                <span>Chấm điểm AI ngay</span>
              </>
            )}
          </button>

          <a
            href="http://localhost:5678/workflow/f8ScoringWorkflow01/executions"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-sm hover:bg-emerald-50 transition"
          >
            Xem nút n8n ↗
          </a>

          <span className="text-gray-400 text-sm pl-1">{isOpen ? '▲' : '▼'}</span>
        </div>
      </div>

      {/* Body */}
      {isOpen && (
        <div className="p-4">
          {isLoading || isRunning ? (
            <div className="flex flex-col items-center justify-center py-6 gap-2 text-sm text-gray-500">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
              <span className="text-xs font-medium text-emerald-700">
                {statusMessage || 'Đang tải bảng điểm năng suất...'}
              </span>
            </div>
          ) : scores.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 py-6 px-4 text-center">
              <p className="text-2xl mb-1">📊</p>
              <p className="text-sm font-semibold text-gray-700">
                {statusMessage || 'Chưa có bảng điểm cho dự án này'}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Hãy gán thành viên / task vào dự án rồi bấm{' '}
                <strong>⚡ Chấm điểm AI ngay</strong>.
              </p>
            </div>
          ) : (
            <div className="relative">
              {scores.length > 2 && (
                <button
                  onClick={() => scroll('left')}
                  className="absolute left-0 top-1/2 -translate-y-1/2 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white shadow-md text-gray-600 hover:bg-gray-50 transition -ml-3"
                >
                  ‹
                </button>
              )}

              <div
                ref={sliderRef}
                className="flex gap-3 overflow-x-auto scroll-smooth pb-2 px-1"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                {scores.map((s, idx) => {
                  const gradeCls = GRADE_STYLE[s.score_grade] || GRADE_STYLE.C;
                  const trend = TREND_STYLE[s.score_trend] || TREND_STYLE.STABLE;
                  const finalNum = Math.round(Number(s.final_score) || 0);

                  return (
                    <div
                      key={s.id}
                      className="flex-shrink-0 w-80 rounded-xl border border-emerald-200 bg-gradient-to-b from-white to-emerald-50/30 p-4 flex flex-col gap-2.5 shadow-sm"
                    >
                      {/* Top row */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-extrabold text-emerald-700">
                            #{idx + 1}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-gray-900 truncate">
                              {s.full_name}
                            </p>
                            <p className="text-[10px] text-gray-500 truncate">{s.email}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={`rounded-md px-2 py-0.5 text-xs font-black ${gradeCls}`}>
                            {s.score_grade}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${trend.cls}`}>
                            {trend.label}
                          </span>
                        </div>
                      </div>

                      {/* Score highlight */}
                      <div className="flex items-baseline justify-between rounded-lg bg-emerald-50/80 px-3 py-2 border border-emerald-100">
                        <span className="text-[11px] font-semibold text-emerald-800">
                          Điểm năng suất tổng:
                        </span>
                        <span className="text-lg font-black text-emerald-700">
                          {finalNum}
                          <span className="text-xs font-semibold text-emerald-500">/200</span>
                        </span>
                      </div>

                      {/* 4 Component Progress Bars */}
                      <div className="grid grid-cols-2 gap-2 text-[10px]">
                        {[
                          { label: 'Hoàn thành', val: Number(s.completion_score), color: 'bg-indigo-500' },
                          { label: 'Đúng hạn', val: Number(s.timeliness_score), color: 'bg-emerald-500' },
                          { label: 'Tốc độ', val: Number(s.velocity_score), color: 'bg-blue-500' },
                          { label: 'Chất lượng', val: Number(s.quality_score), color: 'bg-amber-500' },
                        ].map((bar) => (
                          <div key={bar.label}>
                            <div className="flex justify-between text-gray-600 mb-0.5">
                              <span>{bar.label}</span>
                              <span className="font-bold">{Math.round(bar.val)}</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${bar.color}`}
                                style={{ width: `${Math.min(100, Math.max(0, bar.val))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Raw metrics */}
                      <div className="flex flex-wrap gap-1.5 text-[10px] text-gray-600">
                        <span className="rounded bg-gray-100 px-1.5 py-0.5">
                          ✅ {s.tasks_completed} xong
                        </span>
                        <span className="rounded bg-gray-100 px-1.5 py-0.5">
                          🎯 {s.total_story_points} SP
                        </span>
                        <span className="rounded bg-gray-100 px-1.5 py-0.5">
                          ⏰ {s.tasks_overdue} trễ
                        </span>
                        <span className="rounded bg-gray-100 px-1.5 py-0.5">
                          ⏳ {s.stuck_task_count} stuck
                        </span>
                      </div>

                      {/* AI Summary */}
                      {s.ai_summary && (
                        <div className="rounded-lg bg-white border border-emerald-100 p-2.5 text-[11px] text-gray-700 leading-relaxed">
                          <span className="font-bold text-emerald-700">🤖 AI nhận xét: </span>
                          {s.ai_summary}
                        </div>
                      )}

                      <div className="mt-auto pt-1 border-t border-gray-100 text-[10px] text-gray-400">
                        Cập nhật: {new Date(s.created_at).toLocaleString('vi-VN')}
                      </div>
                    </div>
                  );
                })}
              </div>

              {scores.length > 2 && (
                <button
                  onClick={() => scroll('right')}
                  className="absolute right-0 top-1/2 -translate-y-1/2 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white shadow-md text-gray-600 hover:bg-gray-50 transition -mr-3"
                >
                  ›
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

