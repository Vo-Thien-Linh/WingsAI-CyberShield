-- Directed follow relationship, separate from friendship requests.
CREATE TABLE IF NOT EXISTS user_follows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followed_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_follows_pair UNIQUE (follower_id, followed_id),
    CONSTRAINT chk_user_follows_not_self CHECK (follower_id <> followed_id)
);

CREATE INDEX IF NOT EXISTS idx_user_follows_follower ON user_follows (follower_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_follows_followed ON user_follows (followed_id, created_at DESC);

-- Backfill: pending request => requester follows recipient;
-- existing friendship => both users follow each other.
INSERT INTO user_follows (follower_id, followed_id)
SELECT requester_id, addressee_id FROM friendships WHERE status IN ('pending', 'accepted')
UNION
SELECT addressee_id, requester_id FROM friendships WHERE status = 'accepted'
ON CONFLICT (follower_id, followed_id) DO NOTHING;
