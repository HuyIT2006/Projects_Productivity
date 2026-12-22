import { query } from '@/lib/db';
import { NextResponse } from 'next/server';

// GET /api/productivity-scores/collect – Gom metrics năng suất thành viên cho Luồng 8
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const periodDays = Math.max(1, parseInt(searchParams.get('period_days') || '7', 10) || 7);
    const projectIdParam = searchParams.get('project_id');
    const projectId =
      projectIdParam && /^[0-9a-f-]{36}$/i.test(projectIdParam.trim())
        ? projectIdParam.trim()
        : null;

    const periodEnd = new Date();
    const periodStart = new Date(periodEnd.getTime() - periodDays * 86400000);

    // Lấy danh sách thành viên (lọc theo dự án nếu có project_id)
    const membersRes = await query(
      projectId
        ? `
      SELECT id, full_name, email, skills, max_workload, COALESCE(productivity_score, 100)::float AS current_score
      FROM members
      WHERE id IN (
        SELECT member_id FROM project_members WHERE project_id = $1
        UNION
        SELECT assignee_id FROM tasks WHERE project_id = $1 AND assignee_id IS NOT NULL
      )
      ORDER BY full_name ASC
    `
        : `
      SELECT id, full_name, email, skills, max_workload, COALESCE(productivity_score, 100)::float AS current_score
      FROM members
      ORDER BY full_name ASC
    `,
      projectId ? [projectId] : []
    );

    const members = [];

    for (const m of membersRes.rows) {
      // Metrics từ bảng tasks (trong kỳ hoặc tất cả task liên quan của thành viên)
      const taskStatsRes = await query(
        `
        SELECT
          COUNT(*) FILTER (WHERE status = 'DONE')::int AS tasks_completed,
          COUNT(*) FILTER (
            WHERE status = 'DONE' AND (due_date IS NULL OR updated_at <= due_date)
          )::int AS tasks_on_time,
          COUNT(*) FILTER (
            WHERE (status != 'DONE' AND due_date IS NOT NULL AND due_date < NOW())
               OR (status = 'DONE' AND due_date IS NOT NULL AND updated_at > due_date)
          )::int AS tasks_overdue,
          COALESCE(SUM(story_points) FILTER (WHERE status = 'DONE'), 0)::int AS total_story_points,
          COUNT(*) FILTER (
            WHERE status IN ('IN_PROGRESS', 'IN_REVIEW')
              AND updated_at < NOW() - INTERVAL '24 hours'
          )::int AS stuck_task_count,
          COUNT(*) FILTER (WHERE is_bottleneck = true AND status != 'DONE')::int AS bottleneck_count,
          COUNT(*) FILTER (WHERE status IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW'))::int AS active_task_count
        FROM tasks
        WHERE assignee_id = $1
          ${projectId ? 'AND project_id = $2' : ''}
      `,
        projectId ? [m.id, projectId] : [m.id]
      );

      // Lead time trung bình & số lượng activity từ activity_history (Luồng 5)
      const activityRes = await query(
        `
        SELECT
          ROUND(AVG(ah.lead_time_hours) FILTER (WHERE ah.lead_time_hours IS NOT NULL), 2)::float AS avg_lead_time_hours,
          COUNT(ah.id)::int AS activity_count
        FROM activity_history ah
        JOIN tasks t ON ah.task_id = t.id
        WHERE (ah.member_id = $1 OR t.assignee_id = $1)
          ${projectId ? 'AND t.project_id = $2' : ''}
      `,
        projectId ? [m.id, projectId] : [m.id]
      );

      // Điểm kỳ trước từ productivity_scores (để tính score_trend)
      const prevRes = await query(
        `
        SELECT final_score::float AS final_score, score_grade, created_at
        FROM productivity_scores
        WHERE member_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `,
        [m.id]
      );

      const stats = taskStatsRes.rows[0] || {};
      const act = activityRes.rows[0] || {};

      members.push({
        member_id: m.id,
        full_name: m.full_name,
        email: m.email,
        skills: m.skills || [],
        max_workload: m.max_workload || 5,
        current_score: m.current_score,
        metrics: {
          tasks_completed: stats.tasks_completed || 0,
          tasks_on_time: stats.tasks_on_time || 0,
          tasks_overdue: stats.tasks_overdue || 0,
          total_story_points: stats.total_story_points || 0,
          avg_lead_time_hours: act.avg_lead_time_hours ?? null,
          stuck_task_count: stats.stuck_task_count || 0,
          bottleneck_count: stats.bottleneck_count || 0,
          active_task_count: stats.active_task_count || 0,
          activity_count: act.activity_count || 0,
        },
        previous_score: prevRes.rows[0] || null,
      });
    }

    const totalMembers = members.length;
    const avgCompleted =
      totalMembers > 0
        ? Math.round(
            (members.reduce((acc, m) => acc + m.metrics.tasks_completed, 0) / totalMembers) * 100
          ) / 100
        : 0;
    const avgStoryPoints =
      totalMembers > 0
        ? Math.round(
            (members.reduce((acc, m) => acc + m.metrics.total_story_points, 0) / totalMembers) *
              100
          ) / 100
        : 0;

    return NextResponse.json({
      project_id: projectId,
      period: {
        days: periodDays,
        start: periodStart.toISOString(),
        end: periodEnd.toISOString(),
      },
      team_averages: {
        avg_completed: avgCompleted,
        avg_story_points: avgStoryPoints,
      },
      members,
    });
  } catch (error) {
    console.error('Error collecting productivity data:', error);
    return NextResponse.json(
      { error: 'Failed to collect productivity data' },
      { status: 500 }
    );
  }
}

