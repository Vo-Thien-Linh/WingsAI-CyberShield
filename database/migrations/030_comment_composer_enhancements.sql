-- Migration 030: Comment Composer Enhancements (@mentions + OpenGraph link preview)
-- Safe idempotent migration

ALTER TABLE comments ADD COLUMN IF NOT EXISTS mentions JSONB DEFAULT NULL;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS link_preview JSONB DEFAULT NULL;
