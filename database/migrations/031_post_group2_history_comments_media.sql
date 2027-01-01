-- Migration 031: Group 2 — Restricted Edit History, Comment Permissions & Media Alt Texts
-- Safe idempotent migration

ALTER TABLE posts ADD COLUMN IF NOT EXISTS comment_permission VARCHAR(20) NOT NULL DEFAULT 'everyone';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS image_alt_texts JSONB DEFAULT NULL;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ DEFAULT NULL;

CREATE TABLE IF NOT EXISTS post_edit_history (
    id BIGSERIAL PRIMARY KEY,
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    editor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    previous_content TEXT NOT NULL,
    previous_image_url TEXT DEFAULT NULL,
    previous_image_attachments JSONB DEFAULT NULL,
    previous_privacy VARCHAR(20) DEFAULT NULL,
    version_number INT NOT NULL DEFAULT 1,
    edited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_post_edit_history_post
    ON post_edit_history(post_id, edited_at DESC);

CREATE TABLE IF NOT EXISTS comment_edit_history (
    id BIGSERIAL PRIMARY KEY,
    comment_id BIGINT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    editor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    previous_content TEXT NOT NULL,
    version_number INT NOT NULL DEFAULT 1,
    edited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_comment_edit_history_comment
    ON comment_edit_history(comment_id, edited_at DESC);
