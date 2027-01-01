-- Add registration terms acceptance columns on users table (synced with SQLAlchemy User model)
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS terms_version VARCHAR(20),
    ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
