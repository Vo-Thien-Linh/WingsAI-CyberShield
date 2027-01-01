import { extractHashtags } from '../../../../backend/src/utils/hashtag.js';
import { buildPostVisibilityPredicate } from '../../../../backend/src/repositories/postVisibility.js';

let savedPostsTableEnsured = false;
async function ensureSavedPostsTable(pool) {
  if (savedPostsTableEnsured || !pool || typeof pool.query !== 'function') return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS saved_posts (
        id BIGSERIAL PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT unique_user_saved_post UNIQUE (user_id, post_id)
      );
      CREATE INDEX IF NOT EXISTS idx_saved_posts_user_id ON saved_posts(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_saved_posts_post_id ON saved_posts(post_id);
    `);
    savedPostsTableEnsured = true;
  } catch (err) {
    // silently continue
  }
}

let postPinColumnsEnsured = false;
const imageAttachmentColumns = new WeakMap();
const postComposerColumns = new WeakMap();
const commentComposerColumns = new WeakMap();
const postGroup2Schema = new WeakMap();
const postIdempotencySchema = new WeakMap();
async function ensurePostIdempotencyTable(pool) {
  if (!pool || typeof pool.query !== 'function') return;
  if (!postIdempotencySchema.has(pool)) {
    const pending = (async () => {
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS post_idempotency_keys (
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            idempotency_key VARCHAR(128) NOT NULL,
            post_id BIGINT REFERENCES posts(id) ON DELETE SET NULL,
            response_payload JSONB NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id, idempotency_key)
          );
        `);
      } catch {
        // Mocked pool or table already exists
      }
    })();
    postIdempotencySchema.set(pool, pending);
    pending.catch(() => postIdempotencySchema.delete(pool));
  }
  return postIdempotencySchema.get(pool);
}
async function ensurePostGroup2Schema(pool) {
  if (!pool || typeof pool.query !== 'function') return;
  if (!postGroup2Schema.has(pool)) {
    const pending = (async () => {
      try {
        await pool.query(`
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
          CREATE TABLE IF NOT EXISTS comment_edit_history (
            id BIGSERIAL PRIMARY KEY,
            comment_id BIGINT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
            post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
            editor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            previous_content TEXT NOT NULL,
            version_number INT NOT NULL DEFAULT 1,
            edited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);
      } catch {
        // Mocked pool or tables already exist
      }
    })();
    postGroup2Schema.set(pool, pending);
    pending.catch(() => postGroup2Schema.delete(pool));
  }
  return postGroup2Schema.get(pool);
}
async function ensureCommentComposerColumns(pool) {
  if (!pool || typeof pool.query !== 'function') return;
  if (!commentComposerColumns.has(pool)) {
    const pending = (async () => {
      try {
        await pool.query(`
          ALTER TABLE comments ADD COLUMN IF NOT EXISTS mentions JSONB DEFAULT NULL;
          ALTER TABLE comments ADD COLUMN IF NOT EXISTS link_preview JSONB DEFAULT NULL;
        `);
      } catch {
        // Mocked pool or columns already present
      }
    })();
    commentComposerColumns.set(pool, pending);
    pending.catch(() => commentComposerColumns.delete(pool));
  }
  return commentComposerColumns.get(pool);
}
async function ensurePostComposerColumns(pool) {
  if (!pool || typeof pool.query !== 'function') return;
  if (!postComposerColumns.has(pool)) {
    const pending = (async () => {
      try {
        await pool.query(`
          ALTER TABLE posts ADD COLUMN IF NOT EXISTS feeling VARCHAR(100) DEFAULT NULL;
          ALTER TABLE posts ADD COLUMN IF NOT EXISTS location VARCHAR(150) DEFAULT NULL;
          ALTER TABLE posts ADD COLUMN IF NOT EXISTS mentions JSONB DEFAULT NULL;
          ALTER TABLE posts ADD COLUMN IF NOT EXISTS poll JSONB DEFAULT NULL;
          ALTER TABLE posts ADD COLUMN IF NOT EXISTS link_preview JSONB DEFAULT NULL;
          ALTER TABLE posts ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ DEFAULT NULL;
          ALTER TABLE posts ADD COLUMN IF NOT EXISTS publish_status VARCHAR(20) NOT NULL DEFAULT 'published';
        `);
      } catch {
        // Mocked pool or columns already present
      }
    })();
    postComposerColumns.set(pool, pending);
    pending.catch(() => postComposerColumns.delete(pool));
  }
  return postComposerColumns.get(pool);
}
async function ensureImageAttachmentColumn(pool) {
  if (!imageAttachmentColumns.has(pool)) {
    const pending = (async () => {
      const result = await pool.query("SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'posts' AND column_name = 'image_attachments'");
      if (!result.rows.length) {
        await pool.query('ALTER TABLE posts ADD COLUMN IF NOT EXISTS image_attachments JSONB DEFAULT NULL');
      }
    })();
    imageAttachmentColumns.set(pool, pending);
    pending.catch(() => imageAttachmentColumns.delete(pool));
  }
  return imageAttachmentColumns.get(pool);
}
async function ensurePostPinColumns(pool) {
  if (postPinColumnsEnsured || !pool || typeof pool.query !== 'function') return;
  postPinColumnsEnsured = true;
  try {
    await pool.query(`
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ DEFAULT NULL;
    `);
  } catch {
    // Column already exists or mocked pool in tests
  }
}

export const postSelect = `
  SELECT
    p.id,
    p.author_id,
    p.content,
    p.image_url,
    to_jsonb(p)->'image_attachments' AS image_attachments,
    p.media_type,
    p.video_url,
    p.video_thumbnail_url,
    p.video_duration_seconds,
    p.video_width,
    p.video_height,
    p.video_processing_status,
    p.video_moderation_status,
    p.video_moderation_label,
    p.video_moderation_safe,
    p.video_moderation_nsfw,
    p.video_moderation_violence,
    p.video_moderation_thresholds,
    p.video_moderation_summary,
    p.image_moderation_status,
    p.image_moderation_label,
    p.image_moderation_safe,
    p.image_moderation_nsfw,
    p.image_moderation_violence,
    p.image_moderation_thresholds,
    p.image_moderation_appealed_at,
    p.privacy,
    p.ai_label,
    p.ai_confidence,
    p.ai_status,
    p.likes_count,
    p.comments_count,
    p.shares_count,
    p.created_at,
    p.updated_at,
    p.edited_at,
    p.original_post_id,
    p.is_pinned,
    p.pinned_at,
    to_jsonb(p)->'feeling' AS feeling,
    to_jsonb(p)->'location' AS location,
    to_jsonb(p)->'mentions' AS mentions,
    to_jsonb(p)->'poll' AS poll,
    to_jsonb(p)->'link_preview' AS link_preview,
    to_jsonb(p)->'scheduled_at' AS scheduled_at,
    to_jsonb(p)->'publish_status' AS publish_status,
    to_jsonb(p)->'comment_permission' AS comment_permission,
    to_jsonb(p)->'image_alt_texts' AS image_alt_texts,
    u.username,
    u.full_name,
    u.avatar_url,
    u.is_verified,
    u.trust_score AS author_trust_score
  FROM posts p
  JOIN users u ON u.id = p.author_id
`;

const emptyReactionCounts = () => ({
  like: 0,
  love: 0,
  haha: 0,
  wow: 0,
  sad: 0,
  angry: 0,
});

async function fetchCommentReactionMaps(pool, commentRows = [], viewerId = null) {
  const commentIds = commentRows.map((c) => Number(c.id)).filter((id) => Number.isInteger(id) && id > 0);
  const countsByComment = new Map();
  const myReactionByComment = new Map();
  if (commentIds.length === 0) return { countsByComment, myReactionByComment };

  try {
    const countRes = await pool.query(
      `SELECT comment_id, reaction_type, COUNT(*)::int AS count
       FROM comment_reactions
       WHERE comment_id = ANY($1::bigint[])
       GROUP BY comment_id, reaction_type`,
      [commentIds]
    );
    for (const row of countRes?.rows || []) {
      const cid = Number(row.comment_id);
      if (!countsByComment.has(cid)) {
        countsByComment.set(cid, { counts: emptyReactionCounts(), total: 0 });
      }
      const bucket = countsByComment.get(cid);
      if (row.reaction_type in bucket.counts) {
        const cnt = Number(row.count || 0);
        bucket.counts[row.reaction_type] = cnt;
        bucket.total += cnt;
      }
    }

    if (viewerId) {
      const myRes = await pool.query(
        `SELECT comment_id, reaction_type
         FROM comment_reactions
         WHERE user_id = $1 AND comment_id = ANY($2::bigint[])`,
        [viewerId, commentIds]
      );
      for (const row of myRes?.rows || []) {
        myReactionByComment.set(Number(row.comment_id), row.reaction_type);
      }
    }
  } catch {
    // Fallback cleanly if comment_reactions table is absent in mocked unit tests
  }

  return { countsByComment, myReactionByComment };
}

function attachReactionAndCommentsData(
  posts,
  countRows = [],
  myReactionRows = [],
  commentRows = [],
  savedPostIds = new Set(),
  commentReactionMaps = null
) {
  const reactionDataByPost = new Map();
  const commentsByPost = new Map();

  for (const post of posts) {
    const pid = Number(post.id);
    reactionDataByPost.set(pid, {
      counts: emptyReactionCounts(),
      total: 0,
      myReaction: null,
    });
    commentsByPost.set(pid, []);
  }

  for (const row of countRows) {
    const postId = Number(row.post_id);
    const reactionData = reactionDataByPost.get(postId);
    if (!reactionData || !(row.reaction_type in reactionData.counts)) continue;

    const count = Number(row.count || 0);
    reactionData.counts[row.reaction_type] = count;
    reactionData.total += count;
  }

  for (const row of myReactionRows) {
    const reactionData = reactionDataByPost.get(Number(row.post_id));
    if (reactionData) {
      reactionData.myReaction = row.reaction_type;
    }
  }

  const countsByComment = commentReactionMaps?.countsByComment || new Map();
  const myReactionByComment = commentReactionMaps?.myReactionByComment || new Map();

  for (const c of commentRows) {
    const pid = Number(c.post_id);
    const cid = Number(c.id);
    const cReaction = countsByComment.get(cid);
    const reactionCounts = cReaction?.counts || emptyReactionCounts();
    const totalReactions = cReaction?.total || 0;
    const myReaction = myReactionByComment.get(cid) || null;
    if (commentsByPost.has(pid)) {
      commentsByPost.get(pid).push({
        id: String(c.id),
        parentId: c.parent_id ? String(c.parent_id) : null,
        parent_id: c.parent_id ? String(c.parent_id) : null,
        author: {
          id: c.author_id,
          name: c.full_name,
          username: c.username,
          avatar: c.avatar_url,
          isVerified: Boolean(c.is_verified),
          is_verified: Boolean(c.is_verified),
        },
        content: c.content,
        image: c.image_url || null,
        is_hidden: Boolean(c.is_hidden),
        isHidden: Boolean(c.is_hidden),
        is_soft_hidden: Boolean(c.is_soft_hidden),
        isSoftHidden: Boolean(c.is_soft_hidden),
        ai_label: c.ai_label || null,
        aiLabel: c.ai_label || null,
        ai_status: c.ai_status || 'approved',
        aiStatus: c.ai_status || 'approved',
        reactionCounts,
        totalReactions,
        myReaction,
        ...(Array.isArray(c.mentions) && c.mentions.length > 0 ? { mentions: c.mentions } : {}),
        ...(c.link_preview ? { linkPreview: c.link_preview } : {}),
        ...(c.edited_at ? { isEdited: true, editedAt: c.edited_at } : {}),
        imageModeration: c.image_moderation_status ? {
          status: c.image_moderation_status,
          scores: { safe: c.image_moderation_safe, nsfw: c.image_moderation_nsfw, violence: c.image_moderation_violence },
          thresholds: c.image_moderation_thresholds,
          appealedAt: c.image_moderation_appealed_at || null,
        } : null,
        created_at: c.created_at,
        time: 'Vừa xong',
      });
    }
  }

  return posts.map((post) => {
    const pid = Number(post.id);
    const reactionData = reactionDataByPost.get(pid);
    const postComments = commentsByPost.get(pid) || [];
    // Bình luận mới nhất lên đầu, bình luận Toxic (ẩn mềm) tự động đưa xuống cuối danh sách
    const sortedComments = [...postComments].sort((a, b) => {
      const aSoft = Boolean(a.is_soft_hidden || a.isSoftHidden);
      const bSoft = Boolean(b.is_soft_hidden || b.isSoftHidden);
      if (aSoft !== bSoft) return aSoft ? 1 : -1;
      const aTime = Date.parse(a.created_at || a.createdAt || 0) || 0;
      const bTime = Date.parse(b.created_at || b.createdAt || 0) || 0;
      if (bTime !== aTime) return bTime - aTime;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    });
    return {
      ...post,
      reaction_counts: reactionData?.counts || emptyReactionCounts(),
      total_reactions: reactionData?.total || 0,
      my_reaction: reactionData?.myReaction || null,
      is_saved: savedPostIds.has(pid) || Boolean(post.is_saved),
      comments: sortedComments,
    };
  });
}

async function runPostTransaction(pool, work) {
  if (typeof pool.connect !== 'function') return work(pool);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function replacePostHashtags(db, postId, content, { clearExisting = true } = {}) {
  const hashtags = extractHashtags(content);
  if (!clearExisting && hashtags.length === 0) return;
  await db.query('DELETE FROM post_hashtags WHERE post_id = $1', [postId]);
  for (const { tag, displayTag } of hashtags) {
    await db.query(
      `INSERT INTO post_hashtags (post_id, tag, display_tag)
       VALUES ($1, $2, $3)
       ON CONFLICT (post_id, tag) DO UPDATE SET display_tag = EXCLUDED.display_tag`,
      [postId, tag, displayTag]
    );
  }
}

export function createPostRepository({ pool }) {
  return {
    pool,
    async findAcceptedFriendIds(userId) {
      const result = await pool.query(
        `SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END AS user_id
         FROM friendships
         WHERE (requester_id = $1 OR addressee_id = $1) AND status = 'accepted'`,
        [userId]
      );
      return result.rows.map((row) => row.user_id);
    },
    async createPost({
      authorId,
      content,
      imageUrl,
      imageAttachments,
      imageModeration,
      privacy,
      mediaType = null,
      videoUrl = null,
      videoThumbnailUrl = null,
      videoDurationSeconds = null,
      videoWidth = null,
      videoHeight = null,
      videoProcessingStatus = null,
      videoModeration = null,
      aiLabel = 'Normal',
      aiConfidence = 1.0,
      aiStatus = 'approved',
      feeling = null,
      location = null,
      mentions = null,
      poll = null,
      linkPreview = null,
      scheduledAt = null,
      publishStatus = 'published',
      commentPermission = 'everyone',
      imageAltTexts = null,
    }) {
      const storedPrivacy = privacy ?? 'public';
      const hasComposerExtras = Boolean(
        feeling || location || (Array.isArray(mentions) && mentions.length > 0) || poll || linkPreview || scheduledAt || publishStatus === 'scheduled'
      );
      const hasGroup2Extras = Boolean(
        (commentPermission && commentPermission !== 'everyone') || (Array.isArray(imageAltTexts) && imageAltTexts.length > 0)
      );
      const imgScores = imageModeration?.scores || imageModeration?.images?.[0]?.scores || {};
      const safeScore = imgScores.safe ?? null;
      const nsfwScore = imgScores.nsfw ?? null;
      const violenceScore = imgScores.violence ?? null;
      const imgLabel = nsfwScore >= 0.7 || imageModeration?.decision === 'sensitive' ? 'NSFW'
                     : violenceScore >= 0.8 || imageModeration?.decision === 'rejected' ? 'Violence'
                     : 'Safe';
      const videoScores = videoModeration?.scores || videoModeration?.images?.[0]?.scores || {};

      if (imageAttachments?.length > 1) {
        await ensureImageAttachmentColumn(pool);
      }
      if (hasComposerExtras) {
        await ensurePostComposerColumns(pool);
      }
      if (hasGroup2Extras) {
        await ensurePostGroup2Schema(pool);
      }
      const result = await runPostTransaction(pool, async (db) => {
        const insertResult = await db.query(
          `INSERT INTO posts (author_id, content, image_url, media_type, video_url, video_thumbnail_url,
                            video_duration_seconds, video_width, video_height, video_processing_status,
                            video_moderation_status, video_moderation_label, video_moderation_safe,
                            video_moderation_nsfw, video_moderation_violence, video_moderation_thresholds,
                            video_moderation_summary, privacy, image_moderation_status,
                            image_moderation_label, image_moderation_safe, image_moderation_nsfw,
                            image_moderation_violence, image_moderation_thresholds,
                            ai_label, ai_confidence, ai_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
                 $19, $20, $21, $22, $23, $24, $25, $26, $27)
         RETURNING id`,
          [authorId, content, imageUrl, mediaType, videoUrl, videoThumbnailUrl,
            videoDurationSeconds, videoWidth, videoHeight, videoProcessingStatus,
            videoModeration?.decision || null, videoModeration?.label || null,
            videoScores.safe ?? null, videoScores.nsfw ?? null, videoScores.violence ?? null,
            videoModeration?.thresholds || null,
            videoModeration?.summary || null,
            storedPrivacy,
            imageModeration?.decision || null,
            imgLabel,
            safeScore,
            nsfwScore,
            violenceScore,
            imageModeration?.thresholds || null,
            aiLabel, aiConfidence, aiStatus]
        );
        if (imageAttachments?.length > 1) {
          await db.query('UPDATE posts SET image_attachments = $2::jsonb WHERE id = $1', [insertResult.rows[0].id, JSON.stringify(imageAttachments)]);
        }
        if (hasComposerExtras) {
          await db.query(
            `UPDATE posts
             SET feeling = $2,
                 location = $3,
                 mentions = $4::jsonb,
                 poll = $5::jsonb,
                 link_preview = $6::jsonb,
                 scheduled_at = $7::timestamptz,
                 publish_status = $8
             WHERE id = $1`,
            [
              insertResult.rows[0].id,
              feeling,
              location,
              Array.isArray(mentions) && mentions.length > 0 ? JSON.stringify(mentions) : null,
              poll ? JSON.stringify(poll) : null,
              linkPreview ? JSON.stringify(linkPreview) : null,
              scheduledAt || null,
              publishStatus || 'published',
            ]
          );
        }
        if (hasGroup2Extras) {
          await db.query(
            `UPDATE posts
             SET comment_permission = $2,
                 image_alt_texts = $3::jsonb
             WHERE id = $1`,
            [
              insertResult.rows[0].id,
              commentPermission || 'everyone',
              Array.isArray(imageAltTexts) && imageAltTexts.length > 0 ? JSON.stringify(imageAltTexts) : null,
            ]
          );
        }
        await replacePostHashtags(db, insertResult.rows[0].id, content, { clearExisting: false });
        return insertResult;
      });

      const inserted = result.rows[0];
      const post = await this.findById(inserted.id, authorId);
      if (post) return post;

      // Keep the create response usable if a visibility race hides the row
      // immediately after INSERT. The database row already exists, so return
      // the inserted values rather than turning a successful write into 500.
      return {
        id: String(inserted.id),
        author_id: authorId,
        content,
        image_url: imageUrl,
        image_attachments: imageAttachments || null,
        media_type: mediaType,
        video_url: videoUrl,
        video_thumbnail_url: videoThumbnailUrl,
        video_duration_seconds: videoDurationSeconds,
        video_width: videoWidth,
        video_height: videoHeight,
        video_processing_status: videoProcessingStatus,
        video_moderation_status: videoModeration?.decision || null,
        video_moderation_label: videoModeration?.label || null,
        video_moderation_safe: videoScores.safe ?? null,
        video_moderation_nsfw: videoScores.nsfw ?? null,
        video_moderation_violence: videoScores.violence ?? null,
        video_moderation_thresholds: videoModeration?.thresholds || null,
        video_moderation_summary: videoModeration?.summary || null,
        ...(privacy !== undefined ? { privacy: storedPrivacy } : {}),
        image_moderation_status: imageModeration?.decision || null,
        image_moderation_safe: imageModeration?.images?.[0]?.scores?.safe || null,
        image_moderation_nsfw: imageModeration?.images?.[0]?.scores?.nsfw || null,
        image_moderation_violence: imageModeration?.images?.[0]?.scores?.violence || null,
        image_moderation_thresholds: imageModeration?.thresholds || null,
        likes_count: 0,
        comments_count: 0,
        shares_count: 0,
        ai_status: aiStatus,
        ...(feeling ? { feeling } : {}),
        ...(location ? { location } : {}),
        ...(Array.isArray(mentions) && mentions.length > 0 ? { mentions } : {}),
        ...(poll ? { poll } : {}),
        ...(linkPreview ? { link_preview: linkPreview } : {}),
        ...(scheduledAt ? { scheduled_at: scheduledAt } : {}),
        ...(publishStatus === 'scheduled' ? { publish_status: 'scheduled' } : {}),
        ...(commentPermission && commentPermission !== 'everyone' ? { comment_permission: commentPermission } : {}),
        ...(Array.isArray(imageAltTexts) && imageAltTexts.length > 0 ? { image_alt_texts: imageAltTexts } : {}),
      };
    },

    async findById(postId, viewerId = null) {
      const cleanId = Number(String(postId).replace(/^post-/, ''));
      if (Number.isNaN(cleanId)) return null;

      const result = await pool.query(
        `${postSelect}
         WHERE p.id = $1
           AND ${buildPostVisibilityPredicate('$2')}`,
        [cleanId, viewerId]
      );

      if (!result.rows[0]) return null;

      const countResult = await pool.query(
        `SELECT post_id, reaction_type, COUNT(*)::int AS count
         FROM post_reactions
         WHERE post_id = $1
         GROUP BY post_id, reaction_type`,
        [cleanId]
      );

      const myReactionResult = viewerId
        ? await pool.query(
            `SELECT post_id, reaction_type
             FROM post_reactions
             WHERE user_id = $1 AND post_id = $2`,
            [viewerId, cleanId]
          )
        : { rows: [] };

      const commentResult = await pool.query(
        `SELECT c.id, c.post_id, c.parent_id, c.content, c.image_url, c.image_label,
                c.image_moderation_status, c.image_moderation_safe, c.image_moderation_nsfw,
                c.image_moderation_violence, c.image_moderation_thresholds, c.image_moderation_appealed_at, c.created_at,
                c.is_hidden, c.is_soft_hidden, c.ai_label, c.ai_status,
                to_jsonb(c)->'mentions' AS mentions,
                to_jsonb(c)->'link_preview' AS link_preview,
                to_jsonb(c)->'edited_at' AS edited_at,
                u.id AS author_id, u.full_name, u.username, u.avatar_url, u.is_verified
         FROM comments c
         JOIN users u ON u.id = c.author_id
           WHERE c.post_id = $1
             AND c.is_hidden = false
             AND (c.ai_status IS NULL OR c.ai_status != 'hidden')
             AND (c.image_moderation_status IS NULL OR c.image_moderation_status IN ('safe', 'sensitive')
                  OR (c.author_id = $2 AND c.image_moderation_status IN ('pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending')))
         ORDER BY c.created_at DESC, c.id DESC`,
        [cleanId, viewerId]
      );

      let isSaved = false;
      if (viewerId) {
        await ensureSavedPostsTable(pool);
        try {
          const savedResult = await pool.query(
            `SELECT 1 FROM saved_posts WHERE user_id = $1 AND post_id = $2`,
            [viewerId, cleanId]
          );
          isSaved = savedResult.rows.length > 0;
        } catch {}
      }

      const commentReactionMaps = await fetchCommentReactionMaps(pool, commentResult.rows, viewerId);

      const post = attachReactionAndCommentsData(
        result.rows,
        countResult.rows,
        myReactionResult.rows,
        commentResult.rows,
        isSaved ? new Set([cleanId]) : new Set(),
        commentReactionMaps
      )[0];

      // Nếu là bài chia sẻ, lấy thêm thông tin bài gốc
      if (post && post.original_post_id) {
        const originalResult = await pool.query(
          `SELECT p.id, p.content, p.image_url, to_jsonb(p)->'image_attachments' AS image_attachments, p.image_moderation_status, p.created_at, p.ai_status,
                  p.likes_count, p.comments_count, p.shares_count,
                  u.id AS author_id, u.full_name, u.username, u.avatar_url
           FROM posts p
           JOIN users u ON u.id = p.author_id
           WHERE p.id = $1 AND ${buildPostVisibilityPredicate('$2')}`,
          [post.original_post_id, viewerId]
        );
        post.original_post = originalResult.rows[0] || null;
      }

      return post;
    },

    async findByIdForOwnerAction(postId) {
      const cleanId = Number(String(postId).replace(/^post-/, ''));
      if (Number.isNaN(cleanId)) return null;

      const result = await pool.query(
        `${postSelect} WHERE p.id = $1`,
        [cleanId]
      );
      return result.rows[0] || null;
    },

    async updatePost({ postId, authorId, content, imageUrl, imageAttachments, imageModeration, aiStatus, aiLabel, aiConfidence }) {
      const moderationFields = imageModeration ? `,
         image_moderation_status = $5,
         image_moderation_label = $6,
         image_moderation_safe = $7,
         image_moderation_nsfw = $8,
         image_moderation_violence = $9,
         image_moderation_thresholds = $10` : '';

      const values = [
        postId,
        authorId,
        content,
        imageUrl,
      ];

      if (imageModeration) {
        values.push(
          imageModeration?.decision || null,
          imageModeration?.label || null,
          imageModeration?.scores?.safe ?? imageModeration?.images?.[0]?.scores?.safe ?? null,
          imageModeration?.scores?.nsfw ?? imageModeration?.images?.[0]?.scores?.nsfw ?? null,
          imageModeration?.scores?.violence ?? imageModeration?.images?.[0]?.scores?.violence ?? null,
          imageModeration?.thresholds || null
        );
      }

      let aiFields = '';
      if (aiStatus !== undefined || aiLabel !== undefined) {
        const nextIdx = values.length + 1;
        aiFields = `,
         ai_status = $${nextIdx},
         ai_label = $${nextIdx + 1},
         ai_confidence = $${nextIdx + 2}`;
        values.push(
          aiStatus || 'approved',
          aiLabel || 'Normal',
          aiConfidence !== undefined && aiConfidence !== null ? aiConfidence : 0.99
        );
      }

      const shouldAutoUnpin = aiStatus === 'hidden' || ['pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending', 'rejected_final'].includes(imageModeration?.decision);
      const pinResetFields = shouldAutoUnpin ? `, is_pinned = FALSE, pinned_at = NULL` : '';

      if (imageAttachments !== undefined) {
        await ensureImageAttachmentColumn(pool);
      }
      const result = await runPostTransaction(pool, async (db) => {
        const updateResult = await db.query(
          `UPDATE posts
         SET content = $3, image_url = $4${moderationFields}${aiFields}${pinResetFields}, edited_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND author_id = $2
           AND COALESCE(image_moderation_status, '') NOT IN ('pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending', 'rejected_final')
         RETURNING id`,
          values
        );
        if (updateResult.rows[0]) {
          if (imageAttachments !== undefined) {
            await db.query('UPDATE posts SET image_attachments = $2::jsonb WHERE id = $1', [postId, imageAttachments.length ? JSON.stringify(imageAttachments) : null]);
          }
          await replacePostHashtags(db, updateResult.rows[0].id, content);
        }
        return updateResult;
      });

      if (!result.rows[0]) {
        const error = new Error('Bài viết không tồn tại');
        error.statusCode = 404;
        throw error;
      }

      return this.findById(result.rows[0].id, authorId);
    },

    async updatePostPrivacy({ postId, authorId, privacy }) {
      const result = await pool.query(
        `UPDATE posts
         SET privacy = $3, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND author_id = $2
           AND COALESCE(image_moderation_status, '') NOT IN ('pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending', 'rejected_final')
         RETURNING id`,
        [postId, authorId, privacy]
      );
      if (!result.rows[0]) {
        const error = new Error('\u0042\u00e0i vi\u1ebft kh\u00f4ng t\u1ed3n t\u1ea1i');
        error.statusCode = 404;
        throw error;
      }
      return this.findById(result.rows[0].id, authorId);
    },

    async deletePost({ postId, authorId }) {
      const client = await pool.connect();

      try {
        await client.query('BEGIN');
        const result = await client.query(
          `DELETE FROM posts WHERE id = $1 AND (author_id = $2 OR $2 IS NULL)
             AND COALESCE(image_moderation_status, '') <> 'rejected_final' RETURNING id`,
          [postId, authorId]
        );

        if (!result.rows[0]) {
          const error = new Error('Bài viết không tồn tại');
          error.statusCode = 404;
          throw error;
        }

        await client.query('COMMIT');
        return { id: String(result.rows[0].id) };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },

    async findCommentById(commentId) {
      const cleanId = Number(String(commentId).replace(/^cmt-/, ''));
      if (!Number.isInteger(cleanId) || cleanId <= 0) return null;
      const result = await pool.query(
        `SELECT id, post_id, parent_id, author_id, content, image_url, is_hidden, ai_status, ai_label, image_moderation_status
         FROM comments
         WHERE id = $1`,
        [cleanId]
      );
      return result.rows[0] || null;
    },

    async updateComment({ postId, commentId, authorId, content, aiLabel = 'Normal', aiConfidence = 1.0, isHidden = false, isSoftHidden = false, aiStatus = 'approved' }) {
      const cleanPostId = Number(String(postId).replace(/^post-/, ''));
      const cleanCommentId = Number(String(commentId).replace(/^cmt-/, ''));
      if (!Number.isInteger(cleanPostId) || !Number.isInteger(cleanCommentId)) return null;

      const updated = await pool.query(
        `UPDATE comments
         SET content = $4,
             ai_label = $5,
             ai_confidence = $6,
             is_hidden = $7,
             is_soft_hidden = $8,
             ai_status = $9
         WHERE id = $1 AND post_id = $2 AND author_id = $3
         RETURNING id`,
        [cleanCommentId, cleanPostId, authorId, content || '', aiLabel, aiConfidence, Boolean(isHidden), Boolean(isSoftHidden), aiStatus]
      );
      if (!updated.rows[0]) return null;

      try {
        await ensurePostGroup2Schema(pool);
        await pool.query(`UPDATE comments SET edited_at = CURRENT_TIMESTAMP WHERE id = $1`, [cleanCommentId]);
      } catch {
        // Mocked pool fallback
      }

      const detail = await pool.query(
        `SELECT c.id, c.post_id, c.parent_id, c.content, c.image_url, c.image_label,
                c.image_moderation_status, c.image_moderation_safe, c.image_moderation_nsfw,
                c.image_moderation_violence, c.image_moderation_thresholds, c.image_moderation_appealed_at,
                c.created_at, c.is_hidden, c.is_soft_hidden, c.ai_label, c.ai_status,
                to_jsonb(c)->'mentions' AS mentions,
                to_jsonb(c)->'link_preview' AS link_preview,
                to_jsonb(c)->'edited_at' AS edited_at,
                u.id AS author_id, u.full_name, u.username, u.avatar_url, u.is_verified
         FROM comments c
         JOIN users u ON u.id = c.author_id
         WHERE c.id = $1`,
        [cleanCommentId]
      );
      return detail.rows[0] ? { ...detail.rows[0], edited_at: detail.rows[0].edited_at || new Date().toISOString() } : null;
    },

    async createComment({ postId, authorId, parentId = null, content, imageUrl = null, imageModeration = null, aiLabel = 'Normal', aiConfidence = 1.0, isHidden = false, isSoftHidden = false, aiStatus = 'approved', mentions = null, linkPreview = null }) {
      const imgScores = imageModeration?.scores || imageModeration?.images?.[0]?.scores || {};
      const safeScore = imgScores.safe ?? null;
      const nsfwScore = imgScores.nsfw ?? null;
      const violenceScore = imgScores.violence ?? null;
      const imgLabel = nsfwScore >= 0.7 || imageModeration?.decision === 'sensitive' ? 'NSFW'
                     : violenceScore >= 0.8 || imageModeration?.decision === 'rejected' ? 'Violence'
                     : 'Safe';
      let normalizedParentId = null;
      if (parentId !== null && parentId !== undefined && String(parentId).trim() !== '') {
        const parsedParent = Number(String(parentId).replace(/^cmt-/, ''));
        if (!Number.isInteger(parsedParent) || parsedParent <= 0) {
          const error = new Error('Bình luận cha không hợp lệ.');
          error.statusCode = 400;
          throw error;
        }
        normalizedParentId = parsedParent;
      }

      const res = await pool.query(
        `INSERT INTO comments (post_id, author_id, parent_id, content, image_url, image_label,
                              image_moderation_status, image_moderation_safe, image_moderation_nsfw,
                              image_moderation_violence, image_moderation_thresholds,
                              ai_label, ai_confidence, is_hidden, is_soft_hidden, ai_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         RETURNING id, post_id, parent_id, author_id, content, image_url, image_label,
                   image_moderation_status, image_moderation_safe, image_moderation_nsfw,
                   image_moderation_violence, image_moderation_thresholds,
                   ai_label, ai_confidence, is_hidden, is_soft_hidden, ai_status, created_at`,
        [postId, authorId, normalizedParentId, content || '', imageUrl, imgLabel, imageModeration?.decision || null,
          safeScore,
          nsfwScore,
          violenceScore,
          imageModeration?.thresholds || null,
          aiLabel, aiConfidence, Boolean(isHidden), Boolean(isSoftHidden), aiStatus]
      );

      const hasCommentExtras = (Array.isArray(mentions) && mentions.length > 0) || Boolean(linkPreview);
      if (hasCommentExtras && res.rows[0]?.id) {
        await ensureCommentComposerColumns(pool);
        try {
          await pool.query(
            `UPDATE comments
             SET mentions = $2::jsonb,
                 link_preview = $3::jsonb
             WHERE id = $1`,
            [
              res.rows[0].id,
              Array.isArray(mentions) && mentions.length > 0 ? JSON.stringify(mentions) : null,
              linkPreview ? JSON.stringify(linkPreview) : null,
            ]
          );
        } catch {
          // Mocked pool or pre-migration fallback
        }
      }

      if (!['pending_review', 'rejected_hold'].includes(imageModeration?.decision) && !isHidden) {
        await pool.query(`UPDATE posts SET comments_count = comments_count + 1 WHERE id = $1`, [postId]);
      }

      const detail = await pool.query(
        `SELECT c.id, c.post_id, c.parent_id, c.content, c.image_url, c.image_label,
                c.image_moderation_status, c.image_moderation_safe, c.image_moderation_nsfw,
                c.image_moderation_violence, c.image_moderation_thresholds, c.created_at,
                c.is_hidden, c.is_soft_hidden, c.ai_label, c.ai_status,
                to_jsonb(c)->'mentions' AS mentions,
                to_jsonb(c)->'link_preview' AS link_preview,
                to_jsonb(c)->'edited_at' AS edited_at,
                u.id AS author_id, u.full_name, u.username, u.avatar_url, u.is_verified
         FROM comments c
         JOIN users u ON u.id = c.author_id
         WHERE c.id = $1`,
        [res.rows[0].id]
      );
      const commentRow = detail.rows[0]
        ? {
            ...detail.rows[0],
            ...(Array.isArray(mentions) && mentions.length > 0 && !detail.rows[0].mentions ? { mentions } : {}),
            ...(linkPreview && !detail.rows[0].link_preview ? { link_preview: linkPreview } : {}),
          }
        : null;

      // Gửi thông báo cho chủ bài viết (nếu người bình luận không phải chính tác giả và không bị ẩn cứng)
      try {
        if (['pending_review', 'rejected_hold'].includes(imageModeration?.decision) || isHidden) {
          return commentRow;
        }
        const postRes = await pool.query(`SELECT author_id FROM posts WHERE id = $1`, [postId]);
        if (postRes.rows.length > 0) {
          const postAuthorId = postRes.rows[0].author_id;
          if (postAuthorId && postAuthorId !== authorId) {
            await pool.query(
              `INSERT INTO notifications (recipient_id, actor_id, type, content, target_post_id)
               VALUES ($1, $2, 'comment', $3, $4)`,
              [postAuthorId, authorId, 'đã bình luận về bài viết của bạn', postId]
            );
          }
        }
      } catch (notifErr) {
        console.error('Lỗi gửi thông báo bình luận:', notifErr.message);
      }

      return commentRow;
    },

    async findVisiblePosts({ viewerId }) {
      const params = [];
      let visibilityWhere = buildPostVisibilityPredicate();

      if (viewerId) {
        params.push(viewerId);
        visibilityWhere = buildPostVisibilityPredicate('$1');
      }

      const result = await pool.query(
        `${postSelect}
         WHERE ${visibilityWhere}
         ORDER BY p.created_at DESC`,
        params
      );

      if (result.rows.length === 0) {
        return [];
      }

      const postIds = result.rows.map((post) => post.id);

      const countResult = await pool.query(
        `SELECT post_id, reaction_type, COUNT(*)::int AS count
         FROM post_reactions
         WHERE post_id = ANY($1::bigint[])
         GROUP BY post_id, reaction_type`,
        [postIds]
      );

      const myReactionResult = viewerId
        ? await pool.query(
            `SELECT post_id, reaction_type
             FROM post_reactions
             WHERE user_id = $1 AND post_id = ANY($2::bigint[])`,
            [viewerId, postIds]
          )
        : { rows: [] };

      const commentsResult = await pool.query(
        `SELECT c.id, c.post_id, c.parent_id, c.content, c.image_url, c.image_label, c.created_at,
                c.image_moderation_status, c.image_moderation_safe, c.image_moderation_nsfw,
                c.image_moderation_violence, c.image_moderation_thresholds,
                c.image_moderation_appealed_at,
                c.is_hidden, c.is_soft_hidden, c.ai_label, c.ai_status,
                to_jsonb(c)->'mentions' AS mentions,
                to_jsonb(c)->'link_preview' AS link_preview,
                to_jsonb(c)->'edited_at' AS edited_at,
                u.id AS author_id, u.full_name, u.username, u.avatar_url, u.is_verified
         FROM comments c
         JOIN users u ON u.id = c.author_id
           WHERE c.post_id = ANY($1::bigint[])
             AND c.is_hidden = false
             AND (c.ai_status IS NULL OR c.ai_status != 'hidden')
             AND (c.image_moderation_status IS NULL OR c.image_moderation_status IN ('safe', 'sensitive')
                  OR (c.author_id = $2 AND c.image_moderation_status IN ('pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending')))
         ORDER BY c.created_at DESC, c.id DESC`,
        [postIds, viewerId]
      );

      let savedPostIds = new Set();
      if (viewerId) {
        await ensureSavedPostsTable(pool);
        try {
          const savedResult = await pool.query(
            `SELECT post_id FROM saved_posts WHERE user_id = $1 AND post_id = ANY($2::bigint[])`,
            [viewerId, postIds]
          );
          savedPostIds = new Set(savedResult.rows.map((r) => Number(r.post_id)));
        } catch {}
      }

      const commentReactionMaps = await fetchCommentReactionMaps(pool, commentsResult.rows, viewerId);
      const posts = attachReactionAndCommentsData(
        result.rows,
        countResult.rows,
        myReactionResult.rows,
        commentsResult.rows,
        savedPostIds,
        commentReactionMaps
      );

      // Lấy thông tin bài gốc cho các bài chia sẻ
      const originalPostIds = posts
        .filter((p) => p.original_post_id)
        .map((p) => p.original_post_id);

      if (originalPostIds.length > 0) {
        const originalPostsResult = await pool.query(
          `SELECT p.id, p.content, p.image_url, to_jsonb(p)->'image_attachments' AS image_attachments, p.image_moderation_status, p.created_at, p.ai_status,
                  p.likes_count, p.comments_count, p.shares_count,
                  u.id AS author_id, u.full_name, u.username, u.avatar_url
           FROM posts p
           JOIN users u ON u.id = p.author_id
           WHERE p.id = ANY($1::bigint[]) AND ${buildPostVisibilityPredicate('$2')}`,
          [originalPostIds, viewerId]
        );
        const originalPostMap = new Map(originalPostsResult.rows.map((op) => [Number(op.id), op]));
        return posts.map((p) => ({
          ...p,
          original_post: p.original_post_id ? (originalPostMap.get(Number(p.original_post_id)) || null) : null,
        }));
      }

      return posts;
    },

    async sharePost({ sharerId, originalPostId, content }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        // Tạo bài chia sẻ mới liên kết tới bài gốc
        const insertResult = await client.query(
          `INSERT INTO posts (author_id, content, original_post_id, privacy)
           VALUES ($1, $2, $3, 'public')
           RETURNING id`,
          [sharerId, content || '', originalPostId]
        );

        const newPostId = insertResult.rows[0].id;

        // Tăng shares_count của bài gốc
        await client.query(
          `UPDATE posts SET shares_count = shares_count + 1 WHERE id = $1`,
          [originalPostId]
        );

        // Gửi thông báo cho tác giả bài viết gốc nếu người chia sẻ không phải chính họ
        const origPostRes = await client.query(`SELECT author_id FROM posts WHERE id = $1`, [originalPostId]);
        if (origPostRes.rows.length > 0) {
          const originalAuthorId = origPostRes.rows[0].author_id;
          if (originalAuthorId && originalAuthorId !== sharerId) {
            await client.query(
              `INSERT INTO notifications (recipient_id, actor_id, type, content, target_post_id)
               VALUES ($1, $2, 'share', $3, $4)`,
              [originalAuthorId, sharerId, 'đã chia sẻ bài viết của bạn', originalPostId]
            );
          }
        }

        await client.query('COMMIT');
        return this.findById(newPostId);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },

    async toggleSavePost({ userId, postId }) {
      if (!userId) {
        const error = new Error('Bạn cần đăng nhập để lưu bài viết');
        error.statusCode = 401;
        throw error;
      }
      const cleanId = Number(String(postId).replace(/^post-/, ''));
      if (Number.isNaN(cleanId)) {
        const error = new Error('ID bài viết không hợp lệ');
        error.statusCode = 400;
        throw error;
      }

      await ensureSavedPostsTable(pool);

      const checkRes = await pool.query(
        `SELECT id FROM saved_posts WHERE user_id = $1 AND post_id = $2`,
        [userId, cleanId]
      );

      if (checkRes.rows.length > 0) {
        await pool.query(
          `DELETE FROM saved_posts WHERE user_id = $1 AND post_id = $2`,
          [userId, cleanId]
        );
        return { isSaved: false, postId: String(cleanId) };
      } else {
        await pool.query(
          `INSERT INTO saved_posts (user_id, post_id, created_at)
           VALUES ($1, $2, CURRENT_TIMESTAMP)
           ON CONFLICT (user_id, post_id) DO NOTHING`,
          [userId, cleanId]
        );
        return { isSaved: true, postId: String(cleanId) };
      }
    },

    async getSavedPosts({ userId }) {
      if (!userId) return [];
      await ensureSavedPostsTable(pool);

      const result = await pool.query(
        `${postSelect}
         JOIN saved_posts sp ON sp.post_id = p.id
         WHERE sp.user_id = $1
           AND p.ai_status != 'hidden'
           AND (p.image_moderation_status IS NULL OR p.image_moderation_status IN ('safe', 'sensitive') OR p.author_id = $1)
         ORDER BY sp.created_at DESC`,
        [userId]
      );

      if (result.rows.length === 0) return [];
      const postIds = result.rows.map((p) => p.id);

      const countResult = await pool.query(
        `SELECT post_id, reaction_type, COUNT(*)::int AS count
         FROM post_reactions
         WHERE post_id = ANY($1::bigint[])
         GROUP BY post_id, reaction_type`,
        [postIds]
      );

      const myReactionResult = await pool.query(
        `SELECT post_id, reaction_type
         FROM post_reactions
         WHERE user_id = $1 AND post_id = ANY($2::bigint[])`,
        [userId, postIds]
      );

      const commentsResult = await pool.query(
        `SELECT c.id, c.post_id, c.parent_id, c.content, c.image_url, c.image_label, c.created_at,
                c.image_moderation_status, c.image_moderation_safe, c.image_moderation_nsfw,
                c.image_moderation_violence, c.image_moderation_thresholds,
                c.image_moderation_appealed_at,
                c.is_hidden, c.is_soft_hidden, c.ai_label, c.ai_status,
                to_jsonb(c)->'mentions' AS mentions,
                to_jsonb(c)->'link_preview' AS link_preview,
                to_jsonb(c)->'edited_at' AS edited_at,
                u.id AS author_id, u.full_name, u.username, u.avatar_url, u.is_verified
         FROM comments c
         JOIN users u ON u.id = c.author_id
         WHERE c.post_id = ANY($1::bigint[])
           AND c.is_hidden = false
           AND (c.ai_status IS NULL OR c.ai_status != 'hidden')
           AND (c.image_moderation_status IS NULL OR c.image_moderation_status IN ('safe', 'sensitive')
                OR (c.author_id = $2 AND c.image_moderation_status IN ('pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending')))
         ORDER BY c.created_at DESC, c.id DESC`,
        [postIds, userId]
      );

      const commentReactionMaps = await fetchCommentReactionMaps(pool, commentsResult.rows, userId);
      const savedSet = new Set(postIds.map(Number));
      const posts = attachReactionAndCommentsData(
        result.rows,
        countResult.rows,
        myReactionResult.rows,
        commentsResult.rows,
        savedSet,
        commentReactionMaps
      );

      const originalPostIds = posts
        .filter((p) => p.original_post_id)
        .map((p) => p.original_post_id);

      if (originalPostIds.length > 0) {
        const originalPostsResult = await pool.query(
          `SELECT p.id, p.content, p.image_url, to_jsonb(p)->'image_attachments' AS image_attachments, p.image_moderation_status, p.created_at, p.ai_status,
                  p.likes_count, p.comments_count, p.shares_count,
                  u.id AS author_id, u.full_name, u.username, u.avatar_url
           FROM posts p
           JOIN users u ON u.id = p.author_id
           WHERE p.id = ANY($1::bigint[]) AND p.ai_status = 'approved'
             AND (p.image_moderation_status IS NULL OR p.image_moderation_status IN ('safe', 'sensitive'))`,
          [originalPostIds]
        );
        const originalPostMap = new Map(originalPostsResult.rows.map((op) => [Number(op.id), op]));
        return posts.map((p) => ({
          ...p,
          original_post: p.original_post_id ? (originalPostMap.get(Number(p.original_post_id)) || null) : null,
        }));
      }

      return posts;
    },

    async setPostPinned({ postId, authorId, isPinned }) {
      const cleanId = Number(String(postId).replace(/^post-/, ''));
      if (Number.isNaN(cleanId) || cleanId <= 0) {
        const error = new Error('ID bài viết không hợp lệ');
        error.statusCode = 400;
        throw error;
      }

      await ensurePostPinColumns(pool);

      const pinnedVal = Boolean(isPinned);
      const result = await pool.query(
        `UPDATE posts
         SET is_pinned = $3::boolean,
             pinned_at = CASE WHEN $3::boolean = TRUE THEN CURRENT_TIMESTAMP ELSE NULL END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
           AND author_id = $2
           AND (
             $3::boolean = FALSE
             OR (
               COALESCE(ai_status, 'approved') != 'hidden'
               AND COALESCE(image_moderation_status, '') NOT IN ('pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending', 'rejected_final')
             )
           )
         RETURNING id, is_pinned, pinned_at`,
        [cleanId, authorId, pinnedVal]
      );

      if (!result.rows[0]) {
        return null;
      }

      if (pinnedVal) {
        await pool.query(
          `UPDATE posts
           SET is_pinned = FALSE,
               pinned_at = NULL,
               updated_at = CURRENT_TIMESTAMP
           WHERE id IN (
             SELECT id
             FROM posts
             WHERE author_id = $1 AND is_pinned = TRUE
             ORDER BY pinned_at DESC NULLS LAST, id DESC
             OFFSET 3
           )`,
          [authorId]
        );
      }

      return this.findById(result.rows[0].id, authorId);
    },

    async resolveMentionedUsers(usernames = []) {
      if (!pool || typeof pool.query !== 'function' || !Array.isArray(usernames) || usernames.length === 0) {
        return [];
      }
      const lower = usernames.map((u) => String(u).toLowerCase()).filter(Boolean);
      if (lower.length === 0) return [];
      try {
        const res = await pool.query(
          `SELECT id, username, full_name
           FROM users
           WHERE LOWER(username) = ANY($1::text[])
             AND COALESCE(status, 'active') != 'banned'`,
          [lower]
        );
        return (res.rows || []).map((row) => ({
          userId: String(row.id),
          username: row.username,
          fullName: row.full_name || row.username,
        }));
      } catch {
        return [];
      }
    },

    async updatePostPoll({ postId, poll }) {
      const cleanId = Number(String(postId).replace(/^post-/, ''));
      if (Number.isNaN(cleanId)) return null;
      await ensurePostComposerColumns(pool);
      const res = await pool.query(
        `UPDATE posts
         SET poll = $2::jsonb, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING id, to_jsonb(posts)->'poll' AS poll`,
        [cleanId, JSON.stringify(poll)]
      );
      return res.rows[0] || null;
    },

    async publishDueScheduledPosts() {
      if (!pool || typeof pool.query !== 'function') return 0;
      try {
        const res = await pool.query(
          `UPDATE posts
           SET publish_status = 'published',
               created_at = COALESCE(scheduled_at, created_at),
               updated_at = CURRENT_TIMESTAMP
           WHERE publish_status = 'scheduled'
             AND scheduled_at IS NOT NULL
             AND scheduled_at <= CURRENT_TIMESTAMP`
        );
        return res?.rowCount || 0;
      } catch {
        return 0;
      }
    },

    async updatePostCommentPermission({ postId, authorId, commentPermission }) {
      const cleanId = Number(String(postId).replace(/^post-/, ''));
      if (Number.isNaN(cleanId)) return null;
      await ensurePostGroup2Schema(pool);
      const res = await pool.query(
        `UPDATE posts
         SET comment_permission = $3, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND author_id = $2
         RETURNING id`,
        [cleanId, authorId, commentPermission]
      );
      if (!res.rows[0]) return null;
      return this.findById(res.rows[0].id, authorId);
    },

    async recordPostEditHistory({ postId, editorId, previousContent, previousImageUrl = null, previousImageAttachments = null, previousPrivacy = null }) {
      const cleanId = Number(String(postId).replace(/^post-/, ''));
      if (!pool || typeof pool.query !== 'function' || Number.isNaN(cleanId)) return null;
      await ensurePostGroup2Schema(pool);
      try {
        const countRes = await pool.query(
          `SELECT COALESCE(MAX(version_number), 0)::int AS max_ver FROM post_edit_history WHERE post_id = $1`,
          [cleanId]
        );
        const nextVersion = Number(countRes.rows?.[0]?.max_ver || 0) + 1;
        const res = await pool.query(
          `INSERT INTO post_edit_history (post_id, editor_id, previous_content, previous_image_url, previous_image_attachments, previous_privacy, version_number)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
           RETURNING id, post_id, editor_id, previous_content, previous_image_url, previous_image_attachments, previous_privacy, version_number, edited_at`,
          [
            cleanId,
            editorId,
            String(previousContent ?? ''),
            previousImageUrl || null,
            Array.isArray(previousImageAttachments) && previousImageAttachments.length > 0 ? JSON.stringify(previousImageAttachments) : null,
            previousPrivacy || null,
            nextVersion,
          ]
        );
        return res.rows?.[0] || null;
      } catch {
        return null;
      }
    },

    async findPostEditHistory(postId) {
      const cleanId = Number(String(postId).replace(/^post-/, ''));
      if (!pool || typeof pool.query !== 'function' || Number.isNaN(cleanId)) return [];
      await ensurePostGroup2Schema(pool);
      try {
        const res = await pool.query(
          `SELECT h.id, h.post_id, h.editor_id, h.previous_content, h.previous_image_url,
                  h.previous_image_attachments, h.previous_privacy, h.version_number, h.edited_at,
                  u.full_name AS editor_name, u.username AS editor_username
           FROM post_edit_history h
           LEFT JOIN users u ON u.id = h.editor_id
           WHERE h.post_id = $1
           ORDER BY h.version_number DESC, h.edited_at DESC`,
          [cleanId]
        );
        return res.rows || [];
      } catch {
        return [];
      }
    },

    async recordCommentEditHistory({ commentId, postId, editorId, previousContent }) {
      const cleanCommentId = Number(String(commentId).replace(/^cmt-/, ''));
      const cleanPostId = Number(String(postId).replace(/^post-/, ''));
      if (!pool || typeof pool.query !== 'function' || Number.isNaN(cleanCommentId) || Number.isNaN(cleanPostId)) return null;
      await ensurePostGroup2Schema(pool);
      try {
        const countRes = await pool.query(
          `SELECT COALESCE(MAX(version_number), 0)::int AS max_ver FROM comment_edit_history WHERE comment_id = $1`,
          [cleanCommentId]
        );
        const nextVersion = Number(countRes.rows?.[0]?.max_ver || 0) + 1;
        const res = await pool.query(
          `INSERT INTO comment_edit_history (comment_id, post_id, editor_id, previous_content, version_number)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, comment_id, post_id, editor_id, previous_content, version_number, edited_at`,
          [cleanCommentId, cleanPostId, editorId, String(previousContent ?? ''), nextVersion]
        );
        return res.rows?.[0] || null;
      } catch {
        return null;
      }
    },

    async findCommentEditHistory(commentId) {
      const cleanCommentId = Number(String(commentId).replace(/^cmt-/, ''));
      if (!pool || typeof pool.query !== 'function' || Number.isNaN(cleanCommentId)) return [];
      await ensurePostGroup2Schema(pool);
      try {
        const res = await pool.query(
          `SELECT h.id, h.comment_id, h.post_id, h.editor_id, h.previous_content, h.version_number, h.edited_at,
                  u.full_name AS editor_name, u.username AS editor_username
           FROM comment_edit_history h
           LEFT JOIN users u ON u.id = h.editor_id
           WHERE h.comment_id = $1
           ORDER BY h.version_number DESC, h.edited_at DESC`,
          [cleanCommentId]
        );
        return res.rows || [];
      } catch {
        return [];
      }
    },

    async countRelatedReports({ targetType, targetId }) {
      const cleanId = Number(String(targetId).replace(/\D/g, ''));
      if (!pool || typeof pool.query !== 'function' || !cleanId) return 0;
      try {
        const res = await pool.query(
          `SELECT COUNT(*)::int AS total
           FROM reports
           WHERE target_type = $1 AND target_id = $2`,
          [String(targetType), cleanId]
        );
        return Number(res.rows?.[0]?.total || 0);
      } catch {
        return 0;
      }
    },

    async findIdempotencyRecord({ userId, key }) {
      if (!pool || typeof pool.query !== 'function' || !userId || !key) return null;
      await ensurePostIdempotencyTable(pool);
      try {
        const res = await pool.query(
          `SELECT response_payload, created_at
           FROM post_idempotency_keys
           WHERE user_id = $1 AND idempotency_key = $2
             AND created_at >= CURRENT_TIMESTAMP - INTERVAL '10 minutes'`,
          [userId, key]
        );
        return res.rows?.[0]?.response_payload || null;
      } catch {
        return null;
      }
    },

    async saveIdempotencyRecord({ userId, key, postId = null, responsePayload }) {
      if (!pool || typeof pool.query !== 'function' || !userId || !key || !responsePayload) return false;
      await ensurePostIdempotencyTable(pool);
      try {
        const cleanPostId = postId ? (Number(String(postId).replace(/\D/g, '')) || null) : null;
        await pool.query(
          `INSERT INTO post_idempotency_keys (user_id, idempotency_key, post_id, response_payload)
           VALUES ($1, $2, $3, $4::jsonb)
           ON CONFLICT (user_id, idempotency_key) DO NOTHING`,
          [userId, key, cleanPostId, JSON.stringify(responsePayload)]
        );
        return true;
      } catch {
        return false;
      }
    },
  };
}
