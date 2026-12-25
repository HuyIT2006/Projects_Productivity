import { query } from '@/lib/db';
import { NextResponse } from 'next/server';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/notifications?projectId=...&flowName=...&limit=30
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const projectIdParam = searchParams.get('projectId')?.trim() || '';
    const flowNameParam = searchParams.get('flowName')?.trim() || '';
    const rawLimit = parseInt(searchParams.get('limit') || '30', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, rawLimit)) : 30;

    if (projectIdParam && !UUID_REGEX.test(projectIdParam)) {
      return NextResponse.json(
        { error: 'projectId không hợp lệ (yêu cầu UUID)' },
        { status: 400 }
      );
    }

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (projectIdParam) {
      params.push(projectIdParam);
      conditions.push(`en.project_id = $${params.length}::uuid`);
    }

    if (flowNameParam) {
      params.push(flowNameParam);
      conditions.push(`en.flow_name = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const listParams = [...params, limit];

    const [listRes, summaryRes] = await Promise.all([
      query(
        `SELECT
           en.id,
           en.project_id,
           p.name AS project_name,
           en.flow_name,
           en.recipient_email,
           en.subject,
           en.dedup_key,
           en.status,
           en.error_message,
           en.payload_summary,
           en.sent_at
         FROM email_notifications en
         LEFT JOIN projects p ON p.id = en.project_id
         ${whereClause}
         ORDER BY en.sent_at DESC
         LIMIT $${listParams.length}`,
        listParams
      ),
      query(
        `SELECT
           COUNT(*) FILTER (WHERE en.status = 'SENT')::int AS sent,
           COUNT(*) FILTER (WHERE en.status = 'SKIPPED')::int AS skipped,
           COUNT(*) FILTER (WHERE en.status = 'FAILED')::int AS failed,
           COUNT(*)::int AS total
         FROM email_notifications en
         ${whereClause}`,
        params
      ),
    ]);

    const summary = summaryRes.rows[0] || { sent: 0, skipped: 0, failed: 0, total: 0 };

    return NextResponse.json({
      notifications: listRes.rows,
      total: Number(summary.total || 0),
      limit,
      summary: {
        sent: Number(summary.sent || 0),
        skipped: Number(summary.skipped || 0),
        failed: Number(summary.failed || 0),
        total: Number(summary.total || 0),
      },
    });
  } catch (error) {
    console.error('Error fetching email notifications:', error);
    return NextResponse.json(
      { error: 'Không thể tải lịch sử thông báo email' },
      { status: 500 }
    );
  }
}
