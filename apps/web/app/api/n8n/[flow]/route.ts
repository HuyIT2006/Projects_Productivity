import { NextResponse } from 'next/server';

// Proxy gọi Webhook n8n từ server -> tránh lỗi CORS và giữ kín N8N_WEBHOOK_SECRET.
// Cấu hình trong apps/web/.env.local (xem .env.example).
const BASE = (process.env.N8N_WEBHOOK_BASE || 'http://localhost:5678/webhook').replace(/\/$/, '');

const FLOW_PATHS: Record<string, string> = {
  // Các luồng Planning cũ (1-4)
  '1': process.env.N8N_PATH_FLOW1 || 'task-breakdown',
  '2': process.env.N8N_PATH_FLOW2 || 'workload-balancer',
  '3': process.env.N8N_PATH_FLOW3 || 'skill-matching',
  '4': process.env.N8N_PATH_FLOW4 || 'sprint-auto-schedule',
  // Các luồng Forecasting, Weekly Report & Burn Rate (9, 10, 12)
  'forecast-risk': process.env.N8N_PATH_FLOW9 || 'forecast-risk',
  'weekly-report': process.env.N8N_PATH_FLOW10 || 'weekly-report',
  'burn-rate': process.env.N8N_PATH_FLOW12 || 'burn-rate',
};

const REQUEST_TIMEOUT_MS = 120_000; // các luồng có gọi Gemini có thể mất 20-60s

// POST /api/n8n/[flow]  (flow = 1|2|3|4 | forecast-risk | weekly-report | burn-rate)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ flow: string }> }
) {
  const { flow } = await params;
  const path = FLOW_PATHS[flow];
  if (!path) {
    return NextResponse.json(
      { ok: false, status: 404, error: `Luồng '${flow}' không nằm trong danh sách cho phép.` },
      { status: 404 }
    );
  }

  let body: Record<string, unknown> = {};
  const rawBody = await request.text();
  if (rawBody.trim().length > 0) {
    try {
      const parsed = JSON.parse(rawBody);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      } else {
        return NextResponse.json(
          { ok: false, status: 400, error: 'Request body phải là JSON object hợp lệ.' },
          { status: 400 }
        );
      }
    } catch {
      return NextResponse.json(
        { ok: false, status: 400, error: 'Request body không phải JSON hợp lệ.' },
        { status: 400 }
      );
    }
  }

  const webhookUrl = `${BASE}/${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const secret = (process.env.N8N_WEBHOOK_SECRET || '').trim();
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
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const text = await res.text();
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }

    return NextResponse.json(
      {
        ok: res.ok,
        status: res.status,
        duration_ms: Date.now() - startedAt,
        webhook: webhookUrl,
        data,
        ...(!res.ok
          ? {
              error:
                res.status === 401
                  ? 'n8n từ chối xác thực X-N8N-Secret (kiểm tra N8N_WEBHOOK_SECRET khớp giữa Docker và .env.local).'
                  : `n8n trả về HTTP ${res.status}. Kiểm tra workflow đã Active và đúng path webhook.`,
            }
          : {}),
      },
      { status: res.ok ? 200 : 502 }
    );
  } catch (error) {
    const isTimeout =
      error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    console.error(`Error calling n8n flow ${flow}:`, error);
    return NextResponse.json(
      {
        ok: false,
        status: isTimeout ? 504 : 502,
        duration_ms: Date.now() - startedAt,
        webhook: webhookUrl,
        error: isTimeout
          ? `Quá thời gian chờ phản hồi từ n8n (${REQUEST_TIMEOUT_MS / 1000}s).`
          : 'Không kết nối được n8n. Kiểm tra Docker đang chạy và workflow đã được kích hoạt (Active).',
      },
      { status: isTimeout ? 504 : 502 }
    );
  }
}
