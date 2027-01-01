-- Migration 029: Post Composer Group 1 Enhancements
-- Adds feeling, location, mentions, poll, link_preview, scheduled_at, publish_status to posts.

ALTER TABLE posts ADD COLUMN IF NOT EXISTS feeling VARCHAR(100) DEFAULT NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS location VARCHAR(150) DEFAULT NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS mentions JSONB DEFAULT NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS poll JSONB DEFAULT NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS link_preview JSONB DEFAULT NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS publish_status VARCHAR(20) NOT NULL DEFAULT 'published';

CREATE INDEX IF NOT EXISTS idx_posts_scheduled_publish
  ON posts (publish_status, scheduled_at)
  WHERE publish_status = 'scheduled';
