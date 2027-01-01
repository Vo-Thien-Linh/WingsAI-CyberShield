import { VALID_ROLES, normalizeRole } from '../../../../backend/src/utils/rbac.js';
import { getTrustTier, getUserTrustHistory } from '../../../../backend/src/services/trustScoreService.js';
import { formatImageModerationForViewer } from '../../../../backend/src/services/imageModerationResponse.js';
import { formatPollForViewer } from '../../../../backend/src/utils/postComposerExtras.js';
import { validateBackendProfileUpdate } from '../../../../backend/src/utils/profileValidation.js';

/**
 * Chuyển đổi dữ liệu user từ DB sang format chuẩn cho Frontend
 */
export function formatUserProfile(row, options = {}) {
  if (!row) return null;
  const { viewerId } = options;
  const isOwner = viewerId === undefined
    ? true
    : Boolean(viewerId && String(viewerId) === String(row.id));
  const showEmail = Boolean(row.show_email);
  const showPhone = Boolean(row.show_phone);

  return {
    id: row.id,
    username: row.username,
    name: row.full_name,
    full_name: row.full_name,
    avatar: row.avatar_url,
    avatar_url: row.avatar_url,
    cover: row.cover_url,
    cover_url: row.cover_url,
    role: row.role,
    isVerified: row.is_verified,
    is_verified: row.is_verified,
    bio: row.bio || '',
    workplace: row.workplace || '',
    jobTitle: row.job_title || '',
    job_title: row.job_title || '',
    location: row.location || '',
    hometown: row.hometown || '',
    education: row.education || '',
    highSchool: row.high_school || '',
    high_school: row.high_school || '',
    relationship: row.relationship_status || '',
    relationship_status: row.relationship_status || '',
    email: (isOwner || showEmail) ? (row.email || '') : '',
    phone: (isOwner || showPhone) ? (row.phone || '') : '',
    show_email: showEmail,
    show_phone: showPhone,
    settings: {
      show_email: showEmail,
      show_phone: showPhone,
    },
    status: row.status,
    cooldown_until: row.cooldown_until,
    cooldownUntil: row.cooldown_until,
    cooldown_reason: row.cooldown_reason,
    banned_until: row.banned_until,
    ban_reason: row.ban_reason,
    postsCount: row.posts_count || 0,
    friendsCount: row.friends_count || 0,
    joinedDate: row.created_at
      ? new Date(row.created_at).toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' })
      : '',
    trustScore: row.trust_score != null ? Number(row.trust_score) : 100,
    trustTier: getTrustTier(row.trust_score != null ? Number(row.trust_score) : 100),
  };
}

export function formatFriend(row) {
  return {
    id: row.id,
    username: row.username,
    name: row.full_name,
    avatar: row.avatar_url,
    avatar_url: row.avatar_url,
    isVerified: row.is_verified,
    bio: row.bio || '',
    location: row.location || '',
  };
}

function formatRelativeTime(createdAt) {
  if (!createdAt) return 'Vừa xong';
  const diff = Date.now() - new Date(createdAt).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  return `${days} ngày trước`;
}

