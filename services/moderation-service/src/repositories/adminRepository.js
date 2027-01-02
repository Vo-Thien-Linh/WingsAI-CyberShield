import { reportsStore, appealsStore, aiOverrideLogsStore } from '../../../../backend/src/repositories/memoryStore.js';

// Exclude the original demo fixture on databases initialized with the old seed.
const excludeDemoOverride = `NOT (o.id = 1 AND o.admin_id IS NOT DISTINCT FROM 'a0000000-0000-0000-0000-000000000099'::uuid
  AND o.content_type = 'comment' AND o.content_id = 2
  AND o.raw_text = 'Thằng bạn thân chí cốt của tôi điên thật rồi, dám bỏ việc lương cao để khởi nghiệp công nghệ!')`;

export function createAdminRepository({ pool }) {
  return {
    /**
     * Lấy các số liệu thống kê Dashboard Admin
     */
    async getStats() {
      if (!pool) throw Object.assign(new Error('PostgreSQL unavailable'), { statusCode: 503 });
      const { rows: [row] } = await pool.query(`
        WITH days AS (
          SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - n AS day
          FROM generate_series(0, 29) AS n
        ), cases AS (
          SELECT created_at, status, 'report' AS kind FROM reports
          UNION ALL
          SELECT created_at, status, 'appeal' FROM appeals
          UNION ALL
          SELECT escalated_at, status, 'report' FROM community_group_reports
          WHERE escalated_at IS NOT NULL
        ), daily AS (
          SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day,
                 COUNT(*) FILTER (WHERE kind = 'report') AS reports,
                 COUNT(*) FILTER (WHERE kind = 'appeal') AS appeals
          FROM cases
          WHERE created_at >= (SELECT MIN(day) FROM days)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
          GROUP BY 1
        ), monthly AS (
          SELECT date_trunc('month', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh') AS month_start,
                 COUNT(*) FILTER (WHERE kind = 'report') AS reports,
                 COUNT(*) FILTER (WHERE kind = 'appeal') AS appeals
          FROM cases WHERE created_at <= CURRENT_TIMESTAMP
          GROUP BY 1
        ), labels AS (
          SELECT ai_label FROM posts WHERE COALESCE(publish_status, 'published') = 'published'
          UNION ALL SELECT ai_label FROM comments
        )
        SELECT COUNT(*) FILTER (WHERE kind = 'report' AND status IN ('pending','escalated')) AS count,
          COUNT(*) FILTER (WHERE kind = 'appeal' AND status = 'pending') AS appeals,
          COUNT(*) FILTER (WHERE status = 'resolved_violation') AS violations,
          (SELECT COUNT(*) FROM ai_override_logs o WHERE ${excludeDemoOverride}) AS corrections,
          (SELECT json_build_object('total', COUNT(*), 'admins', COUNT(*) FILTER (WHERE lower(role) = 'admin'),
            'moderators', COUNT(*) FILTER (WHERE lower(role) = 'moderator')) FROM users) AS accounts,
          (SELECT json_agg(json_build_object('day', to_char(d.day, 'DD/MM'),
            'reports', COALESCE(t.reports, 0), 'appeals', COALESCE(t.appeals, 0)) ORDER BY d.day)
            FROM days d LEFT JOIN daily t USING (day)) AS trend,
          (SELECT json_agg(json_build_object('year', extract(year FROM m)::int,
            'month', extract(month FROM m)::int, 'reports', COALESCE(t.reports, 0),
            'appeals', COALESCE(t.appeals, 0)) ORDER BY m)
            FROM generate_series(
              date_trunc('year', COALESCE((SELECT MIN(month_start) FROM monthly), CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')),
              date_trunc('year', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh') + interval '11 months',
              interval '1 month') AS months(m)
            LEFT JOIN monthly t ON t.month_start = m) AS yearly,
          (SELECT json_build_object('normal', COUNT(*) FILTER (WHERE ai_label = 'Normal'),
            'toxic', COUNT(*) FILTER (WHERE ai_label = 'Toxic'),
            'hateSpeech', COUNT(*) FILTER (WHERE ai_label = 'Hate Speech'),
            'violence', COUNT(*) FILTER (WHERE ai_label = 'Violence')) FROM labels) AS distribution,
          CURRENT_TIMESTAMP AS updated_at
        FROM cases
      `);
      return {
        accounts: row.accounts,
        pendingReports: Number(row.count),
        pendingAppeals: Number(row.appeals),
        confirmedReports: Number(row.violations),
        overrideCount: Number(row.corrections),
        trend: row.trend,
        yearly: row.yearly,
        distribution: row.distribution,
        updatedAt: row.updated_at,
      };
    },

    /**
     * Hiệu chỉnh nhãn AI thủ công và cập nhật trạng thái bài viết/tài khoản
     */
    async createAiOverride({ adminId, adminName, contentType, contentId, rawText, originalAiLabel, correctedLabel, overrideReason }) {
      const match = /^(?:(post|comment|cmt|message)-)?([1-9]\d{0,18})$/.exec(String(contentId ?? ''));
      const prefix = match?.[1] === 'cmt' ? 'comment' : match?.[1];
      if (!match || (prefix && prefix !== contentType) || !['post', 'comment', 'message'].includes(contentType)
          || BigInt(match[2]) > 9223372036854775807n) {
        throw Object.assign(new Error('Nội dung cần hiệu chỉnh không hợp lệ.'), { statusCode: 400 });
      }
      const numContentId = match[2];
      const validContentType = contentType;
      correctedLabel = correctedLabel || 'Normal';
      let createdLog = null;

      if (pool) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          let original = null;
          if (contentType !== 'message') {
            const table = contentType === 'post' ? 'posts' : 'comments';
            const result = await client.query(
              'SELECT content, ai_label, ai_confidence FROM ' + table + ' WHERE id = $1 FOR UPDATE',
              [numContentId]
            );
            original = result.rows[0];
            if (result.rowCount === 0) throw Object.assign(new Error('Nội dung không còn tồn tại.'), { statusCode: 404 });
          }
          const insertSql = `
            INSERT INTO ai_override_logs (admin_id, content_type, content_id, raw_text, original_ai_label, original_confidence, corrected_label, override_reason, override_source)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'manual')
            RETURNING *
          `;
          const result = await client.query(insertSql, [
            adminId,
            validContentType,
            numContentId,
            original?.content ?? rawText ?? '',
            original?.ai_label || originalAiLabel || 'Normal',
            original?.ai_confidence ?? null,
            correctedLabel || 'Normal',
            overrideReason || 'Hiệu chỉnh thủ công bởi Điều hành viên / Quản trị viên'
          ]);
          if (result.rows.length > 0) {
            const row = result.rows[0];
            createdLog = {
              id: String(row.id),
              adminName: adminName || 'Điều Hành Viên Hệ Thống',
              contentType: row.content_type,
              contentId: String(row.content_id),
              rawText: row.raw_text,
              source: row.override_source || 'unknown',
              originalAiLabel: row.original_ai_label,
              originalConfidence: row.original_confidence == null ? null : Number(row.original_confidence),
              correctedLabel: row.corrected_label,
              overrideReason: row.override_reason,
              isExportedForRetraining: row.is_exported_for_retraining,
              createdAt: new Date(row.created_at).toLocaleString('vi-VN')
            };
          }

          // Cập nhật trạng thái bài viết/bình luận và án phạt tác giả
          let authorId = null;
          if (validContentType === 'post') {
            const newStatus = correctedLabel === 'Normal' ? 'approved' : 'hidden';
            const isNormal = correctedLabel === 'Normal';
            const p = await client.query(
              `UPDATE posts 
               SET ai_label = $1, ai_status = $2,
                   image_moderation_status = CASE WHEN $4 AND image_moderation_status IS NOT NULL THEN 'safe' ELSE image_moderation_status END,
                   image_moderation_label = CASE WHEN $4 AND image_moderation_status IS NOT NULL THEN 'safe' ELSE image_moderation_label END,
                   video_moderation_status = CASE WHEN $4 AND video_moderation_status IS NOT NULL THEN 'safe' ELSE video_moderation_status END
               WHERE id = $3 RETURNING author_id`,
              [correctedLabel, newStatus, numContentId, isNormal]
            );
            if (p.rows.length > 0) authorId = p.rows[0].author_id;
          } else if (validContentType === 'comment') {
            const isHidden = correctedLabel !== 'Normal';
            const isNormal = correctedLabel === 'Normal';
            const c = await client.query(
              `UPDATE comments 
               SET ai_label = $1, is_hidden = $2,
                   is_soft_hidden = CASE WHEN $4 THEN false ELSE is_soft_hidden END,
                   ai_status = CASE WHEN $4 THEN 'approved' ELSE 'hidden' END,
                   image_moderation_status = CASE WHEN $4 AND image_moderation_status IS NOT NULL THEN 'safe' ELSE image_moderation_status END,
                   image_moderation_label = CASE WHEN $4 AND image_moderation_status IS NOT NULL THEN 'safe' ELSE image_moderation_label END
               WHERE id = $3 RETURNING author_id`,
              [correctedLabel, isHidden, numContentId, isNormal]
            );
            if (c.rows.length > 0) authorId = c.rows[0].author_id;
          }

          if (authorId) {
            if (correctedLabel === 'Normal') {


              const ovrPostId = contentType === 'post' ? numContentId : null;
              await client.query(
                `INSERT INTO notifications (recipient_id, actor_id, type, content, is_read, target_post_id)
                 VALUES ($1, $2, 'system', 'Nội dung của bạn đã được Quản trị viên thẩm định an toàn (Normal).', FALSE, $3)`,
                [authorId, adminId, ovrPostId]
              );
            } else if (correctedLabel === 'Violence') {
              await client.query(
                `UPDATE users 
                 SET status = 'cooldown', cooldown_until = CURRENT_TIMESTAMP + INTERVAL '10 minutes', cooldown_reason = 'Vi phạm bạo lực trong nội dung (Quản trị viên hiệu chỉnh)', updated_at = CURRENT_TIMESTAMP
                 WHERE id = $1 AND status = 'active'`,
                [authorId]
              );

              const ovrPostId = contentType === 'post' ? numContentId : null;
              await client.query(
                `INSERT INTO notifications (recipient_id, actor_id, type, content, is_read, target_post_id)
                 VALUES ($1, $2, 'system', 'Nội dung của bạn đã bị Quản trị viên phân loại là Bạo lực (Violence). Bạn bị tạm khóa 10 phút.', FALSE, $3)`,
                [authorId, adminId, ovrPostId]
              );
            }
          }
          if (!createdLog) throw new Error('Không thể lưu lịch sử hiệu chỉnh.');
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          client.release();
        }
        return createdLog;
      }

      const fallbackLog = {
        id: `ovr-${Date.now()}`,
        adminName: adminName || 'Điều Hành Viên Hệ Thống',
        contentType: contentType || 'post',
        contentId: contentId || 'item-id',
        rawText: rawText || '',
        source: 'manual',
        originalAiLabel: originalAiLabel || 'Normal',
        originalConfidence: null,
        correctedLabel: correctedLabel || 'Normal',
        overrideReason: overrideReason || 'Hiệu chỉnh thủ công bởi Điều hành viên / Quản trị viên',
        isExportedForRetraining: false,
        createdAt: new Date().toLocaleString('vi-VN')
      };

      aiOverrideLogsStore.unshift(fallbackLog);
      return fallbackLog;
    },

    async deleteAiOverride(id) {
      if (!pool) throw Object.assign(new Error('PostgreSQL unavailable'), { statusCode: 503 });
      const result = await pool.query('DELETE FROM ai_override_logs WHERE id = $1 RETURNING id', [id]);
      if (!result.rows.length) return false;
      const index = aiOverrideLogsStore.findIndex(log => String(log.id) === id);
      if (index >= 0) aiOverrideLogsStore.splice(index, 1);
      return true;
    },

    /**
     * Lấy danh sách logs hiệu chỉnh nhãn AI
     */
    async findAllAiOverrides() {
      if (pool) {
        try {
          const q = `
            SELECT o.id, o.admin_id, o.content_type, o.content_id, o.raw_text, o.original_ai_label,
                   o.original_confidence, o.corrected_label, o.override_reason, to_jsonb(o)->>'override_source' AS override_source, o.is_exported_for_retraining, o.created_at,
                   u.full_name AS admin_name, u.avatar_url AS admin_avatar
            FROM ai_override_logs o
            LEFT JOIN users u ON o.admin_id = u.id
            WHERE ${excludeDemoOverride}
            ORDER BY o.created_at DESC
          `;
          const result = await pool.query(q);
          return result.rows.map(row => ({
            id: String(row.id),
            adminName: row.admin_name || 'Điều Hành Viên Hệ Thống',
            adminAvatar: row.admin_avatar || null,
            contentType: row.content_type,
            contentId: String(row.content_id),
            rawText: row.raw_text,
            source: row.override_source || 'unknown',
            originalAiLabel: row.original_ai_label,
            originalConfidence: row.original_confidence == null ? null : Number(row.original_confidence),
            correctedLabel: row.corrected_label,
            overrideReason: row.override_reason,
            isExportedForRetraining: row.is_exported_for_retraining,
            createdAt: new Date(row.created_at).toLocaleString('vi-VN')
          }));
        } catch (err) {
          console.warn('Lỗi lấy ai_overrides từ DB PostgreSQL, chuyển sang in-memory store:', err.message);
        }
      }
      return aiOverrideLogsStore;
    },

    /**
     * Lấy danh sách xuất file (Hỗ trợ lọc theo IDs, nhãn, loại nội dung và từ khóa)
     */
    async findAiOverridesForExport({ ids = null, label = null, contentType = null, search = null } = {}) {
      if (pool) {
        try {
          let q = `
            SELECT o.id, o.content_type, o.content_id, o.raw_text, o.original_ai_label,
                   o.original_confidence, o.corrected_label, o.override_reason, to_jsonb(o)->>'override_source' AS override_source, o.created_at,
                   u.full_name AS admin_name
            FROM ai_override_logs o
            LEFT JOIN users u ON o.admin_id = u.id
          `;
          const conditions = [excludeDemoOverride];
          const params = [];

          if (Array.isArray(ids) && ids.length > 0) {
            params.push(ids);
            conditions.push(`o.id = ANY($${params.length})`);
          }
          if (label && label !== 'all') {
            params.push(label);
            conditions.push(`o.corrected_label = $${params.length}`);
          }
          if (contentType && contentType !== 'all') {
            params.push(contentType);
            conditions.push(`o.content_type = $${params.length}`);
          }
          if (search && search.trim()) {
            params.push(`%${search.trim().toLowerCase()}%`);
            conditions.push(`(LOWER(o.raw_text) LIKE $${params.length} OR LOWER(o.override_reason) LIKE $${params.length})`);
          }

          if (conditions.length > 0) {
            q += ' WHERE ' + conditions.join(' AND ');
          }
          q += ' ORDER BY o.created_at DESC';

          const result = await pool.query(q, params);
          if (result.rows.length > 0) {
            return result.rows.map(row => ({
              id: row.id,
              rawText: row.raw_text,
              source: row.override_source || 'unknown',
              originalAiLabel: row.original_ai_label,
              correctedLabel: row.corrected_label,
              contentType: row.content_type,
              overrideReason: row.override_reason,
              adminName: row.admin_name || 'Điều Hành Viên Hệ Thống',
              createdAt: new Date(row.created_at).toLocaleString('vi-VN')
            }));
          }
        } catch (dbErr) {
          console.warn('Lỗi query DB khi xuất file, fallback sang in-memory:', dbErr.message);
        }
      }

      // Fallback in-memory với lọc
      let list = [...aiOverrideLogsStore];
      if (label && label !== 'all') {
        list = list.filter(l => (l.correctedLabel || l.newLabel) === label);
      }
      if (contentType && contentType !== 'all') {
        list = list.filter(l => l.contentType === contentType);
      }
      if (search && search.trim()) {
        const s = search.trim().toLowerCase();
        list = list.filter(l => (l.rawText || '').toLowerCase().includes(s) || (l.overrideReason || '').toLowerCase().includes(s));
      }
      return list;
    },

    /**
     * Lấy danh sách ảnh phân vân để xuất Excel Retrain
     */
    async findUncertainImages() {
      if (pool) {
        try {
          const q = `
            SELECT content_id AS id, content_type, content, image_url, image_moderation_status,
                   image_moderation_safe, image_moderation_nsfw, image_moderation_violence,
                   created_at, author_name
            FROM moderation_content_read_model
            WHERE image_moderation_status = 'pending_review' AND image_url IS NOT NULL
            ORDER BY created_at DESC
          `;
          const result = await pool.query(q);
          return result.rows;
        } catch (err) {
          console.warn('Lỗi lấy ảnh phân vân từ DB:', err.message);
        }
      }
      return [];
    },

    /**
     * Lấy toàn bộ bài viết & bình luận đang bị ẩn trong CSDL cho tab "Nội dung bị ẩn"
     */
    async findHiddenContent() {
      if (!pool) return { posts: [], comments: [] };
      try {
        const [postsRes, commentsRes] = await Promise.all([
          pool.query(`
            SELECT p.id, p.content, p.image_url, p.video_url,
                   p.ai_label, p.ai_confidence, p.ai_status,
                   p.image_moderation_status, p.image_moderation_label,
                   p.video_moderation_status, p.video_moderation_label,
                   p.created_at,
                   u.id AS author_id, u.full_name, u.username, u.avatar_url
            FROM posts p
            LEFT JOIN users u ON u.id = p.author_id
            WHERE p.ai_status IN ('hidden', 'soft_hidden')
               OR p.image_moderation_status IN ('rejected_hold', 'rejected_admin', 'rejected_final', 'hidden')
               OR p.video_moderation_status IN ('rejected_hold', 'rejected_admin', 'rejected_final', 'hidden')
            ORDER BY p.created_at DESC
            LIMIT 200
          `),
          pool.query(`
            SELECT c.id, c.post_id, c.content, c.image_url,
                   c.ai_label, c.ai_confidence, c.ai_status,
                   c.is_hidden, c.is_soft_hidden,
                   c.image_moderation_status, c.image_moderation_label,
                   c.created_at,
                   u.id AS author_id, u.full_name, u.username, u.avatar_url,
                   pu.full_name AS post_author_name
            FROM comments c
            LEFT JOIN users u ON u.id = c.author_id
            LEFT JOIN posts p ON p.id = c.post_id
            LEFT JOIN users pu ON pu.id = p.author_id
            WHERE c.is_hidden = true
               OR c.is_soft_hidden = true
               OR c.ai_status IN ('hidden', 'soft_hidden')
               OR c.image_moderation_status IN ('rejected_hold', 'rejected_admin', 'rejected_final', 'hidden')
            ORDER BY c.created_at DESC
            LIMIT 200
          `),
        ]);

        const posts = (postsRes.rows || []).map((row) => ({
          id: String(row.id),
          content: row.content || '',
          image: row.image_url || null,
          videoUrl: row.video_url || null,
          ai_label: row.ai_label || row.image_moderation_label || row.video_moderation_label || 'Vi phạm',
          ai_status: row.ai_status || 'hidden',
          isHidden: true,
          imageModerationStatus: row.image_moderation_status || null,
          videoModerationStatus: row.video_moderation_status || null,
          aiStatus: {
            label: row.ai_label || row.image_moderation_label || row.video_moderation_label || 'Vi phạm',
            confidence: row.ai_confidence == null ? null : Number(row.ai_confidence),
            status: row.ai_status || 'hidden',
          },
          author: {
            id: row.author_id,
            name: row.full_name || row.username || 'Người dùng',
            username: row.username || '',
            avatar: row.avatar_url || null,
          },
          full_name: row.full_name || row.username || 'Người dùng',
          created_at: row.created_at ? new Date(row.created_at).toLocaleString('vi-VN') : 'Gần đây',
          createdAt: row.created_at ? new Date(row.created_at).toLocaleString('vi-VN') : 'Gần đây',
        }));

        const comments = (commentsRes.rows || []).map((row) => ({
          id: String(row.id),
          postId: String(row.post_id),
          content: row.content || '',
          image: row.image_url || null,
          ai_label: row.ai_label || row.image_moderation_label || 'Vi phạm',
          aiLabel: row.ai_label || row.image_moderation_label || 'Vi phạm',
          ai_status: row.ai_status || (row.is_hidden ? 'hidden' : 'soft_hidden'),
          isHidden: Boolean(row.is_hidden || row.ai_status === 'hidden'),
          isSoftHidden: Boolean(row.is_soft_hidden || row.ai_status === 'soft_hidden'),
          author: {
            id: row.author_id,
            name: row.full_name || row.username || 'Người dùng',
            username: row.username || '',
            avatar: row.avatar_url || null,
          },
          parentPost: row.post_author_name
            ? { id: String(row.post_id), author: { name: row.post_author_name }, full_name: row.post_author_name }
            : null,
          createdAt: row.created_at ? new Date(row.created_at).toLocaleString('vi-VN') : 'Gần đây',
        }));

        return { posts, comments };
      } catch (err) {
        console.warn('Lỗi lấy nội dung bị ẩn từ PostgreSQL:', err.message);
        return { posts: [], comments: [] };
      }
    }
  };
}
