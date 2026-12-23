import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import nodemailer from 'nodemailer';

function verifyWebhookSecret(request: Request): { ok: boolean; error?: string } {
  const expected = (process.env.N8N_WEBHOOK_SECRET || '').trim();
  if (!expected) {
    // Chưa cấu hình N8N_WEBHOOK_SECRET -> cho phép chạy local dev
    return { ok: true };
  }

  const provided = (request.headers.get('x-n8n-secret') || '').trim();
  if (!provided) {
    return { ok: false, error: 'Thiếu header xác thực X-N8N-Secret' };
  }

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
    return { ok: false, error: 'Header X-N8N-Secret không hợp lệ' };
  }

  return { ok: true };
}

// POST /api/mail/send – Gửi email cảnh báo từ các luồng n8n
export async function POST(request: Request) {
  try {
    const auth = verifyWebhookSecret(request);
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { to, subject, text, html, recipient_role, task_title } = body;

    if (!to || !subject) {
      return NextResponse.json(
        { success: false, error: 'Thiếu trường bắt buộc: to, subject' },
        { status: 400 }
      );
    }

    const smtpHost = process.env.SMTP_HOST || '127.0.0.1';
    const smtpPort = parseInt(process.env.SMTP_PORT || '1025', 10);
    const smtpUser = process.env.SMTP_USER || '';
    const smtpPass = process.env.SMTP_PASS || '';
    const smtpFrom =
      process.env.SMTP_FROM ||
      (smtpUser ? `"Productivity Alert" <${smtpUser}>` : '"Productivity Alert System" <alert@productivity.local>');

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      ...(smtpUser && smtpPass
        ? { auth: { user: smtpUser, pass: smtpPass } }
        : { tls: { rejectUnauthorized: false } }),
    });

    const info = await transporter.sendMail({
      from: smtpFrom,
      to: Array.isArray(to) ? to.join(', ') : to,
      subject,
      text: text || '',
      html: html || `<pre>${text || ''}</pre>`,
    });

    return NextResponse.json({
      success: true,
      messageId: info.messageId,
      to,
      recipient_role: recipient_role || 'unknown',
      task_title: task_title || null,
      smtp_host: smtpHost,
      smtp_port: smtpPort,
      sent_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error sending email:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to send email',
      },
      { status: 500 }
    );
  }
}