export function createUsersController({ userRepository, pool }) {
  return {
    /**
     * GET /api/users
     * Lấy danh sách toàn bộ người dùng (phân trang, tìm kiếm, lọc vai trò)
     */
    async listUsers(req, res, next) {
      try {
        const { search, role, page, limit } = req.query;
        const result = await userRepository.findAllUsers({ search, role, page, limit });
        res.json({
          success: true,
          data: result.users.map((u) => ({
            id: u.id,
            username: u.username,
            name: u.full_name,
            email: u.email,
            phone: u.phone,
            avatar: u.avatar_url,
            avatar_url: u.avatar_url,
            cover_url: u.cover_url,
            role: u.role,
            status: u.status,
            isVerified: u.is_verified,
            bannedUntil: u.banned_until,
            banReason: u.ban_reason,
            cooldownUntil: u.cooldown_until,
            cooldownReason: u.cooldown_reason,
            createdAt: u.created_at,
            trustScore: u.trust_score != null ? Number(u.trust_score) : 100,
            trustTier: getTrustTier(u.trust_score != null ? Number(u.trust_score) : 100),
          })),
          pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: result.totalPages,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * PATCH /api/users/:userId/role
     * Thay đổi vai trò người dùng (user / moderator / admin)
     */
    async updateRole(req, res, next) {
      try {
        const { userId } = req.params;
        const { role } = req.body;

        if (!role) {
          return res.status(400).json({ success: false, message: 'Vui lòng cung cấp vai trò mới.' });
        }

        const normalizedRole = normalizeRole(role);
        if (!VALID_ROLES.includes(normalizedRole)) {
          return res.status(400).json({
            success: false,
            message: `Vai trò "${role}" không hợp lệ. Chỉ chấp nhận: user, moderator, admin.`,
          });
        }

        const updatedUser = await userRepository.updateUserRole({
          targetUserId: userId,
          newRole: normalizedRole,
          actorId: req.user.id,
        });

        res.json({
          success: true,
          message: `Đã cập nhật vai trò người dùng sang ${normalizedRole}.`,
          data: {
            id: updatedUser.id,
            username: updatedUser.username,
            name: updatedUser.full_name,
            email: updatedUser.email,
            role: updatedUser.role,
            status: updatedUser.status,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * PATCH /api/users/:userId/verification
     * Cấp hoặc thu hồi tích xanh
     */
    async updateVerification(req, res, next) {
      try {
        const { userId } = req.params;
        const { isVerified } = req.body;

        if (typeof isVerified !== 'boolean') {
          return res.status(400).json({ success: false, message: 'isVerified phải là giá trị boolean (true/false).' });
        }

        const updatedUser = await userRepository.updateVerification({
          targetUserId: userId,
          isVerified,
        });

        res.json({
          success: true,
          message: isVerified ? 'Đã cấp tích xanh cho người dùng thành công.' : 'Đã thu hồi tích xanh của người dùng.',
          data: {
            id: updatedUser.id,
            username: updatedUser.username,
            name: updatedUser.full_name,
            email: updatedUser.email,
            role: updatedUser.role,
            status: updatedUser.status,
            isVerified: updatedUser.is_verified,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * PATCH /api/users/:userId/trust-score
     * Quản trị viên tinh chỉnh điểm uy tín cho người dùng (0 - 100)
     */
    async updateTrustScore(req, res, next) {
      try {
        const { userId } = req.params;
        const { trustScore, reason } = req.body || {};

        const numericScore = Number(trustScore);
        if (trustScore === undefined || trustScore === null || trustScore === '' || !Number.isFinite(numericScore) || numericScore < 0 || numericScore > 100) {
          return res.status(400).json({
            success: false,
            message: 'Điểm uy tín phải là số từ 0 đến 100.',
          });
        }

        const updatedUser = await userRepository.updateTrustScore({
          targetUserId: userId,
          trustScore: Math.round(numericScore),
          reason,
          actorId: req.user?.id || null,
        });

        const finalScore = Number(updatedUser.trust_score ?? Math.round(numericScore));
        res.json({
          success: true,
          message: `Đã cập nhật điểm uy tín thành ${finalScore}/100.`,
          data: {
            id: updatedUser.id,
            username: updatedUser.username,
            name: updatedUser.full_name,
            email: updatedUser.email,
            role: updatedUser.role,
            status: updatedUser.status,
            trustScore: finalScore,
            trustTier: getTrustTier(finalScore),
            changeAmount: updatedUser.change_amount ?? 0,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * POST /api/users/:userId/sanction
     * Xử phạt tài khoản (ban, unban, clear_cooldown)
     */
    async updateSanction(req, res, next) {
      try {
        const { userId } = req.params;
        const { action, durationDays, reason } = req.body;

        if (!action || !['ban', 'unban', 'clear_cooldown'].includes(action)) {
          return res.status(400).json({
            success: false,
            message: 'Hành động không hợp lệ. Chỉ chấp nhận: ban, unban, clear_cooldown.',
          });
        }

        if (['ban', 'unban'].includes(action) && req.user.role === 'moderator') {
          return res.status(403).json({
            success: false,
            message: 'Chỉ Quản trị viên (Admin) mới có quyền khóa hoặc mở khóa vĩnh viễn/tạm thời tài khoản.',
          });
        }

        const updatedUser = await userRepository.updateSanctionStatus({
          targetUserId: userId,
          action,
          durationDays,
          reason,
          actorId: req.user.id,
        });

        let message = 'Cập nhật trạng thái xử phạt thành công.';
        if (action === 'ban') {
          message = durationDays
            ? `Đã khóa tài khoản tạm thời trong ${durationDays} ngày.`
            : 'Đã khóa tài khoản vĩnh viễn.';
        } else if (action === 'unban') {
          message = 'Đã mở khóa tài khoản thành công.';
        } else if (action === 'clear_cooldown') {
          message = 'Đã gỡ án phạt oan. Người dùng có thể đăng bài và bình luận ngay lập tức.';
        }

        res.json({
          success: true,
          message,
          data: {
            id: updatedUser.id,
            username: updatedUser.username,
            name: updatedUser.full_name,
            email: updatedUser.email,
            role: updatedUser.role,
            status: updatedUser.status,
            isVerified: updatedUser.is_verified,
            bannedUntil: updatedUser.banned_until,
            banReason: updatedUser.ban_reason,
            cooldownUntil: updatedUser.cooldown_until,
            cooldownReason: updatedUser.cooldown_reason,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * GET /api/users/:userId/profile
     * Lấy thông tin trang cá nhân
     */
    async getProfile(req, res, next) {
      try {
        const { userId } = req.params;
        const viewerId = req.user?.id || null;
        const row = await userRepository.findProfileById(userId, viewerId);

        if (!row) {
          return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng' });
        }

        res.json({ success: true, data: formatUserProfile(row, { viewerId }) });
      } catch (err) {
        next(err);
      }
    },

    /**
     * PATCH /api/users/:userId/profile
     * Cập nhật thông tin trang cá nhân
     */
    async updateProfile(req, res, next) {
      try {
        const { userId } = req.params;

        if (req.user.id !== userId) {
          return res.status(403).json({ success: false, message: 'Không có quyền chỉnh sửa trang cá nhân của người khác' });
        }

        const validation = validateBackendProfileUpdate(req.body || {});
        if (!validation.valid) {
          return res.status(400).json({
            success: false,
            message: validation.message || 'Thông tin hồ sơ không hợp lệ',
            errors: validation.errors,
          });
        }

        const updated = await userRepository.updateProfile(userId, validation.sanitized);

        if (!updated) {
          return res.status(400).json({ success: false, message: 'Không có trường nào được cập nhật' });
        }

        res.json({ success: true, data: formatUserProfile(updated), message: 'Đã cập nhật thông tin cá nhân' });
      } catch (err) {
        next(err);
      }
    },

    /**
     * GET /api/users/:userId/friends
     * Lấy danh sách bạn bè
     */
    async getFriends(req, res, next) {
      try {
        const { userId } = req.params;
        const limit = parseInt(req.query.limit, 10) || 6;
        const friends = await userRepository.findFriends(userId, limit);

        res.json({ success: true, data: friends.map(formatFriend) });
      } catch (err) {
        next(err);
      }
    },

    /**
     * GET /api/users/:userId/posts
     * Lấy bài viết của người dùng
     */
    async getUserPosts(req, res, next) {
      try {
        const { userId } = req.params;
        const viewerId = req.user?.id || null;
        const posts = await userRepository.findUserPosts(userId, viewerId);
        const now = new Date();
        const visiblePosts = posts.filter((p) => {
          if (p?.publish_status !== 'scheduled') return true;
          if (p.scheduled_at && new Date(p.scheduled_at) <= now) return true;
          return Boolean(viewerId && String(p.author_id) === String(viewerId));
        });

        const formatted = visiblePosts.map((p) => {
          const rawImageModeration = p.imageModeration || (p.image_moderation_status ? {
            status: p.image_moderation_status,
            label: p.image_moderation_label || null,
            scores: { safe: p.image_moderation_safe, nsfw: p.image_moderation_nsfw, violence: p.image_moderation_violence },
            thresholds: p.image_moderation_thresholds || null,
            appealedAt: p.image_moderation_appealed_at || null,
          } : null);

          return {
            id: String(p.id),
            author: {
              id: p.author_id,
              name: p.full_name,
              username: p.username,
              avatar: p.avatar_url,
              isVerified: p.is_verified,
            },
            content: p.content,
            image: p.image_url || null,
            privacy: p.privacy || 'public',
            imageModeration: formatImageModerationForViewer(rawImageModeration, 'post', p.author_id, viewerId),
            image_moderation_status: p.image_moderation_status || null,
            createdAt: p.created_at,
            likesCount: p.likes_count || 0,
            commentsCount: p.comments_count || 0,
            sharesCount: p.shares_count || 0,
            isLiked: p.my_reaction != null,
            myReaction: p.my_reaction || null,
            reactionCounts: p.reaction_counts || {},
            isSaved: Boolean(p.isSaved || p.is_saved),
            isPinned: Boolean(p.is_pinned || p.isPinned) && p.ai_status !== 'hidden' && !['pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending', 'rejected_final'].includes(p.image_moderation_status),
            pinnedAt: (Boolean(p.is_pinned || p.isPinned) && p.ai_status !== 'hidden') ? (p.pinned_at || p.pinnedAt || null) : null,
            ai_status: p.ai_status || 'approved',
            ai_label: p.ai_label || 'Normal',
            moderationStatus: p.ai_status || 'approved',
            aiStatus: {
              label: p.ai_label || 'Normal',
              confidence: parseFloat(p.ai_confidence) || 0.99,
              status: p.ai_status || 'approved',
            },
            aiStatusValue: p.ai_status || 'approved',
            ...(p.feeling ? { feeling: p.feeling } : {}),
            ...(p.location ? { location: p.location } : {}),
            ...(Array.isArray(p.mentions) && p.mentions.length > 0 ? { mentions: p.mentions } : {}),
            ...(p.poll ? { poll: formatPollForViewer(p.poll, viewerId) } : {}),
            ...(p.link_preview ? { linkPreview: p.link_preview } : {}),
            ...(p.scheduled_at ? { scheduledAt: p.scheduled_at } : {}),
            ...(p.publish_status && p.publish_status !== 'published' ? { publishStatus: p.publish_status } : {}),
            ...(p.comment_permission && p.comment_permission !== 'everyone' ? { commentPermission: p.comment_permission } : {}),
            ...(Array.isArray(p.image_alt_texts) && p.image_alt_texts.length > 0 ? { imageAltTexts: p.image_alt_texts } : {}),
            ...(p.edited_at ? { isEdited: true, editedAt: p.edited_at } : {}),
            comments: (p.comments || []).map((c) => ({
              id: String(c.id),
              parentId: c.parentId ? String(c.parentId) : (c.parent_id ? String(c.parent_id) : null),
              parent_id: c.parentId ? String(c.parentId) : (c.parent_id ? String(c.parent_id) : null),
              author: {
                id: c.author?.id ?? c.author_id,
                name: c.author?.name || c.full_name || 'Người dùng',
                username: c.author?.username || c.username,
                avatar: c.author?.avatar || c.avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200',
                isVerified: Boolean(c.author?.isVerified || c.author?.is_verified),
                is_verified: Boolean(c.author?.isVerified || c.author?.is_verified),
              },
              content: c.content,
              image: c.image || c.image_url || null,
              imageModeration: formatImageModerationForViewer(c.imageModeration || (c.image_moderation_status ? {
                status: c.image_moderation_status,
                scores: { safe: c.image_moderation_safe, nsfw: c.image_moderation_nsfw, violence: c.image_moderation_violence },
                thresholds: c.image_moderation_thresholds || null,
                appealedAt: c.image_moderation_appealed_at || null,
              } : null), 'comment', c.author?.id ?? c.author_id, viewerId),
              image_label: c.image_label || c.imageLabel || null,
              imageLabel: c.image_label || c.imageLabel || null,
              is_hidden: Boolean(c.is_hidden || c.isHidden),
              isHidden: Boolean(c.is_hidden || c.isHidden),
              is_soft_hidden: Boolean(c.is_soft_hidden || c.isSoftHidden),
              isSoftHidden: Boolean(c.is_soft_hidden || c.isSoftHidden),
              ai_label: c.ai_label || c.aiLabel || 'Normal',
              aiLabel: c.ai_label || c.aiLabel || 'Normal',
              ai_status: c.ai_status || c.aiStatus || 'approved',
              aiStatus: c.ai_status || c.aiStatus || 'approved',
              reactionCounts: c.reactionCounts || { like: 0, love: 0, haha: 0, wow: 0, sad: 0, angry: 0 },
              totalReactions: Number(c.totalReactions || 0),
              myReaction: c.myReaction || null,
              ...(Array.isArray(c.mentions) && c.mentions.length > 0 ? { mentions: c.mentions } : {}),
              ...((c.linkPreview || c.link_preview) ? { linkPreview: c.linkPreview || c.link_preview } : {}),
              ...((c.editedAt || c.edited_at) ? { isEdited: true, editedAt: c.editedAt || c.edited_at } : {}),
              time: formatRelativeTime(c.created_at),
              createdAt: c.created_at,
            })),
            originalPost: p.original_post_id && p.orig_id ? {
              id: String(p.orig_id),
              content: p.orig_content,
              image: p.orig_image_url || null,
              createdAt: p.orig_created_at,
              likesCount: Number(p.orig_likes_count || 0),
              commentsCount: Number(p.orig_comments_count || 0),
              sharesCount: Number(p.orig_shares_count || 0),
              author: {
                id: p.orig_author_id,
                name: p.orig_author_name,
                username: p.orig_author_username,
                avatar: p.orig_author_avatar,
                isVerified: p.orig_author_is_verified,
              },
              privacy: p.orig_privacy || 'public',
            } : null,
          };
        });

        res.json({ success: true, data: formatted });
      } catch (err) {
        next(err);
      }
    },

    /**
     * GET /api/users/:userId/trust-history
     * Lấy lịch sử điểm uy tín
     */
    async getTrustHistory(req, res, next) {
      try {
        const { userId } = req.params;
        const requesterId = req.user?.id;
        const requesterRole = req.user?.role;

        if (userId !== requesterId && requesterRole !== 'admin') {
          return res.status(403).json({ success: false, message: 'Bạn không có quyền xem lịch sử điểm uy tín này.' });
        }

        const history = await getUserTrustHistory({ pool, userId, limit: 30 });
        res.json({ success: true, data: history });
      } catch (err) {
        next(err);
      }
    },
  };
}

