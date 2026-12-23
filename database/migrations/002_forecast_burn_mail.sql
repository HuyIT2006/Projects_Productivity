-- ==============================================================================
-- Migration 002: Mở rộng schema cho Forecast, Risk Scoring, Burn Rate & Mail Log
-- Phục vụ Luồng 9 (Risk Scoring), Luồng 10 (Weekly Report), Luồng 12 (Burn Rate)
-- Idempotent: có thể chạy lại nhiều lần an toàn.
-- ==============================================================================

BEGIN;

-- 1. BỔ SUNG CỘT CHO BẢNG MEMBERS
ALTER TABLE members
    ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC(10, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS weekly_capacity_hours INT NOT NULL DEFAULT 40,
    ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN NOT NULL DEFAULT TRUE;

-- 2. BỔ SUNG CỘT CHO BẢNG TASKS
ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS estimated_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS logged_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS forecast_due_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS risk_score NUMERIC(5, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS risk_level VARCHAR(16) NOT NULL DEFAULT 'LOW';

-- 3. ĐỒNG BỘ BẢNG REPORTS
-- Lưu ý: schema.sql hiện có cột ai_summary (NOT NULL) đang được API /api/planning/overview
-- và các workflow member-3 sử dụng. Giữ nguyên ai_summary và bổ sung summary + forecast_summary.
ALTER TABLE reports
    ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS report_type VARCHAR(50),
    ADD COLUMN IF NOT EXISTS summary TEXT,
    ADD COLUMN IF NOT EXISTS risk_score NUMERIC(5, 2),
    ADD COLUMN IF NOT EXISTS metrics JSONB DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS forecast_summary JSONB DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;

-- 4. TẠO BẢNG NHẬT KÝ GỬI EMAIL (EMAIL_NOTIFICATIONS)
-- Dùng để chống gửi trùng (dedup_key) và theo dõi lịch sử gửi cảnh báo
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
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. INDEX TỐI ƯU TRUY VẤN
CREATE INDEX IF NOT EXISTS idx_email_notifications_dedup
    ON email_notifications (flow_name, dedup_key, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_notifications_project
    ON email_notifications (project_id, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_tasks_risk_level
    ON tasks (project_id, risk_level);

COMMIT;
