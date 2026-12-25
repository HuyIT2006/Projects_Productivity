-- ==============================================================================
-- Migration 002: Mở rộng schema cho Luồng 9 (Forecast & Risk), Luồng 10 (Weekly Report),
-- Luồng 12 (Burn Rate & Overtime) và lịch sử gửi Email chống trùng (email_notifications)
-- Idempotent & wrapped in transaction.
-- ==============================================================================
BEGIN;

-- 1. Mở rộng bảng members
ALTER TABLE members
    ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC(10, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS weekly_capacity_hours INT NOT NULL DEFAULT 40,
    ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN NOT NULL DEFAULT true;

-- 2. Mở rộng bảng tasks
ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS estimated_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS logged_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS forecast_due_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS risk_score NUMERIC(5, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS risk_level VARCHAR(16) NOT NULL DEFAULT 'LOW';

-- 3. Mở rộng bảng reports (giữ nguyên ai_summary TEXT NOT NULL hiện có)
ALTER TABLE reports
    ADD COLUMN IF NOT EXISTS summary TEXT,
    ADD COLUMN IF NOT EXISTS forecast_summary JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 4. Bảng lịch sử gửi email thông báo & chống trùng lặp
CREATE TABLE IF NOT EXISTS email_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NULL REFERENCES projects(id) ON DELETE CASCADE,
    flow_name VARCHAR(64) NOT NULL,
    recipient_email VARCHAR(255) NOT NULL,
    subject TEXT NOT NULL,
    dedup_key VARCHAR(255) NOT NULL,
    status VARCHAR(24) NOT NULL CHECK (status IN ('SENT', 'FAILED', 'SKIPPED')),
    error_message TEXT NULL,
    payload_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Indexes tối ưu truy vấn chống trùng & dashboard giám sát
CREATE INDEX IF NOT EXISTS idx_email_notifications_dedup
    ON email_notifications (flow_name, dedup_key, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_notifications_project
    ON email_notifications (project_id, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_tasks_risk_level
    ON tasks (project_id, risk_level);

COMMIT;
