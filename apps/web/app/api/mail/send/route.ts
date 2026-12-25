import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import nodemailer from 'nodemailer';

function verifySecretConstantTime(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided.trim(), 'utf8');
  const expectedBuf = Buffer.from(expected.trim(), 'utf8');
  if (providedBuf.length !== expectedBuf.length || expectedBuf.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

// POST /api/mail/send – Gửi email cảnh báo từ Luồng 6, 9, 10, 12
export async function POST(request: Request) {
  try {
    // Giữ tương thích với Luồng 6 (không gửi header X-N8N-Secret):
    // Chỉ xác thực khi request CÓ gửi header X-N8N-Secret hoặc khi MAIL_REQUIRE_SECRET=true.
    const providedSecret = request.headers.get('x-n8n-secret');
    const expectedSecret = process.env.N8N_WEBHOOK_SECRET?.trim() || '';
    const requireSecret = process.env.MAIL_REQUIRE_SECRET === 'true';

    if (requireSecret && !expectedSecret) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: N8N_WEBHOOK_SECRET chưa được cấu hình' },
        { status: 401 }
      );
    }

    if (expectedSecret && (requireSecret || providedSecret !== null)) {
      if (!providedSecret || !verifySecretConstantTime(providedSecret, expectedSecret)) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized: X-N8N-Secret không hợp lệ' },
          { status: 401 }
        );
      }
    }

    const body = await request.json();
    const { to, subject, text, html, recipient_role, task_title } = body;

    if (!to || !subject) {
      return NextResponse.json(
        { error: 'Thiếu trường bắt buộc: to, subject' },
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
