// Tin nhắn đi qua API Gateway, gateway định tuyến đến FastAPI platform API.
const API_ROOT = import.meta.env.VITE_FASTAPI_URL || import.meta.env.VITE_API_URL || '';
const API_BASE_URL = `${API_ROOT}/api/v1/messages`;

const getAuthHeaders = () => {
  const token = localStorage.getItem('nexussocial_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
};

const hasValidToken = () => {
  const token = localStorage.getItem('nexussocial_token');
  if (!token) return false;
  return token.split('.').length === 3;
};

export const messageService = {
  /**
   * Lấy danh sách cuộc trò chuyện ('accepted' hoặc 'pending')
   */
  async getConversations(tab = 'accepted') {
    if (!hasValidToken()) return null;
    try {
      const url = tab ? `${API_BASE_URL}/conversations?tab=${tab}` : `${API_BASE_URL}/conversations`;
      const res = await fetch(url, {
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Không thể tải danh sách cuộc trò chuyện');
      return await res.json();
    } catch (err) {
      console.warn('Lỗi getConversations:', err.message);
      return null;
    }
  },

  /**
   * Lấy trạng thái hoạt động thực tế (online / last_seen) của danh sách người dùng
   */
  async getUsersOnlineStatus(userIds) {
    if (!hasValidToken() || !Array.isArray(userIds) || userIds.length === 0) return {};
    try {
      const ids = [...new Set(userIds.map(String).filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)))];
      if (ids.length === 0) return {};
      const idsParam = encodeURIComponent(ids.join(','));
      const res = await fetch(`${API_BASE_URL}/users/online-status?user_ids=${idsParam}`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Không thể tải trạng thái hoạt động');
      return await res.json();
    } catch (err) {
      console.warn('Lỗi getUsersOnlineStatus:', err.message);
      return {};
    }
  },

  /**
   * Lấy tin nhắn trong cuộc trò chuyện (tự động cập nhật 'read')
   */
  async getMessages(conversationId) {
    if (!hasValidToken() || !conversationId) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/conversations/${conversationId}`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Không thể tải tin nhắn');
      return await res.json();
    } catch (err) {
      console.warn('Lỗi getMessages:', err.message);
      return null;
    }
  },

  /**
   * Khởi tạo hoặc tìm cuộc trò chuyện với một người dùng (từ profile hoặc danh sách bạn bè)
   */
  async getOrCreateConversation(userId) {
    if (!hasValidToken() || !userId) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/conversations/with/${userId}`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Không thể mở cuộc trò chuyện');
      return await res.json();
    } catch (err) {
      console.warn('Lỗi getOrCreateConversation:', err.message);
      return null;
    }
  },

  /**
   * Tạo nhóm trò chuyện mới (tối thiểu 3 thành viên bao gồm người tạo)
   */
  async createGroup(name, memberIds, avatarUrl = null) {
    if (!hasValidToken()) {
      throw new Error('Bạn chưa đăng nhập');
    }
    const res = await fetch(`${API_BASE_URL}/groups`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        name: (name || '').trim(),
        member_ids: memberIds,
        avatar_url: avatarUrl
      })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Không thể tạo nhóm trò chuyện');
    }
    return await res.json();
  },

  /**
   * Cập nhật thông tin nhóm (tên nhóm, ảnh đại diện)
   */
  async updateGroup(conversationId, { name, avatarUrl } = {}) {
    if (!hasValidToken()) {
      throw new Error('Bạn chưa đăng nhập');
    }
    const body = {};
    if (name !== undefined) body.name = (name || '').trim();
    if (avatarUrl !== undefined) body.avatar_url = avatarUrl;

    const res = await fetch(`${API_BASE_URL}/groups/${conversationId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Không thể cập nhật thông tin nhóm');
    }
    return await res.json();
  },

  /**
   * Thêm thành viên vào nhóm trò chuyện
   */
  async addMembersToGroup(conversationId, memberIds) {
    if (!hasValidToken()) {
      throw new Error('Bạn chưa đăng nhập');
    }
    const res = await fetch(`${API_BASE_URL}/groups/${conversationId}/members`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        member_ids: memberIds
      })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Không thể thêm thành viên vào nhóm');
    }
    return await res.json();
  },

  /**
   * Cập nhật vai trò thành viên nhóm (Bổ nhiệm / Thu hồi Phó nhóm)
   */
  async updateMemberRole(conversationId, targetUserId, role) {
    if (!hasValidToken()) {
      throw new Error('Bạn chưa đăng nhập');
    }
    const res = await fetch(`${API_BASE_URL}/groups/${conversationId}/members/${targetUserId}/role`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ role })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Không thể cập nhật quyền thành viên');
    }
    return await res.json();
  },

  /**
   * Xóa thành viên khỏi nhóm trò chuyện (Kick)
   */
  async removeMember(conversationId, targetUserId) {
    if (!hasValidToken()) {
      throw new Error('Bạn chưa đăng nhập');
    }
    const res = await fetch(`${API_BASE_URL}/groups/${conversationId}/members/${targetUserId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Không thể xóa thành viên khỏi nhóm');
    }
    return await res.json();
  },

  /**
   * Gửi tin nhắn mới tới receiverId hoặc nhóm qua conversationId (hỗ trợ văn bản và đa phương tiện ảnh/link)
   */
  async sendMessage(receiverId, content = '', mediaUrl = null, mediaType = 'text', conversationId = null, replyToId = null) {
    if (!hasValidToken()) {
      throw new Error('Bạn chưa đăng nhập');
    }
    const res = await fetch(`${API_BASE_URL}/send`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        receiver_id: receiverId || null,
        conversation_id: conversationId || null,
        content: (content || '').trim(),
        media_url: mediaUrl,
        media_type: mediaType,
        ...(replyToId ? { reply_to_id: replyToId } : {})
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Không thể gửi tin nhắn do lỗi hệ thống');
    }
    return await res.json();
  },

  /**
   * Thu hồi tin nhắn đã gửi (chỉ người gửi mới có quyền thu hồi)
   */
  async recallMessage(messageId) {
    if (!hasValidToken() || !messageId) {
      throw new Error('Bạn chưa đăng nhập');
    }
    const res = await fetch(`${API_BASE_URL}/messages/${messageId}/recall`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Không thể thu hồi tin nhắn');
    }
    return await res.json();
  },

  /**
   * Thả / đổi cảm xúc cho tin nhắn; truyền reactionType = null để bỏ cảm xúc
   */
  async setMessageReaction(messageId, reactionType) {
    if (!hasValidToken() || !messageId) {
      throw new Error('Bạn chưa đăng nhập');
    }
    const res = await fetch(`${API_BASE_URL}/messages/${messageId}/reaction`, {
      method: reactionType ? 'PUT' : 'DELETE',
      headers: getAuthHeaders(),
      ...(reactionType ? { body: JSON.stringify({ reaction_type: reactionType }) } : {})
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(typeof errData.detail === 'string' ? errData.detail : 'Không thể thả cảm xúc cho tin nhắn');
    }
    return await res.json();
  },

  /**
   * Chặn cuộc trò chuyện
   */
  async blockConversation(conversationId) {
    if (!hasValidToken() || !conversationId) return false;
    try {
      const res = await fetch(`${API_BASE_URL}/conversations/${conversationId}/block`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      return res.ok;
    } catch (err) {
      console.warn('Lỗi blockConversation:', err.message);
      return false;
    }
  },

  /**
   * Bỏ chặn cuộc trò chuyện
   */
  async unblockConversation(conversationId) {
    if (!hasValidToken() || !conversationId) return false;
    try {
      const res = await fetch(`${API_BASE_URL}/conversations/${conversationId}/unblock`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      return res.ok;
    } catch (err) {
      console.warn('Lỗi unblockConversation:', err.message);
      return false;
    }
  },

  /**
   * Đánh dấu đã xem toàn bộ tin nhắn trong hội thoại
   */
  async markRead(conversationId) {
    if (!hasValidToken() || !conversationId) return;
    try {
      await fetch(`${API_BASE_URL}/conversations/${conversationId}/read`, {
        method: 'PUT',
        headers: getAuthHeaders()
      });
    } catch (err) {
      console.warn('Lỗi markRead:', err.message);
    }
  },

  /**
   * Chấp nhận tin nhắn chờ từ người lạ
   */
  async acceptConversation(conversationId) {
    if (!hasValidToken() || !conversationId) return false;
    try {
      const res = await fetch(`${API_BASE_URL}/conversations/${conversationId}/accept`, {
        method: 'PUT',
        headers: getAuthHeaders()
      });
      return res.ok;
    } catch (err) {
      console.warn('Lỗi acceptConversation:', err.message);
      return false;
    }
  },

  /**
   * Từ chối / xóa cuộc trò chuyện chờ
   */
  async declineConversation(conversationId) {
    if (!hasValidToken() || !conversationId) return false;
    try {
      const res = await fetch(`${API_BASE_URL}/conversations/${conversationId}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      return res.ok;
    } catch (err) {
      console.warn('Lỗi declineConversation:', err.message);
      return false;
    }
  },

  /**
   * Lấy trạng thái cuộc gọi video nhóm hiện tại
   */
  async getGroupCallStatus(conversationId) {
    if (!hasValidToken() || !conversationId) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/groups/${conversationId}/call-status`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      console.warn('Lỗi getGroupCallStatus:', err.message);
      return null;
    }
  },

  /**
   * Bắt đầu cuộc gọi nhóm qua REST API (đảm bảo đồng bộ ngay lập tức)
   */
  async startGroupCall(conversationId, callType = 'video') {
    if (!hasValidToken() || !conversationId) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/groups/${conversationId}/start-call`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ call_type: callType })
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      console.warn('Lỗi startGroupCall:', err.message);
      return null;
    }
  },

  /**
   * Tham gia cuộc gọi nhóm qua REST API
   */
  async joinGroupCall(conversationId) {
    if (!hasValidToken() || !conversationId) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/groups/${conversationId}/join-call`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      console.warn('Lỗi joinGroupCall:', err.message);
      return null;
    }
  },

  /**
   * Rời cuộc gọi nhóm qua REST API
   */
  async leaveGroupCall(conversationId) {
    if (!hasValidToken() || !conversationId) return false;
    try {
      const res = await fetch(`${API_BASE_URL}/groups/${conversationId}/leave-call`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      return res.ok;
    } catch (err) {
      console.warn('Lỗi leaveGroupCall:', err.message);
      return false;
    }
  }
};
