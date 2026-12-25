import { NextResponse } from 'next/server';

// Proxy gọi Webhook n8n từ server -> tránh lỗi CORS khi gọi trực tiếp từ trình duyệt.
// Cấu hình trong .env.local (xem .env.example).
function getFlowPaths(): Record<string, string> {
  return {
    '1': process.env.N8N_PATH_FLOW1 || 'task-breakdown',
    '2': process.env.N8N_PATH_FLOW2 || 'workload-balancer',
    '3': process.env.N8N_PATH_FLOW3 || 'skill-matching',
    '4': process.env.N8N_PATH_FLOW4 || 'sprint-auto-schedule',
    'forecast-risk': process.env.N8N_PATH_FLOW9 || 'forecast-risk',
    'weekly-report': process.env.N8N_PATH_FLOW10 || 'weekly-report',
    'burn-rate': process.env.N8N_PATH_FLOW12 || 'burn-rate',
  };
}

// POST /api/n8n/[flow]  (flow = 1 | 2 | 3 | 4 | forecast-risk | weekly-report | burn-rate)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ flow: string }> }
) {
  const { flow } = await params;
  const base = (process.env.N8N_WEBHOOK_BASE || 'http://localhost:5678/webhook').replace(/\/+$/, '');
  const path = getFlowPaths()[flow];

  if (!path) {
    return NextResponse.json({ ok: false, error: 'Luồng không hợp lệ' }, { status: 404 });
  }

  let body: Record<string, unknown> = {};
  const rawBody = await request.text();
  if (rawBody.trim().length > 0) {
    try {
      const parsed: unknown = JSON.parse(rawBody);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      } else {
        return NextResponse.json(
          { ok: false, error: 'Request body phải là JSON object hợp lệ' },
          { status: 400 }
        );
      }
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Request body không phải JSON hợp lệ' },
        { status: 400 }
      );
    }
  }

  const webhookUrl = `${base}/${path.replace(/^\/+/, '')}`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const secret = process.env.N8N_WEBHOOK_SECRET?.trim();
  if (secret) {
    headers['X-N8N-Secret'] = secret;
  }

  const startedAt = Date.now();

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(120_000), // luồng có gọi Gemini có thể mất 20-60s
    });

    const text = await res.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }

    return NextResponse.json(
      { ok: res.ok, status: res.status, duration_ms: Date.now() - startedAt, webhook: webhookUrl, data },
      { status: res.ok ? 200 : 502 }
    );
  } catch (error) {
    console.error(`Error calling n8n flow ${flow}:`, error);
    const isTimeout =
      error instanceof Error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError');

    return NextResponse.json(
      {
        ok: false,
        status: isTimeout ? 504 : 0,
        duration_ms: Date.now() - startedAt,
        webhook: webhookUrl,
        error: isTimeout
          ? 'Quá thời gian chờ phản hồi từ n8n (timeout 120s). Kiểm tra workflow và kết nối Gemini.'
          : 'Không kết nối được n8n. Kiểm tra Docker đang chạy và workflow đã Publish.',
      },
      { status: isTimeout ? 504 : 502 }
    );
  }
}
