import { NextResponse } from 'next/server';

// POST /api/diagnostics/run – Kích hoạt ngầm Luồng 7 trên n8n qua Webhook
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const projectId = body.project_id || null;
    const force = body.force !== false; // Mặc định cho phép phân tích lại khi chạy từ UI

    const n8nBaseUrl = process.env.N8N_WEBHOOK_URL || 'http://localhost:5678';
    const webhookUrl = `${n8nBaseUrl.replace(/\/$/, '')}/webhook/flow7-diagnostic`;

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_id: projectId,
        force,
        triggered_from: 'web_ui',
        triggered_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(45000),
    });

    const text = await response.text();
    let data: unknown = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }

    if (!response.ok) {
      return NextResponse.json(
        {
          success: false,
          error: 'n8n Flow 7 webhook trả về lỗi',
          status: response.status,
          details: data,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      source: 'n8n_flow7_webhook',
      project_id: projectId,
      result: data,
    });
  } catch (error) {
    console.error('Error triggering Flow 7 webhook:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Không thể kết nối n8n Webhook Flow 7',
      },
      { status: 500 }
    );
  }
}

