-- ==============================================================================
-- Migration 001: Đồng bộ các bảng đã được API hiện có sử dụng nhưng thiếu trong schema.sql
-- Bao gồm: project_members, bottleneck_diagnostics, productivity_scores
-- Idempotent & wrapped in transaction.
-- ==============================================================================
BEGIN;

-- 1. Bảng thành viên theo dự án (dùng trong /api/projects/[id]/members, /api/diagnostics/collect, /api/productivity-scores)
CREATE TABLE IF NOT EXISTS project_members (
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL DEFAULT 'Developer',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (project_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_project_members_member_id
    ON project_members (member_id);

-- 2. Bảng chẩn đoán điểm nghẽn AI (dùng trong /api/diagnostics/**)
CREATE TABLE IF NOT EXISTS bottleneck_diagnostics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NULL REFERENCES projects(id) ON DELETE CASCADE,
    diagnostic_type VARCHAR(64) NOT NULL DEFAULT 'GENERAL_BOTTLENECK',
    severity VARCHAR(24) NOT NULL DEFAULT 'MEDIUM',
    title TEXT NOT NULL,
    description TEXT,
    evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
    recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
    affected_tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
    affected_members JSONB NOT NULL DEFAULT '[]'::jsonb,
    ai_raw_response JSONB NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bottleneck_diagnostics_project_created
    ON bottleneck_diagnostics (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bottleneck_diagnostics_created
    ON bottleneck_diagnostics (created_at DESC);

-- 3. Bảng điểm năng suất thành viên (dùng trong /api/productivity-scores/**)
CREATE TABLE IF NOT EXISTS productivity_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    period_start TIMESTAMPTZ NOT NULL,
    period_end TIMESTAMPTZ NOT NULL,
    tasks_completed INT NOT NULL DEFAULT 0,
    tasks_overdue INT NOT NULL DEFAULT 0,
    tasks_on_time INT NOT NULL DEFAULT 0,
    total_story_points INT NOT NULL DEFAULT 0,
    avg_lead_time_hours NUMERIC(10, 2) NULL,
    stuck_task_count INT NOT NULL DEFAULT 0,
    bottleneck_count INT NOT NULL DEFAULT 0,
    active_task_count INT NOT NULL DEFAULT 0,
    completion_score NUMERIC(6, 2) NOT NULL DEFAULT 0,
    timeliness_score NUMERIC(6, 2) NOT NULL DEFAULT 0,
    velocity_score NUMERIC(6, 2) NOT NULL DEFAULT 0,
    quality_score NUMERIC(6, 2) NOT NULL DEFAULT 0,
    final_score NUMERIC(6, 2) NOT NULL DEFAULT 0,
    score_grade VARCHAR(8) NOT NULL DEFAULT 'C',
    score_trend VARCHAR(16) NOT NULL DEFAULT 'STABLE',
    ai_summary TEXT NULL,
    ai_raw_response TEXT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_productivity_scores_member_created
    ON productivity_scores (member_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_productivity_scores_created
    ON productivity_scores (created_at DESC);

COMMIT;
