-- Migration 032: Group 3 — Idempotency Keys & Newsfeed Cursor Pagination Index
-- Safe idempotent migration

CREATE TABLE IF NOT EXISTS post_idempotency_keys (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    idempotency_key VARCHAR(128) NOT NULL,
    post_id BIGINT REFERENCES posts(id) ON DELETE SET NULL,
    response_payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_post_idempotency_created
    ON post_idempotency_keys(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_posts_feed_cursor
    ON posts(created_at DESC, id DESC);
