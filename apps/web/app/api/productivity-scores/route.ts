import { query } from '@/lib/db';
import { NextResponse } from 'next/server';

// GET /api/productivity-scores – Lấy bảng điểm năng suất mới nhất của từng thành viên
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const projectIdParam = searchParams.get('project_id');
    const projectId =
      projectIdParam && /^[0-9a-f-]{36}$/i.test(projectIdParam.trim())
        ? projectIdParam.trim()
        : null;
    const historyMode = searchParams.get('history') === 'true';
    const limit = parseInt(searchParams.get('limit') || '20', 10);

    if (historyMode) {
      const result = await query(
        `
        SELECT ps.*, m.full_name, m.email, m.skills, m.max_workload
        FROM productivity_scores ps
        JOIN members m ON ps.member_id = m.id
        ORDER BY ps.created_at DESC
        LIMIT $1
      `,
        [limit]
      );
      return NextResponse.json(result.rows);
    }

    // Mặc định: lấy bản ghi chấm điểm mới nhất của MỖI thành viên (lọc theo dự án nếu có)
    const result = await query(
      projectId
        ? `
      SELECT DISTINCT ON (ps.member_id)
        ps.*,
        m.full_name,
        m.email,
        m.skills,
        m.max_workload
      FROM productivity_scores ps
      JOIN members m ON ps.member_id = m.id
      WHERE m.id IN (
        SELECT member_id FROM project_members WHERE project_id = $1
        UNION
        SELECT assignee_id FROM tasks WHERE project_id = $1 AND assignee_id IS NOT NULL
      )
      ORDER BY ps.member_id, ps.created_at DESC
    `
        : `
      SELECT DISTINCT ON (ps.member_id)
        ps.*,
        m.full_name,
        m.email,
        m.skills,
        m.max_workload
      FROM productivity_scores ps
      JOIN members m ON ps.member_id = m.id
      ORDER BY ps.member_id, ps.created_at DESC
    `,
      projectId ? [projectId] : []
    );

    // Sắp xếp theo final_score giảm dần
    const sorted = result.rows.sort(
      (a, b) => parseFloat(b.final_score) - parseFloat(a.final_score)
    );
    return NextResponse.json(sorted);
  } catch (error) {
    console.error('Error fetching productivity scores:', error);
    return NextResponse.json(
      { error: 'Failed to fetch productivity scores' },
      { status: 500 }
    );
  }
}

// POST /api/productivity-scores – Lưu điểm năng suất từ Luồng 8 (n8n) & cập nhật members
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      member_id,
      period_start,
      period_end,
      tasks_completed = 0,
      tasks_overdue = 0,
      tasks_on_time = 0,
      total_story_points = 0,
      avg_lead_time_hours = null,
      stuck_task_count = 0,
      bottleneck_count = 0,
      active_task_count = 0,
      completion_score = 0,
      timeliness_score = 0,
      velocity_score = 0,
      quality_score = 0,
      final_score = 0,
      score_grade = 'C',
      score_trend = 'STABLE',
      ai_summary = null,
      ai_raw_response = null,
      metadata = {},
    } = body;

    if (!member_id) {
      return NextResponse.json(
        { error: 'member_id là bắt buộc' },
        { status: 400 }
      );
    }

    const now = new Date();
    const defaultStart = new Date(now.getTime() - 7 * 86400000).toISOString();

    const result = await query(
      `INSERT INTO productivity_scores (
        member_id, period_start, period_end,
        tasks_completed, tasks_overdue, tasks_on_time, total_story_points,
        avg_lead_time_hours, stuck_task_count, bottleneck_count, active_task_count,
        completion_score, timeliness_score, velocity_score, quality_score,
        final_score, score_grade, score_trend,
        ai_summary, ai_raw_response, metadata, created_at
      ) VALUES (
        $1, $2, $3,
        $4, $5, $6, $7,
        $8, $9, $10, $11,
        $12, $13, $14, $15,
        $16, $17, $18,
        $19, $20, $21, NOW()
      ) RETURNING *`,
      [
        member_id,
        period_start || defaultStart,
        period_end || now.toISOString(),
        tasks_completed,
        tasks_overdue,
        tasks_on_time,
        total_story_points,
        avg_lead_time_hours,
        stuck_task_count,
        bottleneck_count,
        active_task_count,
        completion_score,
        timeliness_score,
        velocity_score,
        quality_score,
        final_score,
        score_grade,
        score_trend,
        ai_summary,
        ai_raw_response ? (typeof ai_raw_response === 'string' ? ai_raw_response : JSON.stringify(ai_raw_response)) : null,
        JSON.stringify(metadata),
      ]
    );

    // Đồng bộ điểm mới nhất vào bảng members
    await query(
      `UPDATE members SET productivity_score = $1 WHERE id = $2`,
      [final_score, member_id]
    );

    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (error) {
    console.error('Error saving productivity score:', error);
    return NextResponse.json(
      { error: 'Failed to save productivity score' },
      { status: 500 }
    );
  }
}

