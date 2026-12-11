import { NextResponse } from 'next/server';

// POST /api/productivity-scores/run – Kích hoạt ngầm Luồng 8 trên n8n qua Webhook
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const projectId = body.project_id || null;
    const periodDays = body.period_days || 7;

    const n8nBaseUrl = process.env.N8N_WEBHOOK_URL || 'http://localhost:5678';
    const webhookUrl = `${n8nBaseUrl.replace(/\/$/, '')}/webhook/flow8-productivity-scoring`;

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_id: projectId,
        period_days: periodDays,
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
          error: 'n8n Flow 8 webhook trả về lỗi',
          status: response.status,
          details: data,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      source: 'n8n_flow8_webhook',
      project_id: projectId,
      result: data,
    });
  } catch (error) {
    console.error('Error triggering Flow 8 webhook:', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Không thể kết nối n8n Webhook Flow 8',
      },
      { status: 500 }
    );
  }
}

