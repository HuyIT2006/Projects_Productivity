import { query } from '@/lib/db';
import { NextResponse } from 'next/server';
import type { BurnRateLevel, RiskLevel } from '@/lib/types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function scoreToRiskLevel(score: number | null): RiskLevel {
  if (score === null) return 'LOW';
  if (score >= 80) return 'CRITICAL';
  if (score >= 60) return 'HIGH';
  if (score >= 35) return 'MEDIUM';
  return 'LOW';
}

// GET /api/forecasts?projectId=<uuid>
// Tổng hợp dữ liệu mới nhất từ PostgreSQL cho Forecast Risk (Luồng 9), Weekly Report (Luồng 10) & Burn Rate (Luồng 12)
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const projectIdParam = searchParams.get('projectId')?.trim() || null;

    if (projectIdParam && !UUID_REGEX.test(projectIdParam)) {
      return NextResponse.json({ error: 'projectId không đúng định dạng UUID' }, { status: 400 });
    }

    const params = projectIdParam ? [projectIdParam] : [];

    const [
      riskReportRes,
      burnReportRes,
      weeklyReportRes,
      budgetRes,
      riskyTasksRes,
      overtimeRes,
    ] = await Promise.all([
      query(
        `SELECT id, project_id, report_type, risk_score::float AS risk_score, ai_summary, summary, metrics, forecast_summary, created_at
         FROM reports
         WHERE report_type = 'DEADLINE_RISK'
           ${projectIdParam ? 'AND project_id = $1::uuid' : ''}
         ORDER BY created_at DESC
         LIMIT 1`,
        params
      ),
      query(
        `SELECT id, project_id, report_type, risk_score::float AS risk_score, ai_summary, summary, metrics, forecast_summary, created_at
         FROM reports
         WHERE report_type = 'BURNOUT_WARNING'
           ${projectIdParam ? 'AND project_id = $1::uuid' : ''}
         ORDER BY created_at DESC
         LIMIT 1`,
        params
      ),
      query(
        `SELECT id, project_id, report_type, risk_score::float AS risk_score, ai_summary, summary, metrics, forecast_summary, created_at
         FROM reports
         WHERE report_type IN ('WEEKLY_EXECUTIVE', 'WEEKLY_REPORT')
           ${projectIdParam ? 'AND project_id = $1::uuid' : ''}
         ORDER BY CASE report_type WHEN 'WEEKLY_EXECUTIVE' THEN 0 ELSE 1 END, created_at DESC
         LIMIT 1`,
        params
      ),
      query(
        `SELECT
           COALESCE(SUM(t.estimated_hours), 0)::float AS total_estimated_hours,
           COALESCE(SUM(t.logged_hours), 0)::float AS total_logged_hours,
           COALESCE(SUM(t.estimated_hours * COALESCE(m.hourly_rate, 0)), 0)::float AS estimated_cost,
           COALESCE(SUM(t.logged_hours * COALESCE(m.hourly_rate, 0)), 0)::float AS actual_cost
         FROM tasks t
         LEFT JOIN members m ON m.id = t.assignee_id
         ${projectIdParam ? 'WHERE t.project_id = $1::uuid' : ''}`,
        params
      ),
      query(
        `SELECT
           t.id,
           t.project_id,
           t.title,
           t.status,
           t.priority,
           t.due_date,
           t.forecast_due_at,
           COALESCE(t.risk_score, 0)::float AS risk_score,
           COALESCE(t.risk_level, 'LOW') AS risk_level,
           COALESCE(t.estimated_hours, 0)::float AS estimated_hours,
           COALESCE(t.logged_hours, 0)::float AS logged_hours,
           m.full_name AS assignee_name
         FROM tasks t
         LEFT JOIN members m ON m.id = t.assignee_id
         WHERE t.status != 'DONE'
           ${projectIdParam ? 'AND t.project_id = $1::uuid' : ''}
           AND (
             t.risk_level IN ('HIGH', 'CRITICAL')
             OR (t.forecast_due_at IS NOT NULL AND t.due_date IS NOT NULL AND t.forecast_due_at > t.due_date)
           )
         ORDER BY t.risk_score DESC, t.forecast_due_at DESC NULLS LAST
         LIMIT 20`,
        params
      ),
      query(
        `SELECT
           m.id,
           m.full_name,
           m.email,
           COALESCE(m.hourly_rate, 0)::float AS hourly_rate,
           COALESCE(m.weekly_capacity_hours, 40)::int AS weekly_capacity_hours,
           COALESCE(SUM(t.logged_hours) FILTER (WHERE t.updated_at >= NOW() - INTERVAL '7 days'), 0)::float AS logged_hours_7d,
           COALESCE(SUM(t.logged_hours), 0)::float AS logged_hours_total,
           COUNT(t.id) FILTER (WHERE t.status IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW'))::int AS active_tasks
         FROM members m
         LEFT JOIN tasks t ON t.assignee_id = m.id ${projectIdParam ? 'AND t.project_id = $1::uuid' : ''}
         GROUP BY m.id
         HAVING COALESCE(SUM(t.logged_hours) FILTER (WHERE t.updated_at >= NOW() - INTERVAL '7 days'), 0)
                > COALESCE(m.weekly_capacity_hours, 40)
            OR COUNT(t.id) FILTER (WHERE t.status IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW'))
                >= COALESCE(m.max_workload, 5)
         ORDER BY logged_hours_7d DESC, active_tasks DESC`,
        params
      ),
    ]);

    const riskRow = riskReportRes.rows[0] || null;
    const burnRow = burnReportRes.rows[0] || null;
    const weeklyRow = weeklyReportRes.rows[0] || null;
    const budget = budgetRes.rows[0] || {
      total_estimated_hours: 0,
      total_logged_hours: 0,
      estimated_cost: 0,
      actual_cost: 0,
    };

    const estHours = Number(budget.total_estimated_hours || 0);
    const logHours = Number(budget.total_logged_hours || 0);
    const estCost = Number(budget.estimated_cost || 0);
    const actCost = Number(budget.actual_cost || 0);
    const burnRatePct = estHours > 0 ? Math.round((logHours / estHours) * 1000) / 10 : 0;
    const costBurnPct = estCost > 0 ? Math.round((actCost / estCost) * 1000) / 10 : burnRatePct;

    const overtimeMembers = overtimeRes.rows.map((m) => {
      const cap = Math.max(1, Number(m.weekly_capacity_hours || 40));
      const logged7d = Number(m.logged_hours_7d || 0);
      return {
        ...m,
        overtime_hours: Math.max(0, Math.round((logged7d - cap) * 10) / 10),
        utilization_pct: Math.round((logged7d / cap) * 1000) / 10,
      };
    });

    const burnLevel: BurnRateLevel =
      burnRatePct >= 100 || overtimeMembers.some((m) => m.utilization_pct >= 120)
        ? 'CRITICAL'
        : burnRatePct >= 80 || overtimeMembers.length > 0
          ? 'WARNING'
          : 'NORMAL';

    const riskScore = riskRow?.risk_score !== null && riskRow?.risk_score !== undefined
      ? Number(riskRow.risk_score)
      : null;
    const riskLevelFromSummary =
      riskRow?.forecast_summary && typeof riskRow.forecast_summary.risk_level === 'string'
        ? (riskRow.forecast_summary.risk_level as RiskLevel)
        : scoreToRiskLevel(riskScore);

    return NextResponse.json({
      project_id: projectIdParam,
      risk: {
        risk_score: riskScore,
        risk_level: riskLevelFromSummary,
        summary: riskRow?.summary || riskRow?.ai_summary || null,
        forecast_summary: riskRow?.forecast_summary || {},
        metrics: riskRow?.metrics || {},
        created_at: riskRow?.created_at || null,
      },
      burn_rate: {
        total_estimated_hours: estHours,
        total_logged_hours: logHours,
        burn_rate_pct: burnRatePct,
        estimated_cost: Math.round(estCost * 100) / 100,
        actual_cost: Math.round(actCost * 100) / 100,
        cost_burn_pct: costBurnPct,
        burn_rate_score: burnRow?.risk_score ?? null,
        level: burnLevel,
        overtime_count: overtimeMembers.length,
        ai_summary: burnRow?.summary || burnRow?.ai_summary || null,
        created_at: burnRow?.created_at || null,
      },
      risky_tasks: riskyTasksRes.rows,
      overtime_members: overtimeMembers,
      latest_weekly_report: weeklyRow
        ? {
            id: weeklyRow.id,
            report_type: weeklyRow.report_type,
            risk_score: weeklyRow.risk_score,
            summary: weeklyRow.summary || weeklyRow.ai_summary,
            ai_summary: weeklyRow.ai_summary,
            metrics: weeklyRow.metrics || {},
            forecast_summary: weeklyRow.forecast_summary || {},
            created_at: weeklyRow.created_at,
          }
        : null,
    });
  } catch (error) {
    console.error('Error fetching forecasts:', error);
    return NextResponse.json(
      { error: 'Failed to fetch forecasts data' },
      { status: 500 }
    );
  }
}
