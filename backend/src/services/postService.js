import { normalizePostImageUrls, moderatePostImages } from './postImageAttachments.js';
import { calculateTrustDeduction, applyTrustPenalty } from './trustScoreService.js';
import { moderateTextContent } from '../utils/textModerator.js';
import { harmonizeModeration } from '../utils/moderationHarmonizer.js';
import { normalizePostPrivacy } from '../repositories/postVisibility.js';
import { moderateVideoFrames, VIDEO_LIMITS } from './videoModerationService.js';

export function createPostService({ postRepository, moderationHook, imageModerationClient, clock = () => new Date() }) {
  const holdViolent = (result) => result?.decision === 'rejected'
    ? { ...result, decision: 'rejected_hold' }
    : result;
  const normalizeText = (value) => (typeof value === 'string' ? value.trim() : '');
  const normalizeImageUrl = (value) => {
    if (value === null) return null;
    return normalizeText(value) || null;
  };

  const isRestrictedUser = (user) => {
    if (!user) return false;
    if (user.status === 'banned') return true;
    if (user.status === 'cooldown' || user.cooldown_until) {
      if (!user.cooldown_until) return true;
      const cooldownUntil = new Date(user.cooldown_until);
      return !Number.isNaN(cooldownUntil.getTime()) && cooldownUntil > clock();
    }
    return false;
  };

  return {
    async createPost({
      user,
      content,
      imageUrl,
      imageUrls,
      videoUrl,
      videoThumbnailUrl,
      videoDurationSeconds,
      videoWidth,
      videoHeight,
      privacy,
      forcePost,
    }) {
      if (!user?.id) {
        const error = new Error('Bạn cần đăng nhập để đăng bài');
        error.statusCode = 401;
        throw error;
      }

      if (isRestrictedUser(user)) {
        const error = new Error('Tài khoản của bạn đang bị hạn chế đăng bài và bình luận');
        error.statusCode = 403;
        throw error;
      }

      const normalizedContent = normalizeText(content);
      const normalizedVideoUrl = normalizeText(videoUrl) || null;
      const normalizedImageUrls = normalizePostImageUrls(imageUrls, imageUrl);
      const normalizedImageUrl = normalizedImageUrls[0] || null;

      if (normalizedImageUrl && normalizedVideoUrl) {
        const error = new Error('Mỗi bài viết chỉ được đính kèm tối đa 5 ảnh hoặc một video.');
        error.statusCode = 400;
        throw error;
      }
      if (normalizedVideoUrl) {
        const duration = Number(videoDurationSeconds);
        if (!Number.isFinite(duration) || duration <= 0 || duration > VIDEO_LIMITS.post.maxDurationSeconds) {
          const error = new Error(`Thời lượng video bài viết phải lớn hơn 0 và không quá ${VIDEO_LIMITS.post.maxDurationSeconds} giây.`);
          error.statusCode = 400;
          throw error;
        }
      }

      if (!normalizedContent) {
        const error = new Error('Nội dung là bắt buộc');
        error.statusCode = 400;
        throw error;
      }

      const privacyWasProvided = privacy !== undefined && privacy !== null && privacy !== '';
      let requestedPrivacy = privacy;
      if (requestedPrivacy === undefined || requestedPrivacy === null || requestedPrivacy === '') {
        requestedPrivacy = 'public';
        if (postRepository.pool) {
          try {
            const settings = await postRepository.pool.query(
              'SELECT post_default_privacy FROM user_settings WHERE user_id = $1',
              [user.id]
            );
            requestedPrivacy = settings.rows[0]?.post_default_privacy || 'public';
          } catch {
            requestedPrivacy = 'public';
          }
        }
      }
      if (!['public', 'friends', 'only_me', 'private'].includes(requestedPrivacy)) {
        const error = new Error('\u0051\u0075y\u1ec1n ri\u00eang t\u01b0 kh\u00f4ng h\u1ee3p l\u1ec7');
        error.statusCode = 400;
        throw error;
      }
      requestedPrivacy = normalizePostPrivacy(requestedPrivacy);

      const textMod = await moderateTextContent(normalizedContent);

      const multiImageResult = normalizedImageUrls.length > 1
        ? await moderatePostImages(normalizedImageUrls, imageModerationClient)
        : null;
      const imageModeration = multiImageResult ? multiImageResult.moderation
        : normalizedImageUrl && imageModerationClient ? await imageModerationClient(normalizedImageUrl) : null;
      const videoModeration = normalizedVideoUrl
        ? await moderateVideoFrames({
          videoUrl: normalizedVideoUrl,
          durationSeconds: Number(videoDurationSeconds),
          imageModerationClient,
        })
        : null;
      const heldModeration = holdViolent(imageModeration);
      const mediaModeration = videoModeration || heldModeration;

      if (videoModeration?.decision === 'rejected_hold') {
        const error = new Error('Bài viết của bạn vi phạm quy định cộng đồng');
        error.statusCode = 422;
        error.code = 'CONTENT_VIOLATION';
        throw error;
      }

      // Kết hợp hài hoà kiểm duyệt ngôn từ và hình ảnh
      const harmonized = harmonizeModeration({
        textMod,
        imageModeration: mediaModeration,
        contentType: 'post',
      });

      // Nhắc nhở nhẹ nhàng (Friendly Nudge) nếu phát hiện từ ngữ tiêu cực hoặc vi phạm (Toxic, Hate Speech, Violence)
      const isTextViolation = textMod && ['Violence', 'Hate Speech', 'Toxic'].includes(textMod.label);
      const isViolationOrNegative = isTextViolation || harmonized.applyCooldown;

      if (isViolationOrNegative && !forcePost) {
        let nudgeMsg = 'Chúng tôi nhận thấy bài viết của bạn có thể chứa từ ngữ tiêu cực hoặc xúc phạm người khác. Bạn có muốn xem lại và chỉnh sửa trước khi đăng không?';
        let warningType = 'toxic';

        if (harmonized.finalLabel === 'Violence') {
          nudgeMsg = 'Chúng tôi nhận thấy bài viết của bạn có thể chứa từ ngữ bạo lực hoặc đe dọa người khác. Bạn có muốn xem lại và chỉnh sửa trước khi đăng không?';
          warningType = 'violence';
        } else if (harmonized.finalLabel === 'Hate Speech') {
          nudgeMsg = 'Chúng tôi nhận thấy bài viết của bạn có thể chứa ngôn từ mang tính thù ghét hoặc kích động. Bạn có muốn xem lại và chỉnh sửa trước khi đăng không?';
          warningType = 'hate_speech';
        }

        return {
          nudge: true,
          warningType,
          predictedLabel: harmonized.finalLabel || textMod?.label || 'Toxic',
          message: nudgeMsg,
        };
      }

      if (harmonized.applyCooldown) {

        // Người dùng đã được cảnh báo và chọn [Vẫn tiếp tục đăng] -> Kích hoạt ẩn bài và phạt Cooldown 10 phút
        const d = new Date(clock().getTime() + harmonized.cooldownMinutes * 60 * 1000);
        if (postRepository.pool) {
          await postRepository.pool.query(
            `UPDATE users
             SET status = 'cooldown', cooldown_until = $1, cooldown_reason = 'Vi phạm bạo lực trong bài viết', cooldown_violation_text = $2, updated_at = CURRENT_TIMESTAMP
             WHERE id = $3`,
            [d.toISOString(), normalizedContent || '[Hình ảnh bạo lực]', user.id]
          );
        }

        const hiddenPost = await postRepository.createPost({
          authorId: user.id,
          content: normalizedContent,
          imageUrl: normalizedImageUrl,
        ...(multiImageResult ? { imageAttachments: multiImageResult.attachments } : {}),
          ...(normalizedVideoUrl ? {
            mediaType: 'video',
            videoUrl: normalizedVideoUrl,
            videoThumbnailUrl: videoThumbnailUrl || null,
            videoDurationSeconds: Number(videoDurationSeconds),
            videoWidth: videoWidth == null ? null : Number(videoWidth),
            videoHeight: videoHeight == null ? null : Number(videoHeight),
            videoProcessingStatus: mediaModeration?.decision || 'pending_review',
          } : {}),
          ...(normalizedVideoUrl ? { videoModeration: mediaModeration } : {}),
          ...(privacyWasProvided || requestedPrivacy !== 'public' ? { privacy: requestedPrivacy } : {}),
          createdAt: clock(),
          aiStatus: 'hidden',
          aiLabel: harmonized.finalLabel,
          aiConfidence: harmonized.confidence,
          ...(heldModeration ? { imageModeration: heldModeration } : {}),
        });

        if (postRepository.pool && harmonized.notificationMessage) {
          const cleanPostId = Number(String(hiddenPost?.id || '').replace(/\D/g, '')) || null;
          try {
            await postRepository.pool.query(
              `INSERT INTO notifications (recipient_id, actor_id, type, content, target_post_id)
               VALUES ($1, $2, 'ai_moderation', $3, $4)`,
              [user.id, null, harmonized.notificationMessage, cleanPostId]
            );
          } catch (notifErr) {
            console.error('Lỗi gửi thông báo kiểm duyệt bài viết:', notifErr.message);
          }
        }

        // Trừ điểm uy tín khi vi phạm bạo lực
        const cpDeduction = calculateTrustDeduction(
          harmonized.finalLabel || textMod?.label || 'Violence',
          mediaModeration?.decision || (harmonized.isImageViolence ? 'rejected_hold' : 'safe')
        );
        if (cpDeduction > 0 && postRepository.pool) {
          try {
            await applyTrustPenalty({
              pool: postRepository.pool,
              userId: user.id,
              amount: cpDeduction,
              reason: `Đăng bài viết vi phạm: ${harmonized.reason || harmonized.finalLabel}`,
              actionType: 'post_violation',
              contentId: hiddenPost?.id,
            });
          } catch (trustErr) {
            console.error('Lỗi trừ điểm uy tín:', trustErr.message);
          }
        }

        const error = new Error('Nội dung vi phạm tiêu chuẩn bạo lực. Bài viết đã bị ẩn và bạn bị hạn chế đăng bài, bình luận trong 10 phút.');
        error.statusCode = 403;
        error.cooldown = {
          status: 'cooldown',
          cooldown_until: d.toISOString(),
          cooldown_reason: 'Vi phạm bạo lực trong bài viết',
        };
        error.post = hiddenPost;
        throw error;
      }

      const postInput = {
        authorId: user.id,
        content: normalizedContent,
        imageUrl: normalizedImageUrl,
        ...(multiImageResult ? { imageAttachments: multiImageResult.attachments } : {}),
        ...(privacyWasProvided || requestedPrivacy !== 'public' ? { privacy: requestedPrivacy } : {}),
        createdAt: clock(),
      };
      if (normalizedVideoUrl) {
        Object.assign(postInput, {
          mediaType: 'video',
          videoUrl: normalizedVideoUrl,
          videoThumbnailUrl: videoThumbnailUrl || null,
          videoDurationSeconds: Number(videoDurationSeconds),
          videoWidth: videoWidth == null ? null : Number(videoWidth),
          videoHeight: videoHeight == null ? null : Number(videoHeight),
          videoProcessingStatus: mediaModeration?.decision || 'pending_review',
        });
      }
      if (videoModeration?.decision === 'hidden') {
        postInput.aiStatus = 'hidden';
      }
      if (harmonized.aiStatus && harmonized.aiStatus !== 'approved') {
        postInput.aiStatus = harmonized.aiStatus;
      }
      if (harmonized.finalLabel && harmonized.finalLabel !== 'Normal') {
        postInput.aiLabel = harmonized.finalLabel;
        postInput.aiConfidence = harmonized.confidence;
      }
      if (heldModeration) {
        postInput.imageModeration = heldModeration;
      }
      if (normalizedVideoUrl) {
        postInput.videoModeration = mediaModeration;
      }

      const post = await postRepository.createPost(postInput);

      // Trừ điểm uy tín nếu nội dung hoặc hình ảnh vi phạm (Toxic, Hate Speech, NSFW...)
      const normalPostDeduction = calculateTrustDeduction(
        harmonized.finalLabel || textMod?.label || 'Normal',
        mediaModeration?.decision || (harmonized.isImageNsfw ? 'sensitive' : 'safe')
      );
      if (normalPostDeduction > 0 && postRepository.pool) {
        try {
          await applyTrustPenalty({
            pool: postRepository.pool,
            userId: user.id,
            amount: normalPostDeduction,
            reason: `Đăng bài viết vi phạm: ${harmonized.reason || harmonized.finalLabel}`,
            actionType: 'post_violation',
            contentId: post?.id,
          });
        } catch (trustErr) {
          console.error('Lỗi trừ điểm uy tín:', trustErr.message);
        }
      }

      // Tự động gửi thông báo kiểm duyệt về tài khoản khi bài viết bị ẩn do vi phạm
      if (postRepository.pool && harmonized.notificationMessage) {
        const cleanPostId = Number(String(post?.id || '').replace(/\D/g, '')) || null;
        try {
          await postRepository.pool.query(
            `INSERT INTO notifications (recipient_id, actor_id, type, content, target_post_id)
             VALUES ($1, $2, 'ai_moderation', $3, $4)`,
            [user.id, user.id, harmonized.notificationMessage, cleanPostId]
          );
        } catch (notifErr) {
          console.error('Lỗi gửi thông báo kiểm duyệt bài viết:', notifErr.message);
        }
      }

      await moderationHook.afterPostCreated(post);
      return post;
    },

    async listVisiblePosts({ user }) {
      return postRepository.findVisiblePosts({ viewerId: user?.id || null });
    },

    async getVisiblePost({ user, postId }) {
      const role = String(user?.role || '').toLowerCase();
      const isPrivilegedViewer = role === 'admin' || role === 'moderator';
      const post = isPrivilegedViewer && typeof postRepository.findByIdForOwnerAction === 'function'
        ? await postRepository.findByIdForOwnerAction(postId)
        : await postRepository.findById(postId, user?.id || null);
      if (!post) {
        const error = new Error('Bài viết không tồn tại');
        error.statusCode = 404;
        throw error;
      }
      if (post.ai_status !== 'approved' && post.author_id !== user?.id && !isPrivilegedViewer) {
        return {
          id: post.id,
          author_id: post.author_id,
          author: {
            id: post.author_id,
            name: post.author_name || 'Người dùng',
            username: post.author_username || '',
            avatar: post.author_avatar || ''
          },
          content: 'Nội dung bài viết này đã bị ẩn do vi phạm Tiêu chuẩn cộng đồng.',
          ai_status: 'hidden',
          ai_label: post.ai_label || 'Vi phạm chính sách',
          isHardHidden: true,
          isHidden: true,
          created_at: post.created_at,
          comments: []
        };
      }
      return post;
    },

    async editPost({ user, postId, content, imageUrl, imageUrls, privacy, forcePost }) {
      if (!user?.id) {
        const error = new Error('Bạn cần đăng nhập để tiếp tục');
        error.statusCode = 401;
        throw error;
      }

      const existingPost = postRepository.findByIdForOwnerAction
        ? await postRepository.findByIdForOwnerAction(postId)
        : await postRepository.findById(postId, user.id);
      if (!existingPost) {
        const error = new Error('Bài viết không tồn tại');
        error.statusCode = 404;
        throw error;
      }

      if (existingPost.author_id !== user.id) {
        const error = new Error('Bạn không có quyền chỉnh sửa bài viết này');
        error.statusCode = 403;
        throw error;
      }

      if (['pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending', 'rejected_final'].includes(existingPost.image_moderation_status)) {
        const error = new Error('Không thể chỉnh sửa nội dung đang trong quy trình duyệt');
        error.statusCode = 409;
        throw error;
      }

      if (existingPost.ai_status === 'hidden') {
        const error = new Error('Bài viết đang bị ẩn nên không thể chỉnh sửa');
        error.statusCode = 403;
        throw error;
      }
      if (isRestrictedUser(user)) {
        const error = new Error('Tài khoản của bạn đang bị hạn chế');
        error.statusCode = 403;
        throw error;
      }

      let requestedPrivacy = privacy;
      if (requestedPrivacy !== undefined) {
        if (!['public', 'friends', 'only_me', 'private'].includes(requestedPrivacy)) {
          const error = new Error('\u0051\u0075y\u1ec1n ri\u00eang t\u01b0 kh\u00f4ng h\u1ee3p l\u1ec7');
          error.statusCode = 400;
          throw error;
        }
        requestedPrivacy = normalizePostPrivacy(requestedPrivacy);
      }

      const normalizedContent = normalizeText(content);
      if (!normalizedContent) {
        const error = new Error('Nội dung không được để trống');
        error.statusCode = 400;
        throw error;
      }

      const sameContent = normalizedContent === normalizeText(existingPost.content);
      const requestedImages = imageUrls == null ? null : normalizePostImageUrls(imageUrls, imageUrl);
      const existingImages = Array.isArray(existingPost.image_attachments) && existingPost.image_attachments.length
        ? existingPost.image_attachments.map((item) => item.url) : [existingPost.image_url].filter(Boolean);
      const imagesMatch = !requestedImages || JSON.stringify(requestedImages) === JSON.stringify(existingImages);
      const effectiveImageUrl = requestedImages ? requestedImages[0] || null : normalizeImageUrl(imageUrl);
      const sameImage = imagesMatch && effectiveImageUrl === normalizeImageUrl(existingPost.image_url);
      const currentPrivacy = normalizePostPrivacy(existingPost.privacy);
      if (requestedPrivacy !== undefined && sameContent && sameImage && requestedPrivacy !== currentPrivacy
          && typeof postRepository.updatePostPrivacy === 'function') {
        return postRepository.updatePostPrivacy({ postId, authorId: user.id, privacy: requestedPrivacy });
      }

      const textMod = await moderateTextContent(normalizedContent);

      const isImageUnchanged = sameImage && Boolean(effectiveImageUrl);

      const multiEdit = !isImageUnchanged && requestedImages?.length > 1
        ? await moderatePostImages(requestedImages, imageModerationClient) : null;
      const imageModeration = isImageUnchanged
        ? (existingPost.image_moderation_status ? {
            decision: existingPost.image_moderation_status,
            label: existingPost.image_moderation_label || null,
            scores: {
              safe: existingPost.image_moderation_safe,
              nsfw: existingPost.image_moderation_nsfw,
              violence: existingPost.image_moderation_violence,
            },
            thresholds: existingPost.image_moderation_thresholds || {},
            images: [{
              scores: {
                safe: existingPost.image_moderation_safe,
                nsfw: existingPost.image_moderation_nsfw,
                violence: existingPost.image_moderation_violence,
              },
            }],
          } : null)
        : multiEdit ? multiEdit.moderation
          : (effectiveImageUrl && imageModerationClient ? await imageModerationClient(effectiveImageUrl) : null);
      const heldModeration = isImageUnchanged ? imageModeration : holdViolent(imageModeration);

      const harmonized = harmonizeModeration({
        textMod,
        imageModeration: heldModeration,
        contentType: 'post',
      });

      // Nhắc nhở nhẹ nhàng (Friendly Nudge) nếu chỉnh sửa thành từ ngữ tiêu cực hoặc vi phạm
      const isTextViolation = textMod && ['Violence', 'Hate Speech', 'Toxic'].includes(textMod.label);
      const isViolationOrNegative = isTextViolation || harmonized.applyCooldown;

      if (isViolationOrNegative && !forcePost) {
        let nudgeMsg = 'Chúng tôi nhận thấy nội dung chỉnh sửa của bạn có thể chứa từ ngữ tiêu cực hoặc xúc phạm người khác. Bạn có muốn xem lại và chỉnh sửa trước khi lưu không?';
        let warningType = 'toxic';

        if (harmonized.finalLabel === 'Violence') {
          nudgeMsg = 'Chúng tôi nhận thấy nội dung chỉnh sửa của bạn có thể chứa từ ngữ bạo lực hoặc đe dọa người khác. Bạn có muốn xem lại và chỉnh sửa trước khi lưu không?';
          warningType = 'violence';
        } else if (harmonized.finalLabel === 'Hate Speech') {
          nudgeMsg = 'Chúng tôi nhận thấy nội dung chỉnh sửa của bạn có thể chứa ngôn từ mang tính thù ghét hoặc kích động. Bạn có muốn xem lại và chỉnh sửa trước khi lưu không?';
          warningType = 'hate_speech';
        }

        return {
          nudge: true,
          warningType,
          predictedLabel: harmonized.finalLabel || textMod?.label || 'Toxic',
          message: nudgeMsg,
        };
      }

      if (harmonized.applyCooldown) {
        // Cố tình sửa thành bạo lực -> Phạt Cooldown 10 phút và ẩn bài
        const d = new Date(clock().getTime() + harmonized.cooldownMinutes * 60 * 1000);
        if (postRepository.pool) {
          await postRepository.pool.query(
            `UPDATE users
             SET status = 'cooldown', cooldown_until = $1, cooldown_reason = 'Vi phạm bạo lực khi chỉnh sửa bài viết', cooldown_violation_text = $2, updated_at = CURRENT_TIMESTAMP
             WHERE id = $3`,
            [d.toISOString(), normalizedContent || '[Hình ảnh bạo lực]', user.id]
          );
        }

        const hiddenPost = await postRepository.updatePost({
          postId,
          authorId: user.id,
          content: normalizedContent,
          imageUrl: requestedImages ? requestedImages[0] || null : normalizeImageUrl(imageUrl),
          ...(!isImageUnchanged && (multiEdit || existingImages.length > 1) ? { imageAttachments: multiEdit?.attachments || [] } : {}),
          aiStatus: 'hidden',
          aiLabel: harmonized.finalLabel,
          aiConfidence: harmonized.confidence,
          ...(heldModeration ? { imageModeration: heldModeration } : !normalizeImageUrl(imageUrl) ? { imageModeration: { decision: null, label: null, images: [], thresholds: null } } : {}),
        });

        if (postRepository.pool && harmonized.notificationMessage) {
          const cleanPostId = Number(String(hiddenPost?.id || postId || '').replace(/\D/g, '')) || null;
          try {
            await postRepository.pool.query(
              `INSERT INTO notifications (recipient_id, actor_id, type, content, target_post_id)
               VALUES ($1, $2, 'ai_moderation', $3, $4)`,
              [user.id, null, harmonized.notificationMessage, cleanPostId]
            );
          } catch (notifErr) {
            console.error('Lỗi gửi thông báo kiểm duyệt bài viết khi chỉnh sửa:', notifErr.message);
          }
        }

        // Trừ điểm uy tín khi chỉnh sửa thành bạo lực (chỉ trừ phần chênh lệch tăng nặng)
        const prevViolenceDeduction = calculateTrustDeduction(
          existingPost?.ai_label || 'Normal',
          existingPost?.image_moderation_status || 'safe'
        );
        const targetViolenceDeduction = calculateTrustDeduction(
          harmonized.finalLabel || textMod?.label || 'Violence',
          heldModeration?.decision || (harmonized.isImageViolence ? 'rejected_hold' : 'safe')
        );
        const epDeduction = Math.max(0, targetViolenceDeduction - prevViolenceDeduction);
        if (epDeduction > 0 && postRepository.pool) {
          try {
            await applyTrustPenalty({
              pool: postRepository.pool,
              userId: user.id,
              amount: epDeduction,
              reason: `Chỉnh sửa bài viết tăng mức độ vi phạm (${existingPost?.ai_label || 'Normal'} -> ${harmonized.finalLabel})`,
              actionType: 'post_edit_violation',
              contentId: hiddenPost?.id || postId,
            });
          } catch (trustErr) {
            console.error('Lỗi trừ điểm uy tín khi chỉnh sửa:', trustErr.message);
          }
        }

        const error = new Error('Nội dung chỉnh sửa vi phạm tiêu chuẩn bạo lực. Bài viết đã bị ẩn và bạn bị hạn chế đăng bài, bình luận trong 10 phút.');
        error.statusCode = 403;
        error.cooldown = {
          status: 'cooldown',
          cooldown_until: d.toISOString(),
          cooldown_reason: 'Vi phạm bạo lực khi chỉnh sửa bài viết',
        };
        error.post = hiddenPost;
        throw error;
      }

      const post = await postRepository.updatePost({
        postId,
        authorId: user.id,
        content: normalizedContent,
        imageUrl: requestedImages ? requestedImages[0] || null : normalizeImageUrl(imageUrl),
        ...(!isImageUnchanged && (multiEdit || existingImages.length > 1) ? { imageAttachments: multiEdit?.attachments || [] } : {}),
        aiStatus: harmonized.aiStatus,
        aiLabel: harmonized.finalLabel,
        aiConfidence: harmonized.confidence,
        ...(heldModeration
          ? { imageModeration: heldModeration }
          : !normalizeImageUrl(imageUrl)
            ? { imageModeration: { decision: null, label: null, images: [], thresholds: null } }
            : {}),
      });

      if (requestedPrivacy !== undefined && requestedPrivacy !== currentPrivacy
          && typeof postRepository.updatePostPrivacy === 'function') {
        return postRepository.updatePostPrivacy({ postId, authorId: user.id, privacy: requestedPrivacy });
      }

      // Trừ điểm uy tín khi chỉnh sửa vi phạm (chỉ trừ phần chênh lệch nếu nhãn mới nặng hơn)
      const prevDeduction = calculateTrustDeduction(
        existingPost?.ai_label || 'Normal',
        existingPost?.image_moderation_status || 'safe'
      );
      const targetDeduction = calculateTrustDeduction(
        harmonized.finalLabel || textMod?.label || 'Normal',
        heldModeration?.decision || (harmonized.isImageNsfw ? 'sensitive' : 'safe')
      );
      const normalEditDeduction = Math.max(0, targetDeduction - prevDeduction);

      if (normalEditDeduction > 0 && postRepository.pool) {
        try {
          await applyTrustPenalty({
            pool: postRepository.pool,
            userId: user.id,
            amount: normalEditDeduction,
            reason: `Chỉnh sửa bài viết tăng mức độ vi phạm (${existingPost?.ai_label || 'Normal'} -> ${harmonized.finalLabel})`,
            actionType: 'post_edit_violation',
            contentId: post?.id || postId,
          });
        } catch (trustErr) {
          console.error('Lỗi trừ điểm uy tín khi chỉnh sửa:', trustErr.message);
        }
      }

      await moderationHook.afterPostEdited(post);
      return post;
    },

    async deletePost({ user, postId }) {
      if (!user?.id) {
        const error = new Error('Bạn cần đăng nhập để tiếp tục');
        error.statusCode = 401;
        throw error;
      }

      const existingPost = postRepository.findByIdForOwnerAction
        ? await postRepository.findByIdForOwnerAction(postId)
        : await postRepository.findById(postId, user.id);
      if (!existingPost) {
        const error = new Error('Bài viết không tồn tại');
        error.statusCode = 404;
        throw error;
      }

      if (existingPost.image_moderation_status === 'rejected_final') {
        const error = new Error('Bài viết không tồn tại');
        error.statusCode = 404;
        throw error;
      }

      if (existingPost.author_id !== user.id) {
        const error = new Error('Bạn không có quyền xóa bài viết này');
        error.statusCode = 403;
        throw error;
      }

      await postRepository.deletePost({ postId, authorId: user.id });
      return {
        id: String(postId),
        privacy: existingPost.privacy,
        author_id: existingPost.author_id,
        imageModerationStatus: existingPost.image_moderation_status,
      };
    },

    async sharePost({ user, originalPostId, content }) {
      // 1. Kiểm tra đăng nhập
      if (!user?.id) {
        const error = new Error('Bạn cần đăng nhập để chia sẻ bài viết');
        error.statusCode = 401;
        throw error;
      }

      // 2. Kiểm tra tài khoản không bị hạn chế
      if (isRestrictedUser(user)) {
        const error = new Error('Tài khoản của bạn đang bị hạn chế, không thể chia sẻ bài viết');
        error.statusCode = 403;
        throw error;
      }

      // 3. Kiểm tra bài gốc tồn tại và không bị ẩn
      const originalPost = await postRepository.findById(originalPostId, user.id);
      if (!originalPost) {
        const error = new Error('Bài viết gốc không tồn tại');
        error.statusCode = 404;
        throw error;
      }

      if (normalizePostPrivacy(originalPost.privacy) !== 'public') {
        const error = new Error('\u0042\u00e0i vi\u1ebft n\u00e0y kh\u00f4ng th\u1ec3 chia s\u1ebb');
        error.statusCode = 403;
        throw error;
      }

      if (originalPost.ai_status === 'hidden' || ['rejected_admin', 'appeal_pending', 'rejected_final'].includes(originalPost.image_moderation_status)) {
        const error = new Error('Không thể chia sẻ bài viết đã bị ẩn');
        error.statusCode = 403;
        throw error;
      }

      // 4. Thực hiện chia sẻ
      const sharedPost = await postRepository.sharePost({
        sharerId: user.id,
        originalPostId,
        content: (content || '').trim(),
      });

      return sharedPost;
    },

    async togglePinPost({ user, postId, isPinned }) {
      if (!user?.id) {
        const error = new Error('Bạn cần đăng nhập để ghim bài viết');
        error.statusCode = 401;
        throw error;
      }

      const existingPost = postRepository.findByIdForOwnerAction
        ? await postRepository.findByIdForOwnerAction(postId)
        : await postRepository.findById(postId, user.id);

      if (!existingPost || existingPost.image_moderation_status === 'rejected_final') {
        const error = new Error('Bài viết không tồn tại');
        error.statusCode = 404;
        throw error;
      }

      if (String(existingPost.author_id) !== String(user.id)) {
        const error = new Error('Bạn chỉ có thể ghim bài viết trên trang cá nhân của chính mình');
        error.statusCode = 403;
        throw error;
      }

      const nextPinned = isPinned !== undefined ? Boolean(isPinned) : !Boolean(existingPost.is_pinned);

      if (nextPinned) {
        const isHardHiddenByAi = existingPost.ai_status === 'hidden';
        const isHardHiddenByImage = ['pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending', 'rejected_final'].includes(
          existingPost.image_moderation_status
        );
        if (isHardHiddenByAi || isHardHiddenByImage) {
          const error = new Error('Không thể ghim bài viết đang bị ẩn hoặc đang chờ xử lý do vi phạm tiêu chuẩn cộng đồng');
          error.statusCode = 409;
          throw error;
        }
      }

      const updatedPost = await postRepository.setPostPinned({
        postId,
        authorId: user.id,
        isPinned: nextPinned,
      });

      if (!updatedPost) {
        const error = new Error('Không thể cập nhật trạng thái ghim bài viết');
        error.statusCode = 409;
        throw error;
      }

      return updatedPost;
    },
  };
}
