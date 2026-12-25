import { query } from '@/lib/db';
import {
  BurnRateLevel,
  BurnRateSummary,
  ForecastSummary,
  MonitoringReport,
  OvertimeMember,
  RiskLevel,
} from '@/lib/types';
import { NextResponse } from 'next/server';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function scoreToRiskLevel(score: number): RiskLevel {
  if (score >= 80) return 'CRITICAL';
  if (score >= 60) return 'HIGH';
  if (score >= 35) return 'MEDIUM';
  return 'LOW';
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function normalizeReport(row: Record<string, unknown>): MonitoringReport {
  return {
    id: String(row.id),
    project_id: String(row.project_id),
    report_type: String(row.report_type),
    risk_score: row.risk_score !== null && row.risk_score !== undefined ? Number(row.risk_score) : null,
    ai_summary: String(row.ai_summary || ''),
    summary: row.summary ? String(row.summary) : null,
    metrics: row.metrics && typeof row.metrics === 'object' ? (row.metrics as Record<string, unknown>) : {},
    forecast_summary:
      row.forecast_summary && typeof row.forecast_summary === 'object'
        ? (row.forecast_summary as ForecastSummary)
        : {},
    created_at: String(row.created_at),
  };
}

// GET /api/forecasts?projectId=<uuid>
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const projectIdParam = searchParams.get('projectId')?.trim() || '';

    if (projectIdParam && !UUID_REGEX.test(projectIdParam)) {
      return NextResponse.json(
        { error: 'projectId không hợp lệ (yêu cầu UUID)' },
        { status: 400 }
      );
    }

    // 1. Xác định dự án mục tiêu
    const projectRes = projectIdParam
      ? await query(
          `SELECT id, name, description, start_date, deadline, status, created_at
           FROM projects WHERE id = $1::uuid LIMIT 1`,
          [projectIdParam]
        )
      : await query(
          `SELECT id, name, description, start_date, deadline, status, created_at
           FROM projects
           ORDER BY CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END, created_at ASC
           LIMIT 1`
        );

    const targetProject = projectRes.rows[0] || null;
    const targetProjectId: string | null = targetProject ? String(targetProject.id) : null;

    if (!targetProjectId) {
      return NextResponse.json({
        project_id: null,
        project: null,
        risk_score: 0,
        risk_level: 'LOW' as RiskLevel,
        forecast_summary: {},
        latest_risk_report: null,
        burn_rate: {
          logged_hours: 0,
          estimated_hours: 0,
          burn_rate_pct: 0,
          estimated_cost: 0,
          actual_cost: 0,
          cost_burn_pct: 0,
          level: 'NORMAL' as BurnRateLevel,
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
      });
    }

    // 2. Truy vấn song song dữ liệu Luồng 9, 10, 12
    const [
      riskyTasksRes,
      projectBurnRes,
      memberWorkRes,
      reportsRes,
      weeklyReportsRes,
      notifSummaryRes,
      openRiskStatsRes,
    ] = await Promise.all([
      // Task rủi ro cao hoặc dự báo trễ hạn
      query(
        `SELECT
           t.*,
           m.full_name AS assignee_name
         FROM tasks t
         LEFT JOIN members m ON m.id = t.assignee_id
         WHERE t.project_id = $1::uuid
           AND t.status != 'DONE'
           AND (
             COALESCE(t.risk_level, 'LOW') IN ('HIGH', 'CRITICAL')
             OR (t.forecast_due_at IS NOT NULL AND t.due_date IS NOT NULL AND t.forecast_due_at > t.due_date)
           )
         ORDER BY COALESCE(t.risk_score, 0) DESC, t.due_date ASC NULLS LAST`,
        [targetProjectId]
      ),
      // Burn rate cho tất cả dự án (để hiển thị thanh tiến độ so sánh & lấy dự án hiện tại)
      query(
        `SELECT
           p.id AS project_id,
           p.name AS project_name,
           COALESCE(SUM(t.estimated_hours), 0)::float AS estimated_hours,
           COALESCE(SUM(t.logged_hours), 0)::float AS logged_hours,
           COALESCE(SUM(t.estimated_hours * COALESCE(m.hourly_rate, 0)), 0)::float AS estimated_cost,
           COALESCE(SUM(t.logged_hours * COALESCE(m.hourly_rate, 0)), 0)::float AS actual_cost
         FROM projects p
         LEFT JOIN tasks t ON t.project_id = p.id
         LEFT JOIN members m ON m.id = t.assignee_id
         GROUP BY p.id, p.name, p.created_at
         ORDER BY p.created_at ASC`
      ),
      // Tải công việc & overtime từng thành viên (đồng bộ công thức Luồng 12)
      query(
        `SELECT
           m.id AS member_id,
           m.full_name,
           m.email,
           COALESCE(m.hourly_rate, 0)::float AS hourly_rate,
           COALESCE(m.weekly_capacity_hours, 40)::int AS weekly_capacity_hours,
           COALESCE(m.max_workload, 5)::int AS max_workload,
           COUNT(t.id) FILTER (WHERE t.status IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW'))::int AS active_tasks,
           COALESCE(SUM(t.story_points) FILTER (WHERE t.status IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW')), 0)::int AS active_points,
           COALESCE(SUM(t.estimated_hours) FILTER (WHERE t.status IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW')), 0)::float AS open_estimated_hours,
           COALESCE(SUM(t.logged_hours) FILTER (WHERE t.updated_at >= NOW() - INTERVAL '7 days'), 0)::float AS logged_hours_7d,
           COALESCE(SUM(t.logged_hours), 0)::float AS logged_hours_total
         FROM members m
         LEFT JOIN tasks t ON t.assignee_id = m.id AND t.project_id = $1::uuid
         GROUP BY m.id
         ORDER BY logged_hours_7d DESC, open_estimated_hours DESC, m.full_name ASC`,
        [targetProjectId]
      ),
      // Lịch sử báo cáo của Luồng 9 / 10 / 12
      query(
        `SELECT id, project_id, report_type, risk_score::float AS risk_score, ai_summary, summary, metrics, forecast_summary, created_at
         FROM reports
         WHERE project_id = $1::uuid
           AND report_type IN ('DEADLINE_RISK', 'WEEKLY_EXECUTIVE', 'WEEKLY_REPORT', 'BURNOUT_WARNING')
         ORDER BY created_at DESC
         LIMIT 20`,
        [targetProjectId]
      ),
      // Báo cáo tuần ưu tiên WEEKLY_EXECUTIVE, fallback WEEKLY_REPORT
      query(
        `SELECT id, project_id, report_type, risk_score::float AS risk_score, ai_summary, summary, metrics, forecast_summary, created_at
         FROM reports
         WHERE project_id = $1::uuid
           AND report_type IN ('WEEKLY_EXECUTIVE', 'WEEKLY_REPORT')
         ORDER BY CASE WHEN report_type = 'WEEKLY_EXECUTIVE' THEN 0 ELSE 1 END, created_at DESC
         LIMIT 10`,
        [targetProjectId]
      ),
      // Tóm tắt trạng thái email_notifications
      query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'SENT')::int AS sent,
           COUNT(*) FILTER (WHERE status = 'SKIPPED')::int AS skipped,
           COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed,
           COUNT(*)::int AS total
         FROM email_notifications
         WHERE project_id = $1::uuid OR project_id IS NULL`,
        [targetProjectId]
      ),
      // Fallback risk stats trực tiếp từ tasks mở nếu chưa có báo cáo DEADLINE_RISK
      query(
        `SELECT
           COALESCE(AVG(risk_score), 0)::float AS avg_risk,
           COALESCE(MAX(risk_score), 0)::float AS max_risk
         FROM tasks
         WHERE project_id = $1::uuid AND status != 'DONE'`,
        [targetProjectId]
      ),
    ]);

    const reports = reportsRes.rows.map((r) => normalizeReport(r));
    const weeklyReports = weeklyReportsRes.rows.map((r) => normalizeReport(r));
    const latestRiskReport = reports.find((r) => r.report_type === 'DEADLINE_RISK') || null;
    const latestBurnReport = reports.find((r) => r.report_type === 'BURNOUT_WARNING') || null;
    const latestWeeklyReport = weeklyReports[0] || null;

    // Tính tải công việc thành viên
    const memberWorkloads: OvertimeMember[] = memberWorkRes.rows.map((m) => {
      const cap = Math.max(1, Number(m.weekly_capacity_hours || 40));
      const maxWorkload = Math.max(1, Number(m.max_workload || 5));
      const logged7d = Number(m.logged_hours_7d || 0);
      const loggedTotal = Number(m.logged_hours_total || 0);
      const openEst = Number(m.open_estimated_hours || 0);
      const activeTasks = Number(m.active_tasks || 0);
      const activePoints = Number(m.active_points || 0);
      const effectiveLoad = Math.max(logged7d, openEst);
      const utilizationPct = round1((effectiveLoad / cap) * 100);
      const taskLoadPct = round1((activeTasks / maxWorkload) * 100);
      const overtimeHours = Math.max(0, round1(logged7d - cap));

      let level: BurnRateLevel = 'NORMAL';
      if (logged7d > cap * 1.15 || utilizationPct >= 120 || taskLoadPct >= 120) {
        level = 'CRITICAL';
      } else if (logged7d > cap || utilizationPct >= 95 || taskLoadPct >= 100) {
        level = 'WARNING';
      }

      return {
        member_id: String(m.member_id),
        full_name: String(m.full_name),
        email: String(m.email),
        hourly_rate: Number(m.hourly_rate || 0),
        weekly_capacity_hours: cap,
        max_workload: maxWorkload,
        active_tasks: activeTasks,
        active_points: activePoints,
        logged_hours_7d: round1(logged7d),
        logged_hours_total: round1(loggedTotal),
        open_estimated_hours: round1(openEst),
        overtime_hours: overtimeHours,
        utilization_pct: utilizationPct,
        task_load_pct: taskLoadPct,
        is_overtime: logged7d > cap || openEst > cap,
        level,
      };
    });

    const overtimeMembers = memberWorkloads.filter(
      (m) => m.is_overtime || m.level === 'WARNING' || m.level === 'CRITICAL'
    );

    // Burn rate từng dự án
    const projectBurnRates: BurnRateSummary[] = projectBurnRes.rows.map((p) => {
      const estHours = round1(Number(p.estimated_hours || 0));
      const logHours = round1(Number(p.logged_hours || 0));
      const estCost = round2(Number(p.estimated_cost || 0));
      const actCost = round2(Number(p.actual_cost || 0));
      const burnPct = estHours > 0 ? round1((logHours / estHours) * 100) : 0;
      const costBurnPct = estCost > 0 ? round1((actCost / estCost) * 100) : burnPct;

      let level: BurnRateLevel = 'NORMAL';
      if (burnPct >= 100) level = 'CRITICAL';
      else if (burnPct >= 80) level = 'WARNING';

      return {
        project_id: String(p.project_id),
        project_name: String(p.project_name),
        logged_hours: logHours,
        estimated_hours: estHours,
        burn_rate_pct: burnPct,
        estimated_cost: estCost,
        actual_cost: actCost,
        cost_burn_pct: costBurnPct,
        level,
      };
    });

    const currentBurnBase = projectBurnRates.find((p) => p.project_id === targetProjectId) || {
      logged_hours: 0,
      estimated_hours: 0,
      burn_rate_pct: 0,
      estimated_cost: 0,
      actual_cost: 0,
      cost_burn_pct: 0,
      level: 'NORMAL' as BurnRateLevel,
    };

    const hasCriticalMember = memberWorkloads.some((m) => m.level === 'CRITICAL');
    const hasOverloadedMember = memberWorkloads.some((m) => m.level === 'WARNING' || m.level === 'CRITICAL');
    let projectBurnLevel: BurnRateLevel = currentBurnBase.level;
    if (hasCriticalMember || currentBurnBase.burn_rate_pct >= 100) {
      projectBurnLevel = 'CRITICAL';
    } else if (hasOverloadedMember || currentBurnBase.burn_rate_pct >= 80) {
      projectBurnLevel = 'WARNING';
    }

    const burnRate: BurnRateSummary = {
      ...currentBurnBase,
      level: projectBurnLevel,
    };

    // Tổng quan rủi ro dự báo (ưu tiên báo cáo DEADLINE_RISK mới nhất)
    const fallbackRiskScore = round2(
      Math.min(
        100,
        Number(openRiskStatsRes.rows[0]?.avg_risk || 0) * 0.6 +
          Number(openRiskStatsRes.rows[0]?.max_risk || 0) * 0.4
      )
    );
    const riskScore =
      latestRiskReport && latestRiskReport.risk_score !== null
        ? latestRiskReport.risk_score
        : fallbackRiskScore;
    const rawLevel = latestRiskReport?.forecast_summary?.risk_level;
    const riskLevel: RiskLevel =
      rawLevel && ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(rawLevel)
        ? rawLevel
        : scoreToRiskLevel(riskScore);

    const notifRow = notifSummaryRes.rows[0] || {};
    const riskyTasks = riskyTasksRes.rows.map((t) => ({
      ...t,
      estimated_hours: Number(t.estimated_hours || 0),
      logged_hours: Number(t.logged_hours || 0),
      risk_score: Number(t.risk_score || 0),
      risk_level: (t.risk_level || 'LOW') as RiskLevel,
    }));

    return NextResponse.json({
      project_id: targetProjectId,
      project: targetProject,
      risk_score: riskScore,
      risk_level: riskLevel,
      forecast_summary: latestRiskReport?.forecast_summary || {},
      latest_risk_report: latestRiskReport,
      burn_rate: burnRate,
      project_burn_rates: projectBurnRates,
      risky_tasks: riskyTasks,
      overtime_members: overtimeMembers,
      member_workloads: memberWorkloads,
      latest_weekly_report: latestWeeklyReport,
      weekly_reports: weeklyReports,
      latest_burn_report: latestBurnReport,
      reports,
      notification_summary: {
        sent: Number(notifRow.sent || 0),
        skipped: Number(notifRow.skipped || 0),
        failed: Number(notifRow.failed || 0),
        total: Number(notifRow.total || 0),
      },
    });
  } catch (error) {
    console.error('Error fetching forecasts:', error);
    return NextResponse.json(
      { error: 'Không thể tải dữ liệu dự báo rủi ro và burn rate' },
      { status: 500 }
    );
  }
}
