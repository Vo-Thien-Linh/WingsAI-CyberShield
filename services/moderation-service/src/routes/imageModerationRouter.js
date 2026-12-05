import express from 'express';
import { createAuthMiddleware } from '../../../../backend/src/middleware/auth.js';
import { createUserRepository } from '../../../../backend/src/repositories/userRepository.js';
import { mapPostToResponse } from '../../../../backend/src/controllers/postsController.js';
import { realtimeService } from '../../../../backend/src/services/realtimeService.js';
import { reviewImageModeration } from '../../../../backend/src/services/imageModerationReviewService.js';
import { getFinalRejectionEvent } from '../../../../backend/src/services/imageModerationRealtimeEvents.js';

const listTypes = new Set(['all', 'post', 'comment', 'story']);

export function createImageModerationRouter({ pool }) {
  const router = express.Router();
  const userRepository = createUserRepository({ pool });
  const { requireAuth, requireRole } = createAuthMiddleware({ userRepository });
  const moderatorOnly = [requireAuth, requireRole('moderator')];

  router.get('/pending', ...moderatorOnly, async (req, res, next) => {
    try {
      const result = await listReviewQueue(pool, 'pending_review', req.query);
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  });

  router.get('/appeals', ...moderatorOnly, async (req, res, next) => {
    try {
      const result = await listReviewQueue(pool, 'appeal_pending', req.query, true);
      res.json({ success: true, ...result });
    } catch (error) { next(error); }
  });

  router.post('/:contentType/:id/decide', ...moderatorOnly, async (req, res, next) => {
    await decide(req, res, next, pool, req.body?.stage || 'first');
  });
  // Keep the original API paths working for existing moderation clients.
  router.post('/:contentType/:id/approve', ...moderatorOnly, async (req, res, next) => {
    await decide(req, res, next, pool, 'first', 'safe');
  });
  router.post('/:contentType/:id/reject', ...moderatorOnly, async (req, res, next) => {
    await decide(req, res, next, pool, 'first', 'violence');
  });
  return router;
}

async function decide(req, res, next, pool, stage, fixedDecision = null) {
  const decision = fixedDecision || req.body?.decision;
  try {
  const result = await reviewImageModeration({
    pool,
    contentType: req.params.contentType,
    contentId: req.params.id,
    stage,
    decision,
    reviewerId: req.user.id,
  });
  if (!result.ok) return res.status(result.statusCode).json({ success: false, message: result.message });
  if (result.data.published) await broadcastPublishedItem(pool, result.data);
  if (result.data.status === 'rejected_final') {
    realtimeService.broadcast(getFinalRejectionEvent(result.data));
  }
  return res.json({ success: true, data: result.data, message: "Đã cập nhật trạng thái duyệt ảnh" });
  } catch (error) {
    console.error('Image review decision failed', {
      code: error.code || 'UNKNOWN',
      message: error.message || 'Unknown error',
    });
    return res.status(500).json({ success: false, message: 'Đã có lỗi hệ thống' });
  }
}

export async function broadcastPublishedItem(pool, { id, type }) {
  if (type === 'story') {
    const result = await pool.query(
      `SELECT s.*, u.full_name, u.username, u.avatar_url, u.is_verified
       FROM stories s JOIN users u ON u.id = s.author_id
       WHERE s.id = $1 AND s.media_moderation_status IN ('safe', 'sensitive') OR s.id = $1 AND s.media_processing_status IN ('safe', 'sensitive')`,
      [id]
    );
    const story = result.rows[0];
    if (story && story.ai_status !== 'hidden') {
      realtimeService.broadcast({ type: 'STORY_CREATED', story });
    }
    return;
  }
  if (type === 'post') {
    const result = await pool.query(
      `SELECT p.id, p.author_id, p.content, p.image_url, p.video_url, p.video_thumbnail_url,
              p.media_type, p.video_duration_seconds, p.video_width, p.video_height,
              p.image_moderation_status,
              p.image_moderation_label, p.image_moderation_safe, p.image_moderation_nsfw,
              p.image_moderation_violence, p.image_moderation_thresholds, p.image_moderation_appealed_at,
              p.video_moderation_status, p.video_moderation_label, p.video_moderation_safe,
              p.video_moderation_nsfw, p.video_moderation_violence, p.video_moderation_thresholds,
              p.created_at, p.edited_at, p.ai_label, p.ai_confidence,
              p.ai_status, p.likes_count, p.comments_count, p.shares_count,
              u.full_name, u.username, u.avatar_url, u.is_verified
       FROM posts p JOIN users u ON u.id = p.author_id
       WHERE p.id = $1 AND p.image_moderation_status IN ('safe', 'sensitive') OR p.id = $1 AND p.video_moderation_status IN ('safe', 'sensitive')`,
      [id]
    );
    const post = result.rows[0];
    if (post?.ai_status === 'approved') realtimeService.broadcast({ type: 'POST_CREATED', post: mapPostToResponse(post) });
    return;
  }
  const result = await pool.query(
    `SELECT c.id, c.post_id, c.author_id, c.content, c.image_url, c.image_label,
            c.image_moderation_status, c.image_moderation_safe, c.image_moderation_nsfw,
            c.image_moderation_violence, c.image_moderation_thresholds,
            c.image_moderation_appealed_at, c.is_hidden,
            c.ai_label, c.ai_confidence, c.created_at,
            u.full_name, u.username, u.avatar_url, u.is_verified
     FROM comments c JOIN users u ON u.id = c.author_id
     WHERE c.id = $1 AND c.image_moderation_status IN ('safe', 'sensitive')`,
    [id]
  );
  const row = result.rows[0];
  if (!row || row.is_hidden) return;
  const postResult = await pool.query(`SELECT id, ai_status FROM posts WHERE id = $1`, [row.post_id]);
  if (postResult.rows[0]?.ai_status !== 'approved') return;
  realtimeService.broadcast({
    type: 'COMMENT_CREATED',
    postId: String(row.post_id),
    comment: {
      id: String(row.id),
      author: { id: row.author_id, name: row.full_name, username: row.username, avatar: row.avatar_url, isVerified: Boolean(row.is_verified) },
      content: row.content,
      image: row.image_url || null,
      imageModeration: row.image_moderation_status ? {
        status: row.image_moderation_status,
        scores: { safe: row.image_moderation_safe, nsfw: row.image_moderation_nsfw, violence: row.image_moderation_violence },
        thresholds: row.image_moderation_thresholds || null,
        appealedAt: row.image_moderation_appealed_at || null,
      } : null,
      image_label: row.image_label,
      is_hidden: false,
      isHidden: false,
      is_soft_hidden: false,
      isSoftHidden: false,
      ai_label: row.ai_label || 'Normal',
      aiLabel: row.ai_label || 'Normal',
      ai_confidence: Number(row.ai_confidence ?? 0.99),
      time: row.created_at,
      createdAt: row.created_at,
    },
  });
}

export async function listReviewQueue(pool, status, query = {}, withPreviousDecision = false) {
  const type = listTypes.has(query.type) ? query.type : 'all';
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const offset = (page - 1) * limit;
  const fetchCount = offset + limit + 1;
  const previousSelect = withPreviousDecision
    ? `COALESCE((SELECT jsonb_build_object('label', l.predicted_label, 'reviewerName', reviewer.full_name, 'reviewedAt', l.created_at)
                  FROM moderation_logs l LEFT JOIN users reviewer ON reviewer.id = l.user_id
                  WHERE l.content_type = item.content_type AND l.content_id = item.content_id AND l.image_review_stage = 'first'
                  ORDER BY l.created_at DESC LIMIT 1),
                 jsonb_build_object('label', 'Violence',
                                    'reviewerName', previous_reviewer.full_name,
                                    'reviewedAt', item.image_moderation_reviewed_at)) AS previous_decision`
    : 'NULL::jsonb AS previous_decision';
  const reviewerJoin = withPreviousDecision
    ? 'LEFT JOIN users previous_reviewer ON previous_reviewer.id = item.image_moderation_reviewed_by'
    : '';
  const selectFrom = (source) =>
    `SELECT item.content_id AS id, item.content_type, item.author_id,
            item.author_name, item.content, item.image_url,
            item.media_type, item.video_url, item.video_thumbnail_url, item.video_duration_seconds,
            item.image_moderation_status AS status, item.image_moderation_label AS model_label,
            item.image_moderation_safe AS safe, item.image_moderation_nsfw AS nsfw,
            item.image_moderation_violence AS violence, item.image_moderation_thresholds AS thresholds,
            item.created_at, item.image_moderation_appealed_at AS appealed_at,
            ${previousSelect}
     FROM ${source} item
     ${reviewerJoin}
     WHERE item.image_moderation_status = $1
       AND ($2 = 'all' OR item.content_type = $2)
       AND item.image_url IS NOT NULL AND BTRIM(item.image_url) <> ''
     ORDER BY item.created_at ASC, item.content_id ASC
     LIMIT $3`;
  let result;
  try {
    result = await pool.query(selectFrom('moderation_content_read_model'), [status, type, fetchCount]);
  } catch (error) {
    // Keep moderation usable while a database is between the legacy view and
    // migration 026. The fallback reads the canonical base tables directly,
    // so a missing media_type column on the old view cannot take the queue down.
    if (!['42P01', '42703'].includes(error.code)) throw error;
    const legacySource = `(
       SELECT 'post'::TEXT AS content_type, p.id::BIGINT AS content_id, NULL::BIGINT AS parent_post_id,
              p.author_id, u.full_name AS author_name, p.content, COALESCE(p.image_url, p.video_thumbnail_url, p.video_url) AS image_url,
              p.media_type AS media_type, p.video_url AS video_url,
              p.video_thumbnail_url AS video_thumbnail_url, p.video_duration_seconds AS video_duration_seconds,
              COALESCE(p.image_moderation_status, p.video_moderation_status) AS image_moderation_status,
              COALESCE(p.image_moderation_label, p.video_moderation_label) AS image_moderation_label,
              COALESCE(p.image_moderation_safe, p.video_moderation_safe) AS image_moderation_safe,
              COALESCE(p.image_moderation_nsfw, p.video_moderation_nsfw) AS image_moderation_nsfw,
              COALESCE(p.image_moderation_violence, p.video_moderation_violence) AS image_moderation_violence,
              COALESCE(p.image_moderation_thresholds, p.video_moderation_thresholds) AS image_moderation_thresholds,
              p.image_moderation_appealed_at AS image_moderation_appealed_at,
              p.image_moderation_reviewed_by AS image_moderation_reviewed_by,
              p.image_moderation_reviewed_at AS image_moderation_reviewed_at,
              p.ai_label AS ai_label, p.ai_confidence AS ai_confidence, p.ai_status AS ai_status,
              (p.ai_status = 'hidden') AS is_hidden, p.created_at AS created_at
      FROM posts p JOIN users u ON u.id = p.author_id
      UNION ALL
       SELECT 'comment'::TEXT AS content_type, c.id::BIGINT AS content_id, c.post_id AS parent_post_id,
              c.author_id, u.full_name AS author_name, c.content, c.image_url,
              NULL::VARCHAR(20) AS media_type, NULL::TEXT AS video_url, NULL::TEXT AS video_thumbnail_url, NULL::NUMERIC(10, 3) AS video_duration_seconds,
              c.image_moderation_status AS image_moderation_status, c.image_moderation_label AS image_moderation_label,
              c.image_moderation_safe AS image_moderation_safe, c.image_moderation_nsfw AS image_moderation_nsfw,
              c.image_moderation_violence AS image_moderation_violence, c.image_moderation_thresholds AS image_moderation_thresholds,
              c.image_moderation_appealed_at AS image_moderation_appealed_at,
              c.image_moderation_reviewed_by AS image_moderation_reviewed_by,
              c.image_moderation_reviewed_at AS image_moderation_reviewed_at,
              c.ai_label AS ai_label, c.ai_confidence AS ai_confidence, c.ai_status AS ai_status,
              c.is_hidden AS is_hidden, c.created_at AS created_at
      FROM comments c JOIN users u ON u.id = c.author_id
       UNION ALL
       SELECT 'story'::TEXT AS content_type, s.id::BIGINT AS content_id, NULL::BIGINT AS parent_post_id,
              s.author_id, u.full_name AS author_name, COALESCE(s.text_content, '[Tin đa phương tiện]') AS content,
              COALESCE(s.media_thumbnail_url, s.media_url) AS image_url,
              s.story_type::VARCHAR(20) AS media_type,
              CASE WHEN s.story_type = 'video' THEN s.media_url ELSE NULL END::TEXT AS video_url,
              s.media_thumbnail_url::TEXT AS video_thumbnail_url,
              s.media_duration_seconds::NUMERIC(10, 3) AS video_duration_seconds,
              COALESCE(s.media_moderation_status, s.media_processing_status)::VARCHAR(20) AS image_moderation_status,
              s.media_moderation_label::VARCHAR(20) AS image_moderation_label,
              s.media_moderation_safe AS image_moderation_safe, s.media_moderation_nsfw AS image_moderation_nsfw,
              s.media_moderation_violence AS image_moderation_violence, s.media_moderation_thresholds AS image_moderation_thresholds,
              s.media_moderation_appealed_at AS image_moderation_appealed_at,
              s.media_moderation_reviewed_by AS image_moderation_reviewed_by,
              s.media_moderation_reviewed_at AS image_moderation_reviewed_at,
              s.ai_label AS ai_label, s.ai_confidence AS ai_confidence, s.ai_status AS ai_status,
              (s.ai_status = 'hidden' OR s.is_deleted = TRUE) AS is_hidden, s.created_at AS created_at
       FROM stories s JOIN users u ON u.id = s.author_id
    )`;
    result = await pool.query(selectFrom(legacySource), [status, type, fetchCount]);
  }
  const rows = result.rows;
  const pageRows = rows.slice(offset, offset + limit);
  return {
    data: pageRows.map((row) => ({
      id: String(row.id),
      type: row.content_type,
      content_type: row.content_type,
      author: { id: row.author_id, name: row.author_name },
      text: row.content,
      content: row.content,
      imageUrls: row.image_url ? [row.image_url] : [],
      imageUrl: row.image_url,
      image_url: row.image_url,
      mediaType: row.media_type || (row.video_url ? 'video' : 'image'),
      videoUrl: row.video_url || null,
      videoThumbnailUrl: row.video_thumbnail_url || null,
      videoDurationSeconds: row.video_duration_seconds == null ? null : Number(row.video_duration_seconds),
      modelLabel: row.model_label,
      modelScores: { safe: row.safe, nsfw: row.nsfw, violence: row.violence },
      thresholds: row.thresholds,
      createdAt: row.created_at,
      status: row.status,
      previousDecision: row.previous_decision,
      appealedAt: row.appealed_at,
    })),
    pagination: { page, limit, hasMore: rows.length > offset + limit },
  };
}
