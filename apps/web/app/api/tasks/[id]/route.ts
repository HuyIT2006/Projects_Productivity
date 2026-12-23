import { query } from '@/lib/db';
import { NextResponse } from 'next/server';

// DELETE /api/tasks/[id] – Xóa một task theo ID
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await query(
      'DELETE FROM tasks WHERE id = $1 RETURNING id, title',
      [id]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Không tìm thấy task' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, deleted: result.rows[0] });
  } catch (error) {
    console.error('Error deleting task:', error);
    return NextResponse.json({ error: 'Không thể xóa task' }, { status: 500 });
  }
}
