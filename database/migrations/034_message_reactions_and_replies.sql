-- Migration 034: Thả cảm xúc và trả lời (trích dẫn) tin nhắn
-- Safe idempotent migration

-- Tin gốc bị xóa thì tin trả lời vẫn được giữ lại, chỉ mất phần trích dẫn.
ALTER TABLE messages
    ADD COLUMN IF NOT EXISTS reply_to_id BIGINT REFERENCES messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_messages_reply_to
    ON messages(reply_to_id)
    WHERE reply_to_id IS NOT NULL;

-- Mỗi người chỉ có một cảm xúc trên mỗi tin nhắn.
CREATE TABLE IF NOT EXISTS message_reactions (
    id BIGSERIAL PRIMARY KEY,
    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction_type VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_message_reaction_user UNIQUE (message_id, user_id),
    CONSTRAINT check_valid_message_reaction
        CHECK (reaction_type IN ('like', 'love', 'haha', 'wow', 'sad', 'angry'))
);
