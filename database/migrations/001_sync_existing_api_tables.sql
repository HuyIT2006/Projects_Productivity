-- ==============================================================================
-- Migration 001: Đồng bộ các bảng đã được API Next.js và n8n sử dụng
-- Khớp với:
--   - apps/web/app/api/projects/[id]/members/route.ts
--   - apps/web/app/api/diagnostics/route.ts
--   - apps/web/app/api/diagnostics/collect/route.ts
--   - n8n-workflows/member-2/flow-6-stuck-task-alert.json
-- Idempotent: có thể chạy lại nhiều lần an toàn.
-- ==============================================================================

BEGIN;

-- 1. BẢNG THÀNH VIÊN DỰ ÁN (PROJECT_MEMBERS)
-- Hỗ trợ gán thành viên + vai trò (Developer, Leader, PM, ...) vào từng dự án
-- Khóa chính kép (project_id, member_id) khớp ON CONFLICT (project_id, member_id)
CREATE TABLE IF NOT EXISTS project_members (
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL DEFAULT 'Developer',
    joined_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    PRIMARY KEY (project_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_project_members_member_id
    ON project_members (member_id);

CREATE INDEX IF NOT EXISTS idx_project_members_project_role
    ON project_members (project_id, role);

-- 2. BẢNG CHẨN ĐOÁN ĐIỂM NGHẼN AI (BOTTLENECK_DIAGNOSTICS)
-- Khớp 100% các cột trong POST/GET /api/diagnostics và GET /api/diagnostics/collect
CREATE TABLE IF NOT EXISTS bottleneck_diagnostics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NULL REFERENCES projects(id) ON DELETE CASCADE,
    diagnostic_type VARCHAR(100) NOT NULL DEFAULT 'GENERAL_BOTTLENECK',
    severity VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    title VARCHAR(255) NOT NULL DEFAULT 'Phát hiện điểm nghẽn',
    description TEXT NOT NULL DEFAULT '',
    evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
    recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
    affected_tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
    affected_members JSONB NOT NULL DEFAULT '[]'::jsonb,
    ai_raw_response JSONB NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bottleneck_diagnostics_project_created
    ON bottleneck_diagnostics (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bottleneck_diagnostics_created_at
    ON bottleneck_diagnostics (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bottleneck_diagnostics_type_severity
    ON bottleneck_diagnostics (diagnostic_type, severity);

COMMIT;
