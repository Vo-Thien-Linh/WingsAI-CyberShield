-- Let group moderators escalate reports to system moderators for a recorded decision.
ALTER TABLE community_group_reports
    DROP CONSTRAINT IF EXISTS community_group_reports_status_check;

ALTER TABLE community_group_reports
    ADD COLUMN IF NOT EXISTS escalation_note TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS escalated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS system_admin_notes TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS system_reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS system_reviewed_at TIMESTAMPTZ;

ALTER TABLE community_group_posts
    ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

UPDATE community_group_posts
SET published_at = COALESCE(reviewed_at, created_at)
WHERE review_status = 'approved' AND published_at IS NULL;

ALTER TABLE community_group_reports
    ADD CONSTRAINT community_group_reports_status_check
    CHECK (status IN ('pending', 'escalated', 'resolved_violation', 'dismissed'));

CREATE INDEX IF NOT EXISTS idx_community_group_reports_escalated
    ON community_group_reports (status, escalated_at DESC)
    WHERE status = 'escalated';
