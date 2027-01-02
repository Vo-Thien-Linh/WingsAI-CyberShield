import { refundTrustPoints, applyTrustPenalty, calculateTrustDeduction } from '../../../../backend/src/services/trustScoreService.js';
import { restoreReportedTextModeration } from '../../../../backend/src/services/reportDismissal.js';
import { reportsStore, aiOverrideLogsStore } from '../../../../backend/src/repositories/memoryStore.js';
import { maskSensitiveData } from '../../../../backend/src/utils/privacyMask.js';
import { moderateTextContent } from '../../../../backend/src/utils/textModerator.js';

function normalizeReportImageLabel(lbl, status) {
  const s = String(lbl || '').toLowerCase();
  const st = String(status || '').toLowerCase();
  if (s === 'violence' || st.includes('reject')) return 'Violence';
  if (s === 'nsfw' || st === 'sensitive') return 'NSFW';
  return 'Clean';
}

export function createReportRepository({ pool }) {
  return {
    /**
     * Lấy danh sách báo cáo
     */
    async findAllReports() {
      if (pool) {
        try {
          const q = `
            SELECT * FROM moderation_report_read_model
            ORDER BY created_at DESC
          `;
          const result = await pool.query(q);
          const reports = result.rows.map(row => {
            const textContent = row.target_type === 'post' 
              ? row.post_content 
              : (row.target_type === 'message' 
                  ? (row.content_excerpt || (row.message_content ? maskSensitiveData(row.message_content) : (row.details || ''))) 
                  : row.comment_content);
            const img = row.target_type === 'post' ? row.post_image : (row.target_type === 'message' ? null : row.comment_image);
            const currentAiLabel = row.target_type === 'post' 
              ? (row.post_ai_label || 'Normal') 
              : (row.target_type === 'message' 
                  ? (row.message_ai_label || 'Normal') 
                  : (row.comment_ai_label || 'Normal'));
            const rawImgLabel = row.target_type === 'post' ? row.post_image_label : row.comment_image_label;
            const rawImgStatus = row.target_type === 'post' ? row.post_image_status : row.comment_image_status;
            const currentImageLabel = img ? normalizeReportImageLabel(rawImgLabel, rawImgStatus) : null;
            const authorName = row.target_type === 'message' && !row.target_author_name
              ? 'Người gửi tin nhắn'
              : (row.target_author_name || 'Người dùng');
            const authorUsername = row.target_type === 'message' && !row.target_author_username
              ? 'sender'
              : (row.target_author_username || 'user');

            return {
              id: String(row.id),
              reporter: {
                id: row.reporter_id,
                name: row.reporter_name || 'Người dùng',
                avatar: row.reporter_avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200'
              },
              targetType: row.target_type,
              targetId: String(row.target_id),
              parentPostId: row.parent_post_id ? String(row.parent_post_id) : null,
              targetPostId: row.target_type === 'post' ? String(row.target_id) : (row.parent_post_id ? String(row.parent_post_id) : null),
              targetPostExcerpt: row.target_type === 'post' ? (row.post_content || '') : (row.parent_post_content || ''),
              targetPostImage: row.target_type === 'post' ? (row.post_image || null) : (row.parent_post_image || null),
              targetPostIsHidden: row.target_type === 'post'
                ? (row.post_ai_status === 'hidden' || ['rejected_admin', 'rejected_final', 'rejected_hold'].includes(row.post_image_status))
                : (row.parent_post_ai_status === 'hidden' || ['rejected_admin', 'rejected_final', 'rejected_hold'].includes(row.parent_post_image_status)),
              targetAuthor: {
                name: authorName,
                username: authorUsername
              },
              contentExcerpt: textContent || '',
              targetExcerpt: textContent || '',
              imageUrl: img || null,
              targetModality: row.target_modality || (img ? 'both' : 'text'),
              textLabel: currentAiLabel,
              imageLabel: currentImageLabel || (img ? 'Clean' : null),
              reason: row.reason,
              reasonLabel: row.reason === 'toxic' ? 'Độc hại / Xúc phạm' : row.reason === 'hate_speech' ? 'Ngôn từ thù ghét' : row.reason === 'violence' ? 'Bạo lực / Đe dọa' : row.reason === 'nsfw' ? 'Hình ảnh nhạy cảm (NSFW)' : 'Nội dung vi phạm',
              details: row.details || '',
              status: row.status,
              adminNotes: row.admin_notes || '',
              actionTaken: row.action_taken,
              createdAt: new Date(row.created_at).toLocaleString('vi-VN'),
              aiStatus: {
                label: currentAiLabel,
                textLabel: currentAiLabel,
                imageLabel: currentImageLabel || (img ? 'Clean' : null),
                confidence: 0.95
              }
            };
          });
          const groupEscalations = await pool.query(`
            SELECT r.id::text AS id, r.group_id::text AS group_id, g.name AS group_name,
                   r.reporter_id, reporter.full_name AS reporter_name, reporter.avatar_url AS reporter_avatar,
                   r.escalated_by, escalator.full_name AS escalated_by_name,
                   r.target_type, r.target_id::text AS target_id, r.parent_post_id::text AS parent_post_id,
                   r.reason, r.details, r.status, r.escalation_note, r.escalated_at, r.system_admin_notes, r.created_at,
                   COALESCE(p.content, c.content, '') AS target_content,
                   COALESCE(p.image_url, c.image_url) AS target_image,
                   COALESCE(pu.full_name, cu.full_name, 'Thành viên') AS target_author_name
            FROM community_group_reports r
            JOIN community_groups g ON g.id = r.group_id
            JOIN users reporter ON reporter.id = r.reporter_id
            LEFT JOIN users escalator ON escalator.id = r.escalated_by
            LEFT JOIN community_group_posts p ON r.target_type = 'post' AND p.id = r.target_id
            LEFT JOIN community_group_post_comments c ON r.target_type = 'comment' AND c.id = r.target_id
            LEFT JOIN users pu ON pu.id = p.author_id
            LEFT JOIN users cu ON cu.id = c.author_id
            WHERE r.escalated_at IS NOT NULL
            ORDER BY r.escalated_at DESC NULLS LAST
          `);
          const escalatedReports = groupEscalations.rows.map(row => ({
            id: `group-report:${row.id}`,
            isGroupEscalation: true,
            isDirectSystemReport: Boolean(row.escalated_by && String(row.escalated_by) === String(row.reporter_id)),
            groupId: String(row.group_id),
            groupName: row.group_name || 'Nhóm',
            reporter: {
              id: row.reporter_id,
              name: row.reporter_name || 'Người dùng',
              avatar: row.reporter_avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200'
            },
            targetType: row.target_type === 'comment' ? 'group_comment' : 'group_post',
            groupTargetType: row.target_type,
            targetId: String(row.target_id),
            parentPostId: row.parent_post_id ? String(row.parent_post_id) : null,
            targetAuthor: { name: row.target_author_name },
            contentExcerpt: row.target_content || '',
            targetExcerpt: row.target_content || '',
            imageUrl: row.target_image || null,
            reason: row.reason,
            reasonLabel: row.reason,
            details: row.details || '',
            escalationNote: row.escalation_note || '',
            escalatedByName: row.escalated_by_name || '',
            adminNotes: row.escalation_note || '',
            status: row.status === 'escalated' ? 'pending' : row.status,
            createdAt: new Date(row.escalated_at || row.created_at).toLocaleString('vi-VN'),
            systemAdminNotes: row.system_admin_notes || '',
          }));
          return [...reports, ...escalatedReports].sort((a, b) => {
            const aPending = a.status === 'pending' ? 0 : 1;
            const bPending = b.status === 'pending' ? 0 : 1;
            return aPending - bPending;
          });
        } catch (err) {
          console.warn('Lỗi lấy báo cáo từ DB PostgreSQL, chuyển sang dữ liệu bộ nhớ:', err.message);
        }
      }
      return reportsStore;
    },

    /**
     * Tạo báo cáo vi phạm mới
     */
    async createReport({ reporterId, reporter, targetType, targetId, targetAuthor, contentExcerpt, reason, reasonLabel, details, targetModality }) {
      const modality = targetModality || 'both';
      const isMessage = (targetType === 'message');
      const sanitizedExcerpt = isMessage ? maskSensitiveData(contentExcerpt || '') : (contentExcerpt || '');

      let predictedAi = { label: 'Normal', confidence: 0.95 };
      try {
        const modRes = await moderateTextContent(sanitizedExcerpt || details || '');
        if (modRes?.label) {
          predictedAi = { label: modRes.label, textLabel: modRes.label, confidence: modRes.confidence || 0.95 };
        }
      } catch {
        // Fallback giữ nguyên
      }

      if (pool) {
        try {
          let finalReporterId = reporterId;
          if (!finalReporterId) {
            const uRes = await pool.query('SELECT id FROM users LIMIT 1');
            if (uRes.rows.length > 0) finalReporterId = uRes.rows[0].id;
          }

          if (finalReporterId) {
            const numTargetId = parseInt(String(targetId || '1').replace(/\D/g, ''), 10) || 1;
            const validReason = ['toxic', 'hate_speech', 'violence', 'nsfw', 'harassment', 'spam', 'misinformation', 'other'].includes(reason) 
              ? reason 
              : 'toxic';

            let dbReport;
            try {
              const insertQueryWithExcerpt = `
                INSERT INTO reports (reporter_id, target_type, target_id, reason, details, status, target_modality, content_excerpt)
                VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7)
                ON CONFLICT (reporter_id, target_type, target_id) 
                DO UPDATE SET details = EXCLUDED.details, reason = EXCLUDED.reason, status = 'pending', target_modality = EXCLUDED.target_modality, content_excerpt = EXCLUDED.content_excerpt
                RETURNING *
              `;
              const res = await pool.query(insertQueryWithExcerpt, [finalReporterId, targetType || 'post', numTargetId, validReason, details || '', modality, sanitizedExcerpt]);
              dbReport = res.rows[0];
            } catch (columnErr) {
              // Fallback nếu CSDL chưa có cột content_excerpt
              const insertQuery = `
                INSERT INTO reports (reporter_id, target_type, target_id, reason, details, status, target_modality)
                VALUES ($1, $2, $3, $4, $5, 'pending', $6)
                ON CONFLICT (reporter_id, target_type, target_id) 
                DO UPDATE SET details = EXCLUDED.details, reason = EXCLUDED.reason, status = 'pending', target_modality = EXCLUDED.target_modality
                RETURNING *
              `;
              const res = await pool.query(insertQuery, [finalReporterId, targetType || 'post', numTargetId, validReason, details || sanitizedExcerpt || '', modality]);
              dbReport = res.rows[0];
            }

            return {
              fromDb: true,
              data: {
                id: String(dbReport.id),
                reporter: reporter || { id: finalReporterId, name: 'Người dùng' },
                targetType: dbReport.target_type,
                targetId: String(dbReport.target_id),
                targetAuthor: targetAuthor || { name: 'Người dùng' },
                contentExcerpt: sanitizedExcerpt,
                targetExcerpt: sanitizedExcerpt,
                imageUrl: null,
                targetModality: dbReport.target_modality || modality,
                reason: dbReport.reason,
                reasonLabel: reasonLabel || 'Nội dung vi phạm',
                details: dbReport.details,
                status: dbReport.status,
                createdAt: 'Vừa xong',
                aiStatus: predictedAi
              }
            };
          }
        } catch (dbErr) {
          console.warn('Lỗi lưu báo cáo vào PostgreSQL, chuyển lưu bộ nhớ tạm:', dbErr.message);
        }
      }

      const newReport = {
        id: `rep-${Date.now()}`,
        reporter: reporter || { name: 'Người dùng', avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200' },
        targetType: targetType || 'post',
        targetId: targetId || 'target-id',
        targetAuthor: targetAuthor || { name: 'Người dùng vi phạm' },
        contentExcerpt: sanitizedExcerpt || 'Nội dung báo cáo...',
        targetExcerpt: sanitizedExcerpt || 'Nội dung báo cáo...',
        imageUrl: null,
        targetModality: modality,
        reason: reason || 'other',
        reasonLabel: reasonLabel || 'Lý do khác',
        details: details || '',
        status: 'pending',
        adminNotes: '',
        createdAt: 'Vừa xong',
        aiStatus: predictedAi
      };

      reportsStore.unshift(newReport);
      return { fromDb: false, data: newReport };
    },

    /**
     * Tìm author_id theo target_type và target_id
     */
    async findTargetAuthorId(targetType, targetId) {
      if (!pool) return null;
      try {
        if (targetType === 'post') {
          const pRes = await pool.query('SELECT author_id FROM posts WHERE id = $1', [targetId]);
          if (pRes.rows.length > 0) return pRes.rows[0].author_id;
        } else if (targetType === 'comment') {
          const cRes = await pool.query('SELECT author_id FROM comments WHERE id = $1', [targetId]);
          if (cRes.rows.length > 0) return cRes.rows[0].author_id;
        } else if (targetType === 'message') {
          const mRes = await pool.query('SELECT sender_id AS author_id FROM messages WHERE id = $1', [targetId]);
          if (mRes.rows.length > 0) return mRes.rows[0].author_id;
        }
      } catch (err) {
        console.warn('Lỗi tìm authorId mục báo cáo:', err.message);
      }
      return null;
    },

    async resolveGroupEscalation({ id, status, adminNotes = '', reviewerId }) {
      if (!pool) throw new Error('Không thể xử lý báo cáo nhóm khi cơ sở dữ liệu chưa sẵn sàng');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query(
          `UPDATE community_group_reports
           SET status = $2, system_admin_notes = $3, system_reviewed_by = $4,
               system_reviewed_at = CURRENT_TIMESTAMP
           WHERE id = $1 AND status = 'escalated'
           RETURNING id::text AS id, group_id, target_type, target_id, parent_post_id`,
          [id, status, adminNotes || '', reviewerId || null]
        );
        const report = result.rows[0];
        if (!report) {
          const error = new Error('Báo cáo nhóm không còn chờ Admin tổng xử lý');
          error.statusCode = 409;
          throw error;
        }
        if (status === 'resolved_violation') {
          if (report.target_type === 'post') {
            await client.query(
              `UPDATE community_group_posts
               SET review_status = 'rejected', review_note = $3,
                   reviewed_by = $4, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
               WHERE group_id = $1 AND id = $2`,
              [report.group_id, report.target_id, adminNotes || 'Vi phạm quy định nhóm.', reviewerId || null]
            );
          } else {
            await client.query(
              `DELETE FROM community_group_post_comments c
               USING community_group_posts p
               WHERE c.id = $1 AND c.post_id = p.id AND p.group_id = $2`,
              [report.target_id, report.group_id]
            );
          }
        }
        await client.query('COMMIT');
        return {
          id: `group-report:${report.id}`,
          isGroupEscalation: true,
          status,
          adminNotes: adminNotes || '',
          targetType: report.target_type === 'comment' ? 'group_comment' : 'group_post',
          targetId: String(report.target_id),
        };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },

    /**
     * Xử lý báo cáo (cập nhật DB và in-memory store)
     * Quy tắc 2: Chỉ ghi nhật ký ai_override_logs cho phần nào có nhãn thay đổi
     */
    async updateReportStatus({
      id,
      status,
      adminNotes,
      newLabel,
      oldLabel,
      newImageLabel,
      oldImageLabel,
      textAction,
      imageAction,
      reviewerId,
      rawText
    }) {
      const finalNewLabel = newLabel || textAction?.newLabel || 'Toxic';
      const finalOldLabel = oldLabel || textAction?.oldLabel || 'Normal';
      const finalNewImageLabel = newImageLabel || imageAction?.newLabel || null;
      const finalOldImageLabel = oldImageLabel || imageAction?.oldLabel || null;

      const isTextChanged = (textAction && textAction.changed !== undefined)
        ? Boolean(textAction.changed)
        : (finalNewLabel !== finalOldLabel);
      const isImageChanged = (imageAction && imageAction.changed !== undefined)
        ? Boolean(imageAction.changed)
        : Boolean(finalNewImageLabel && finalOldImageLabel && finalNewImageLabel !== finalOldImageLabel);

      const actionTaken = status === 'resolved_violation' ? 'relabel_and_hide' : 'dismissed_keep_original_label';

      let report = null;
      const createdOverrideLogs = [];

      // 1. Cập nhật trong PostgreSQL
      if (pool) {
        try {
          const numId = parseInt(id, 10);
          if (!isNaN(numId)) {
            const updateReportSql = `
              UPDATE reports 
              SET status = $1, admin_notes = $2, action_taken = $3, reviewed_by = $4, reviewed_at = CURRENT_TIMESTAMP
              WHERE id = $5
              RETURNING *
            `;
            const repRes = await pool.query(updateReportSql, [status, adminNotes || '', actionTaken, reviewerId, numId]);
            if (repRes.rows.length > 0) {
              const dbRep = repRes.rows[0];
              report = {
                id: String(dbRep.id),
                targetType: dbRep.target_type,
                targetId: String(dbRep.target_id),
                status: dbRep.status,
                adminNotes: dbRep.admin_notes,
                newLabel: finalNewLabel,
                oldLabel: finalOldLabel,
                newImageLabel: finalNewImageLabel,
                oldImageLabel: finalOldImageLabel,
                actionTaken
              };

              const targetAuthorId = await this.findTargetAuthorId(dbRep.target_type, dbRep.target_id);
              let notificationPostId = dbRep.target_type === 'post' ? dbRep.target_id : null;
              if (dbRep.target_type === 'comment') {
                const parentPost = await pool.query('SELECT post_id FROM comments WHERE id = $1', [dbRep.target_id]);
                notificationPostId = parentPost.rows[0]?.post_id || null;
              }

              if (status === 'resolved_violation') {
                const isAllClean = finalNewLabel === 'Normal' && (!finalNewImageLabel || finalNewImageLabel === 'Clean');
                const isViolence = finalNewLabel === 'Violence' || finalNewImageLabel === 'Violence';

                if (isAllClean) {
                  // Phục hồi nội dung
                  if (dbRep.target_type === 'post') {
                    await pool.query(
                      `UPDATE posts 
                       SET ai_label = 'Normal', ai_status = 'approved',
                           image_moderation_status = CASE WHEN image_url IS NOT NULL THEN 'safe' ELSE NULL END,
                           image_moderation_label = CASE WHEN image_url IS NOT NULL THEN 'safe' ELSE NULL END
                       WHERE id = $1`,
                      [dbRep.target_id]
                    );
                  } else if (dbRep.target_type === 'comment') {
                    await pool.query(
                      `UPDATE comments 
                       SET ai_label = 'Normal', is_hidden = FALSE,
                           image_moderation_status = CASE WHEN image_url IS NOT NULL THEN 'safe' ELSE NULL END,
                           image_moderation_label = CASE WHEN image_url IS NOT NULL THEN 'safe' ELSE NULL END
                       WHERE id = $1`,
                      [dbRep.target_id]
                    );
                  }

                  // Gỡ phạt người dùng
                  if (targetAuthorId) {
                    await pool.query(
                      `UPDATE users 
                       SET status = 'active', 
                           cooldown_until = NULL, 
                           cooldown_reason = NULL, 
                           cooldown_violation_text = NULL,
                           updated_at = CURRENT_TIMESTAMP
                       WHERE id = $1`,
                      [targetAuthorId]
                    );

                    await pool.query(
                      `INSERT INTO notifications (recipient_id, actor_id, type, content, is_read, target_post_id)
                       VALUES ($1, $2, 'system', 'Nội dung của bạn đã được thẩm định an toàn (Normal). Toàn bộ giới hạn và án phạt đã được gỡ bỏ.', FALSE, $3)`,
                      [targetAuthorId, reviewerId, notificationPostId]
                    );

                    try {
                      const refundMap = { 'Toxic': 5, 'Hate Speech': 20, 'Violence': 35 };
                      let refundAmount = refundMap[finalOldLabel] || 20;

                      // Tra cứu log phạt gần nhất nếu có trong DB để hoàn đúng 100%
                      if (dbRep.target_id) {
                        try {
                          const logCheck = await pool.query(
                            `SELECT change_amount FROM user_trust_logs 
                             WHERE user_id = $1 AND content_id = $2 AND change_amount < 0 
                             ORDER BY created_at DESC LIMIT 1`,
                            [targetAuthorId, String(dbRep.target_id)]
                          );
                          if (logCheck.rows.length > 0) {
                            refundAmount = Math.abs(Number(logCheck.rows[0].change_amount));
                          }
                        } catch (lookupErr) {
                          console.warn('Lỗi tra cứu log điểm phạt cũ:', lookupErr.message);
                        }
                      }

                      await refundTrustPoints({
                        pool,
                        userId: targetAuthorId,
                        amount: refundAmount,
                        reason: `Báo cáo được thẩm định an toàn (Normal - hoàn lại điểm phạt ${finalOldLabel || 'cũ'})`,
                        contentId: dbRep.target_id,
                      });
                    } catch (trustErr) {
                      console.error('Lỗi hoàn điểm uy tín khi gỡ phạt báo cáo:', trustErr.message);
                    }
                  }
                } else {
                  // Có vi phạm: Cập nhật nhãn và ẩn nội dung
                  const dbImgLabel = finalNewImageLabel === 'Clean' ? 'safe' : (finalNewImageLabel ? finalNewImageLabel.toLowerCase() : null);
                  const dbImgStatus = finalNewImageLabel === 'Violence' ? 'rejected_admin' : (finalNewImageLabel === 'NSFW' ? 'sensitive' : 'safe');

                  if (dbRep.target_type === 'post') {
                    const isPostHardHidden = finalNewLabel === 'Hate Speech' || isViolence;
                    const postAiStatus = isPostHardHidden ? 'hidden' : 'approved';
                    if (isImageChanged && finalNewImageLabel) {
                      await pool.query(
                        `UPDATE posts SET ai_label = $1, ai_status = $2, image_moderation_label = $3, image_moderation_status = $4, is_pinned = CASE WHEN $6 THEN FALSE ELSE is_pinned END, pinned_at = CASE WHEN $6 THEN NULL ELSE pinned_at END WHERE id = $5`,
                        [finalNewLabel, postAiStatus, dbImgLabel, dbImgStatus, dbRep.target_id, postAiStatus === 'hidden']
                      );
                    } else {
                      await pool.query(
                        `UPDATE posts SET ai_label = $1, ai_status = $2, is_pinned = CASE WHEN $4 THEN FALSE ELSE is_pinned END, pinned_at = CASE WHEN $4 THEN NULL ELSE pinned_at END WHERE id = $3`,
                        [finalNewLabel, postAiStatus, dbRep.target_id, postAiStatus === 'hidden']
                      );
                    }
                  } else if (dbRep.target_type === 'comment') {
                    const isCommentSoft = (finalNewLabel === 'Toxic' || finalNewImageLabel === 'NSFW') && !isViolence && finalNewLabel !== 'Hate Speech';
                    const isHiddenVal = !isCommentSoft;
                    const isSoftHiddenVal = Boolean(isCommentSoft);
                    const commentAiStatus = isHiddenVal ? 'hidden' : 'approved';

                    if (isImageChanged && finalNewImageLabel) {
                      await pool.query(
                        `UPDATE comments SET ai_label = $1, is_hidden = $2, is_soft_hidden = $3, ai_status = $4, image_moderation_label = $5, image_moderation_status = $6 WHERE id = $7`,
                        [finalNewLabel, isHiddenVal, isSoftHiddenVal, commentAiStatus, dbImgLabel, dbImgStatus, dbRep.target_id]
                      );
                    } else {
                      await pool.query(
                        `UPDATE comments SET ai_label = $1, is_hidden = $2, is_soft_hidden = $3, ai_status = $4 WHERE id = $5`,
                        [finalNewLabel, isHiddenVal, isSoftHiddenVal, commentAiStatus, dbRep.target_id]
                      );
                    }
                  } else if (dbRep.target_type === 'message') {
                    try {
                      await pool.query(
                        `UPDATE messages SET is_recalled = TRUE, status = 'recalled' WHERE id = $1`,
                        [dbRep.target_id]
                      );
                    } catch (mErr) {
                      console.warn('Lỗi thu hồi tin nhắn trong CSDL:', mErr.message);
                    }
                  }

                  if (isViolence && targetAuthorId) {
                    await pool.query(
                      `UPDATE users 
                       SET status = 'cooldown', 
                           cooldown_until = CURRENT_TIMESTAMP + INTERVAL '10 minutes', 
                           cooldown_reason = 'Vi phạm bạo lực trong nội dung (Báo cáo vi phạm đã được xác minh)',
                           cooldown_violation_text = $1,
                           updated_at = CURRENT_TIMESTAMP
                       WHERE id = $2`,
                      [rawText || dbRep.details || 'Nội dung bạo lực', targetAuthorId]
                    );

                    await pool.query(
                      `INSERT INTO notifications (recipient_id, actor_id, type, content, is_read, target_post_id)
                       VALUES ($1, $2, 'system', 'Nội dung của bạn bị báo cáo vi phạm Bạo lực và đã bị ẩn. Bạn bị tạm khóa 10 phút.', FALSE, $3)`,
                      [targetAuthorId, reviewerId, notificationPostId]
                    );
                  } else if (targetAuthorId) {
                    await pool.query(
                      `UPDATE users 
                       SET status = 'active', 
                           cooldown_until = NULL, 
                           cooldown_reason = NULL, 
                           cooldown_violation_text = NULL,
                           updated_at = CURRENT_TIMESTAMP
                       WHERE id = $1 AND status = 'cooldown'`,
                      [targetAuthorId]
                    );

                    const notifMsg = dbRep.target_type === 'message'
                      ? `Tin nhắn của bạn bị báo cáo vi phạm tiêu chuẩn cộng đồng (${finalNewLabel}) và đã bị thu hồi.`
                      : (finalNewLabel === 'Hate Speech'
                          ? 'Nội dung của bạn bị báo cáo vi phạm Ngôn từ thù ghét (Hate Speech) và đã bị ẩn.'
                          : 'Nội dung của bạn bị báo cáo vi phạm tiêu chuẩn cộng đồng và đã bị giới hạn hiển thị.');
                    await pool.query(
                      `INSERT INTO notifications (recipient_id, actor_id, type, content, is_read, target_post_id)
                       VALUES ($1, $2, 'system', $3, FALSE, $4)`,
                      [targetAuthorId, reviewerId, notifMsg, notificationPostId]
                    );
                  }

                  if (targetAuthorId) {
                    const effectiveImgStatus = finalNewImageLabel === 'Violence' ? 'rejected_admin' : (finalNewImageLabel === 'NSFW' ? 'sensitive' : 'safe');
                    const repDeduction = calculateTrustDeduction(finalNewLabel, effectiveImgStatus);
                    if (repDeduction > 0) {
                      try {
                        await applyTrustPenalty({
                          pool,
                          userId: targetAuthorId,
                          amount: repDeduction,
                          reason: `Bị báo cáo vi phạm tiêu chuẩn cộng đồng: ${finalNewLabel}${finalNewImageLabel ? ` / Ảnh: ${finalNewImageLabel}` : ''}`,
                          actionType: 'report_violation',
                          contentId: dbRep.target_id,
                        });
                      } catch (trustErr) {
                        console.error('Lỗi trừ điểm uy tín khi xử lý báo cáo vi phạm:', trustErr.message);
                      }
                    }
                  }
                }

                // Ghi nhật ký vào ai_override_logs
                // Quy tắc 2: Chỉ ghi cho phần nào có nhãn thay đổi
                if (isTextChanged) {
                  await pool.query(
                    `INSERT INTO ai_override_logs (admin_id, content_type, content_id, raw_text, original_ai_label, original_confidence, corrected_label, override_reason, override_source)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'report')`,
                    [
                      reviewerId,
                      dbRep.target_type,
                      dbRep.target_id,
                      rawText || dbRep.details || 'Nội dung văn bản từ báo cáo',
                      finalOldLabel,
                      0.95,
                      finalNewLabel,
                      adminNotes || `Xác nhận vi phạm văn bản từ báo cáo #${dbRep.id}: ${finalOldLabel} → ${finalNewLabel}`
                    ]
                  );
                }

                if (isImageChanged && finalNewImageLabel) {
                  let targetImageUrl = null;
                  if (dbRep.target_type === 'post') {
                    const pImgRes = await pool.query('SELECT image_url FROM posts WHERE id = $1', [dbRep.target_id]);
                    targetImageUrl = pImgRes.rows[0]?.image_url;
                  } else if (dbRep.target_type === 'comment') {
                    const cImgRes = await pool.query('SELECT image_url FROM comments WHERE id = $1', [dbRep.target_id]);
                    targetImageUrl = cImgRes.rows[0]?.image_url;
                  }

                  await pool.query(
                    `INSERT INTO ai_override_logs (admin_id, content_type, content_id, raw_text, original_ai_label, original_confidence, corrected_label, override_reason, override_source)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'report')`,
                    [
                      reviewerId,
                      dbRep.target_type,
                      dbRep.target_id,
                      targetImageUrl || 'Hình ảnh vi phạm từ báo cáo',
                      finalOldImageLabel || 'Clean',
                      0.95,
                      finalNewImageLabel,
                      adminNotes || `Xác nhận vi phạm hình ảnh từ báo cáo #${dbRep.id}: ${finalOldImageLabel || 'Clean'} → ${finalNewImageLabel}`
                    ]
                  );
                }

                // Fallback nếu không có cờ changed cụ thể (legacy callers)
                if (!isTextChanged && !isImageChanged && finalNewLabel) {
                  await pool.query(
                    `INSERT INTO ai_override_logs (admin_id, content_type, content_id, raw_text, original_ai_label, original_confidence, corrected_label, override_reason, override_source)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'report')`,
                    [
                      reviewerId,
                      dbRep.target_type,
                      dbRep.target_id,
                      rawText || dbRep.details || 'Nội dung vi phạm từ báo cáo',
                      finalOldLabel,
                      0.95,
                      finalNewLabel,
                      adminNotes || `Xác nhận vi phạm từ báo cáo #${dbRep.id}: Gán lại nhãn ${finalNewLabel}`
                    ]
                  );
                }
              } else if (status === 'dismissed') {
                await restoreReportedTextModeration(pool, {
                  targetType: dbRep.target_type,
                  targetId: dbRep.target_id,
                });
              }

              if (dbRep.reporter_id && String(dbRep.reporter_id) !== String(targetAuthorId || '')) {
                const reporterMessage = status === 'dismissed'
                  ? 'Báo cáo của bạn đã được xem xét và chưa xác nhận vi phạm.'
                  : `Báo cáo của bạn đã được xem xét; nội dung được xử lý theo nhãn ${finalNewLabel}.`;
                await pool.query(
                  `INSERT INTO notifications (recipient_id, actor_id, type, content, is_read, target_post_id)
                   VALUES ($1, $2, 'system', $3, FALSE, $4)`,
                  [dbRep.reporter_id, reviewerId, reporterMessage, notificationPostId]
                );
              }
            }
          }
        } catch (dbErr) {
          console.warn('Lỗi xử lý báo cáo trong PostgreSQL:', dbErr.message);
        }
      }

      // 2. Đồng bộ trong in-memory store
      const storeReport = reportsStore.find(r => String(r.id) === String(id));
      if (storeReport) {
        storeReport.status = status;
        if (adminNotes !== undefined) storeReport.adminNotes = adminNotes;
        storeReport.newLabel = finalNewLabel;
        storeReport.oldLabel = finalOldLabel;
        storeReport.newImageLabel = finalNewImageLabel;
        storeReport.oldImageLabel = finalOldImageLabel;
        storeReport.actionTaken = actionTaken;
      }

      if (status === 'resolved_violation') {
        if (isTextChanged) {
          const textLog = {
            id: `ovr-txt-${Date.now()}`,
            adminName: 'Điều Hành Viên Hệ Thống',
            contentType: storeReport?.targetType || report?.targetType || 'post',
            contentId: storeReport?.targetId || report?.targetId || id,
            rawText: rawText || storeReport?.contentExcerpt || storeReport?.targetExcerpt || 'Nội dung văn bản vi phạm',
            imageUrl: null,
            source: 'report',
            originalAiLabel: finalOldLabel,
            originalConfidence: 0.95,
            correctedLabel: finalNewLabel,
            overrideReason: adminNotes || `Xác nhận vi phạm văn bản: ${finalOldLabel} → ${finalNewLabel}`,
            isExportedForRetraining: false,
            createdAt: new Date().toLocaleString('vi-VN')
          };
          createdOverrideLogs.push(textLog);
          aiOverrideLogsStore.unshift(textLog);
        }

        if (isImageChanged && finalNewImageLabel) {
          const imgLog = {
            id: `ovr-img-${Date.now() + 1}`,
            adminName: 'Điều Hành Viên Hệ Thống',
            contentType: storeReport?.targetType || report?.targetType || 'post',
            contentId: storeReport?.targetId || report?.targetId || id,
            rawText: storeReport?.imageUrl || 'Hình ảnh vi phạm',
            imageUrl: storeReport?.imageUrl || null,
            source: 'report',
            originalAiLabel: finalOldImageLabel || 'Clean',
            originalConfidence: 0.95,
            correctedLabel: finalNewImageLabel,
            overrideReason: adminNotes || `Xác nhận vi phạm hình ảnh: ${finalOldImageLabel || 'Clean'} → ${finalNewImageLabel}`,
            isExportedForRetraining: false,
            createdAt: new Date().toLocaleString('vi-VN')
          };
          createdOverrideLogs.push(imgLog);
          aiOverrideLogsStore.unshift(imgLog);
        }

        if (!isTextChanged && !isImageChanged && finalNewLabel) {
          const fallbackLog = {
            id: `ovr-${Date.now()}`,
            adminName: 'Điều Hành Viên Hệ Thống',
            contentType: storeReport?.targetType || report?.targetType || 'post',
            contentId: storeReport?.targetId || report?.targetId || id,
            rawText: rawText || storeReport?.contentExcerpt || storeReport?.imageUrl || 'Nội dung vi phạm',
            imageUrl: storeReport?.imageUrl || null,
            source: 'report',
            originalAiLabel: finalOldLabel,
            originalConfidence: 0.95,
            correctedLabel: finalNewLabel,
            overrideReason: adminNotes || `Xác nhận vi phạm: Gán lại nhãn ${finalNewLabel}`,
            isExportedForRetraining: false,
            createdAt: new Date().toLocaleString('vi-VN')
          };
          createdOverrideLogs.push(fallbackLog);
          aiOverrideLogsStore.unshift(fallbackLog);
        }
      }

      return {
        report: report || storeReport,
        overrideLog: createdOverrideLogs[0] || null,
        overrideLogs: createdOverrideLogs,
        finalNewLabel,
      };
    }
  };
}
