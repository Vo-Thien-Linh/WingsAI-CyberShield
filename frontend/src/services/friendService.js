// Requests go through the API Gateway to the platform API.
const API_ROOT = import.meta.env.VITE_FASTAPI_URL || import.meta.env.VITE_API_URL || '';
const API_BASE_URL = `${API_ROOT}/api/v1/friends`;

const hasValidToken = () => {
  const token = localStorage.getItem('nexussocial_token');
  if (!token) return false;
  return token.split('.').length === 3;
};

const getAuthHeaders = () => {
  const token = localStorage.getItem('nexussocial_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
};

// Bộ nhớ cache tạm thời trong phiên để render 0ms ngay khi mở tab Bạn bè
const memoryCache = {
  requests: null,
  friends: {},
  suggestions: null
};

export const friendService = {
  clearCache() {
    memoryCache.requests = null;
    memoryCache.friends = {};
    memoryCache.suggestions = null;
  },

  /**
   * Lấy danh sách lời mời kết bạn nhận được
   */
  async getFriendRequests(force = false) {
    if (!hasValidToken()) return null;
    if (!force && memoryCache.requests) return memoryCache.requests;

    try {
      const res = await fetch(`${API_BASE_URL}/requests`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Không thể tải lời mời kết bạn');
      const data = await res.json();
      memoryCache.requests = data;
      return data;
    } catch (err) {
      console.warn('Lỗi gọi API getFriendRequests:', err.message);
      return null;
    }
  },

  /**
   * Lấy danh sách tất cả bạn bè chính thức (tối ưu tốc độ cao)
   */
  async getFriendsList(search = '', force = false) {
    if (!hasValidToken()) return null;
    const cacheKey = search || '__all__';
    if (!force && memoryCache.friends[cacheKey]) return memoryCache.friends[cacheKey];

    try {
      const searchParam = search ? `?search=${encodeURIComponent(search)}` : '';
      const res = await fetch(`${API_BASE_URL}/list${searchParam}`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Không thể tải danh sách bạn bè');
      const data = await res.json();
      memoryCache.friends[cacheKey] = data;
      return data;
    } catch (err) {
      console.warn('Lỗi gọi API getFriendsList:', err.message);
      return null;
    }
  },

  /**
   * Lấy danh sách gợi ý kết bạn thông minh (Friends of Friends)
   */
  async getFriendSuggestions(limit = 20, force = false) {
    if (!hasValidToken()) return null;
    if (!force && memoryCache.suggestions) return memoryCache.suggestions;

    try {
      const res = await fetch(`${API_BASE_URL}/suggestions?limit=${limit}`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Không thể tải gợi ý kết bạn');
      const data = await res.json();
      memoryCache.suggestions = data;
      return data;
    } catch (err) {
      console.warn('Lỗi gọi API getFriendSuggestions:', err.message);
      return null;
    }
  },

  async getFollowingIds() {
    if (!hasValidToken()) return null;
    const res = await fetch(`${API_BASE_URL}/following`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Không thể tải danh sách đang theo dõi');
    const data = await res.json();
    return Array.isArray(data) ? data.map(String) : [];
  },

  async getFollowerIds() {
    if (!hasValidToken()) return null;
    const res = await fetch(`${API_BASE_URL}/followers`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Không thể tải danh sách người theo dõi');
    const data = await res.json();
    return Array.isArray(data) ? data.map(String) : [];
  },

  async getFollowStatus(targetUserId) {
    if (!hasValidToken()) return { is_following: false, followers_count: 0, following_count: 0 };
    try {
      const res = await fetch(`${API_BASE_URL}/follow-status/${targetUserId}`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) return { is_following: false, followers_count: 0, following_count: 0 };
      return await res.json();
    } catch {
      return { is_following: false, followers_count: 0, following_count: 0 };
    }
  },

  async followUser(targetUserId) {
    friendService.clearCache();
    const res = await fetch(`${API_BASE_URL}/follow/${targetUserId}`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Không thể theo dõi người dùng');
    return data;
  },

  async unfollowUser(targetUserId) {
    friendService.clearCache();
    const res = await fetch(`${API_BASE_URL}/follow/${targetUserId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Không thể bỏ theo dõi người dùng');
    return data;
  },

  /**
   * Gửi lời mời kết bạn
   */
  async sendFriendRequest(targetUserId) {
    friendService.clearCache();
    const res = await fetch(`${API_BASE_URL}/request/${targetUserId}`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Không thể gửi lời mời kết bạn');
    return data;
  },

  /**
   * Chấp nhận lời mời kết bạn
   */
  async acceptFriendRequest(requestId) {
    friendService.clearCache();
    const res = await fetch(`${API_BASE_URL}/accept/${requestId}`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Không thể đồng ý kết bạn');
    return data;
  },

  /**
   * Từ chối / Xóa lời mời kết bạn
   */
  async rejectFriendRequest(requestId) {
    friendService.clearCache();
    const res = await fetch(`${API_BASE_URL}/reject/${requestId}`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Không thể xóa lời mời');
    return data;
  },

  /**
   * Thu hồi lời mời kết bạn đã gửi
   */
  async cancelSentRequest(targetUserId) {
    friendService.clearCache();
    const res = await fetch(`${API_BASE_URL}/cancel/${targetUserId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Không thể thu hồi lời mời');
    return data;
  },

  /**
   * Hủy kết bạn (Unfriend)
   */
  async unfriend(targetUserId) {
    friendService.clearCache();
    const res = await fetch(`${API_BASE_URL}/${targetUserId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Không thể hủy kết bạn');
    return data;
  },

  /**
   * Lấy trạng thái quan hệ với 1 tài khoản
   */
  async getFriendshipStatus(targetUserId) {
    try {
      const res = await fetch(`${API_BASE_URL}/status/${targetUserId}`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) return { status: 'none' };
      return await res.json();
    } catch {
      return { status: 'none' };
    }
  }
};
