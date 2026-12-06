-- Migration 023 (corrected): Include video media in the existing moderation queue.
-- Preserve the existing view columns, order and data types.
-- In particular, image_moderation_status and image_moderation_label remain VARCHAR(20).
-- Prerequisite: migration 022_add_video_media_moderation.sql has completed successfully.
-- No DROP VIEW / CASCADE, and no changes to existing rows.

CREATE OR REPLACE VIEW public.moderation_content_read_model AS
SELECT
    'post'::TEXT AS content_type,
    p.id::BIGINT AS content_id,
    NULL::BIGINT AS parent_post_id,
    p.author_id,
    u.full_name AS author_name,
    p.content,
    COALESCE(p.image_url, p.video_thumbnail_url, p.video_url) AS image_url,
    COALESCE(p.image_moderation_status, p.video_moderation_status)::VARCHAR(20) AS image_moderation_status,
    COALESCE(p.image_moderation_safe, p.video_moderation_safe) AS image_moderation_safe,
    COALESCE(p.image_moderation_nsfw, p.video_moderation_nsfw) AS image_moderation_nsfw,
    COALESCE(p.image_moderation_violence, p.video_moderation_violence) AS image_moderation_violence,
    COALESCE(p.image_moderation_thresholds, p.video_moderation_thresholds) AS image_moderation_thresholds,
    p.image_moderation_appealed_at,
    p.image_moderation_reviewed_by,
    p.image_moderation_reviewed_at,
    p.ai_label,
    p.ai_confidence,
    p.ai_status,
    (p.ai_status = 'hidden') AS is_hidden,
    p.created_at,
    COALESCE(p.image_moderation_label, p.video_moderation_label)::VARCHAR(20) AS image_moderation_label
FROM public.posts p
JOIN public.users u ON u.id = p.author_id

UNION ALL

SELECT
    'comment'::TEXT,
    c.id::BIGINT,
    c.post_id,
    c.author_id,
    u.full_name,
    c.content,
    c.image_url,
    c.image_moderation_status::VARCHAR(20),
    c.image_moderation_safe,
    c.image_moderation_nsfw,
    c.image_moderation_violence,
    c.image_moderation_thresholds,
    c.image_moderation_appealed_at,
    c.image_moderation_reviewed_by,
    c.image_moderation_reviewed_at,
    c.ai_label,
    c.ai_confidence,
    c.ai_status,
    c.is_hidden,
    c.created_at,
    c.image_moderation_label::VARCHAR(20)
FROM public.comments c
JOIN public.users u ON u.id = c.author_id

UNION ALL

SELECT
    'story'::TEXT,
    s.id::BIGINT,
    NULL::BIGINT,
    s.author_id,
    u.full_name,
    COALESCE(s.text_content, '[Tin đa phương tiện]'),
    COALESCE(s.media_thumbnail_url, s.media_url),
    COALESCE(s.media_moderation_status, s.media_processing_status)::VARCHAR(20),
    s.media_moderation_safe,
    s.media_moderation_nsfw,
    s.media_moderation_violence,
    s.media_moderation_thresholds,
    s.media_moderation_appealed_at,
    s.media_moderation_reviewed_by,
    s.media_moderation_reviewed_at,
    s.ai_label,
    s.ai_confidence,
    s.ai_status,
    (s.ai_status = 'hidden' OR s.is_deleted = TRUE),
    s.created_at,
    s.media_moderation_label::VARCHAR(20)
FROM public.stories s
JOIN public.users u ON u.id = s.author_id;
