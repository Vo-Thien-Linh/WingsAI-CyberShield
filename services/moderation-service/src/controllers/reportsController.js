export function createReportsController({ reportRepository, postRepository }) {
  return {
    /**
     * GET /api/reports
     * Lấy danh sách báo cáo
     */
    async listReports(req, res, next) {
      try {
        const reports = await reportRepository.findAllReports();
        res.json({ success: true, data: reports });
      } catch (err) {
        next(err);
      }
    },

    /**
     * POST /api/reports
     * Gửi báo cáo người dùng mới
     */
    async createReport(req, res, next) {
      try {
        const {
          targetType,
          targetId,
          targetAuthor,
          contentExcerpt,
          reason,
          reasonLabel,
          details,
          targetModality,
          target_modality,
        } = req.body;
        const reporterId = req.user.id;
        if (postRepository && ['post', 'comment'].includes(targetType)) {
          let visiblePostId = targetId;
          if (targetType === 'comment') {
            const parent = await postRepository.pool.query('SELECT post_id, author_id FROM comments WHERE id = $1', [targetId]);
            if (parent.rows[0]?.author_id && String(parent.rows[0].author_id) === String(reporterId)) {
              const error = new Error('Bạn không thể tự báo cáo bình luận của chính mình');
              error.statusCode = 400;
              throw error;
            }
            visiblePostId = parent.rows[0]?.post_id;
          }
          const visiblePost = visiblePostId
            ? await postRepository.findById(visiblePostId, reporterId)
            : null;
          if (!visiblePost) {
            const error = new Error('\u0042\u00e0i vi\u1ebft kh\u00f4ng t\u1ed3n t\u1ea1i');
            error.statusCode = 404;
            throw error;
          }
          if (targetType === 'post' && String(visiblePost.author_id) === String(reporterId)) {
            const error = new Error('Bạn không thể tự báo cáo bài viết của chính mình');
            error.statusCode = 400;
            throw error;
          }
        }
        const authenticatedReporter = {
          id: req.user.id,
          name: req.user.full_name,
          avatar: req.user.avatar_url,
        };

        const result = await reportRepository.createReport({
          reporterId,
          reporter: authenticatedReporter,
          targetType,
          targetId,
          targetAuthor,
          contentExcerpt,
          reason,
          reasonLabel,
          details,
          targetModality: targetModality || target_modality || 'both',
        });

        const message = result.fromDb
          ? 'Đã lưu báo cáo thành công vào CSDL PostgreSQL!'
          : 'Đã gửi báo cáo thành công!';

        res.json({
          success: true,
          message,
          data: result.data,
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * PATCH /api/reports/:id
     * Xử lý giải quyết báo cáo
     */
    async resolveReport(req, res, next) {
      try {
        const { id } = req.params;
        const {
          status,
          adminNotes,
          newLabel,
          oldLabel,
          newImageLabel,
          oldImageLabel,
          textAction,
          imageAction,
          rawText,
        } = req.body;
        const reviewerId = req.user?.id || null;

        if (!['resolved_violation', 'dismissed'].includes(status)) {
          return res.status(400).json({
            success: false,
            message: 'Trạng thái xử lý báo cáo không hợp lệ (chỉ chấp nhận resolved_violation hoặc dismissed).',
          });
        }

        if (String(id).startsWith('group-report:')) {
          const groupReportId = String(id).slice('group-report:'.length);
          const report = await reportRepository.resolveGroupEscalation({
            id: groupReportId,
            status,
            adminNotes,
            reviewerId,
          });
          return res.json({
            success: true,
            message: status === 'resolved_violation'
              ? 'Admin tổng đã xác nhận vi phạm và ghi nhận kết quả xử lý báo cáo nhóm.'
              : 'Admin tổng đã bác bỏ báo cáo nhóm và ghi nhận quyết định.',
            data: report,
          });
        }

        const { report, overrideLog, overrideLogs, finalNewLabel } = await reportRepository.updateReportStatus({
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
          rawText,
        });

        if (status === 'resolved_violation') {
          if (req.user?.full_name) {
            if (overrideLog) overrideLog.adminName = req.user.full_name;
            if (Array.isArray(overrideLogs)) {
              overrideLogs.forEach(l => { l.adminName = req.user.full_name; });
            }
          }
          return res.json({
            success: true,
            message: `Xác nhận vi phạm: Đã cập nhật nhãn vi phạm và lưu nhật ký vào CSDL PostgreSQL thành công!`,
            data: report,
            overrideLog,
            overrideLogs,
          });
        } else {
          return res.json({
            success: true,
            message: 'Báo cáo sai / không vi phạm: Đã bác bỏ báo cáo và giữ nguyên nhãn ban đầu!',
            data: report,
          });
        }
      } catch (err) {
        next(err);
      }
    },
  };
}
