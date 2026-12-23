import { query } from '@/lib/db';
import { NextResponse } from 'next/server';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/notifications?projectId=<uuid>&flowName=<name>&limit=30
// Trả về lịch sử gửi email cảnh báo từ bảng email_notifications (mới nhất trước)
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('projectId')?.trim() || null;
    const flowName = searchParams.get('flowName')?.trim() || null;
    const rawLimit = parseInt(searchParams.get('limit') || '30', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 30;

    if (projectId && !UUID_REGEX.test(projectId)) {
      return NextResponse.json({ error: 'projectId không đúng định dạng UUID' }, { status: 400 });
    }

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (projectId) {
      params.push(projectId);
      conditions.push(`project_id = $${params.length}::uuid`);
    }
    if (flowName) {
      params.push(flowName);
      conditions.push(`flow_name = $${params.length}`);
    }

    params.push(limit);
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query(
      `SELECT
         id,
         project_id,
         flow_name,
         recipient_email,
         subject,
         dedup_key,
         status,
         error_message,
         payload_summary,
         sent_at
       FROM email_notifications
       ${whereClause}
       ORDER BY sent_at DESC
       LIMIT $${params.length}`,
      params
    );

    return NextResponse.json(result.rows);
  } catch (error) {
    console.error('Error fetching email notifications:', error);
    return NextResponse.json(
      { error: 'Failed to fetch email notifications' },
      { status: 500 }
    );
  }
}
