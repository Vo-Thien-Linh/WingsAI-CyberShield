// Dùng API Gateway hoặc trực tiếp FastAPI platform API (cổng 8000).
const API_ROOT = import.meta.env.VITE_FASTAPI_URL || import.meta.env.VITE_API_URL || '';
const API_BASE_URL = `${API_ROOT}/api/v1/auth`;

const STORAGE_KEYS = {
  TOKEN: 'nexussocial_token',
  USER: 'nexussocial_current_user',
  SAVED_ACCOUNTS: 'nexussocial_saved_accounts'
};

function isJwtTokenExpired(token) {
  if (!token || typeof token !== 'string') return true;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const payload = JSON.parse(jsonPayload);
    if (typeof payload?.exp === 'number') {
      return payload.exp * 1000 <= Date.now();
    }
    return false;
  } catch {
    return false;
  }
}

export const authService = {
  // Kiểm tra trạng thái máy chủ FastAPI đã sẵn sàng chưa
  checkHealth: async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    try {
      const fastApiRoot = API_ROOT;
      const res = await fetch(`${fastApiRoot}/api/health`, { signal: controller.signal });
      if (!res.ok) return false;
      const health = await res.json();
      if (Array.isArray(health.services)) {
        return health.services.some((service) => service.port === 8000 && service.status === 'UP');
      }
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  },

  // Lấy danh sách tài khoản đã từng đăng nhập trên trình duyệt này
  getSavedAccounts: () => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SAVED_ACCOUNTS);
      if (data) return JSON.parse(data);
    } catch {
      // fallback
    }
    return [];
  },

  // Lưu tài khoản vào danh sách gợi ý sau khi đăng nhập thành công
  saveAccountToHistory: (user, identifier) => {
    try {
      let accounts = authService.getSavedAccounts();
      accounts = accounts.filter(a => a.identifier !== identifier && a.email !== user.email);
      accounts.unshift({
        identifier: identifier,
        name: user.full_name || user.name,
        email: user.email,
        phone: user.phone || identifier,
        avatar: user.avatar_url || user.avatar || "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400",
        lastLogin: "Vừa xong"
      });
      localStorage.setItem(STORAGE_KEYS.SAVED_ACCOUNTS, JSON.stringify(accounts.slice(0, 5)));
    } catch (err) {
      console.warn("Không thể lưu lịch sử tài khoản:", err);
    }
  },

  // Xóa một tài khoản khỏi danh sách gợi ý
  removeSavedAccount: (identifier) => {
    try {
      let accounts = authService.getSavedAccounts();
      accounts = accounts.filter(a => a.identifier !== identifier);
      localStorage.setItem(STORAGE_KEYS.SAVED_ACCOUNTS, JSON.stringify(accounts));
      return accounts;
    } catch {
      return [];
    }
  },

  // Lấy người dùng đang đăng nhập hiện tại (tự động xóa phiên nếu JWT đã hết hạn)
  getCurrentUser: () => {
    try {
      const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
      if (!token || isJwtTokenExpired(token)) {
        localStorage.removeItem(STORAGE_KEYS.TOKEN);
        localStorage.removeItem(STORAGE_KEYS.USER);
        localStorage.removeItem('nexussocial_user');
        return null;
      }
      const userStr = localStorage.getItem(STORAGE_KEYS.USER);
      if (userStr) {
        return JSON.parse(userStr);
      }
    } catch {
      // fallback
    }
    return null;
  },

  // Cập nhật thông tin người dùng đang đăng nhập vào LocalStorage
  updateCurrentUser: (updatedFields) => {
    try {
      const current = authService.getCurrentUser() || {};
      const updated = { ...current, ...updatedFields };
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(updated));
      return updated;
    } catch (err) {
      console.error("Không thể cập nhật User LocalStorage:", err);
      return null;
    }
  },

  // Xác thực phiên làm việc hiện tại với Backend (FastAPI) để tránh lệch tài khoản
  verifySession: async (expectedToken = authService.getToken()) => {
    const token = expectedToken;
    if (!token) {
      authService.logout();
      return null;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/me`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!response.ok) {
        // Token hết hạn hoặc không hợp lệ -> xóa sạch session cũ
        if (authService.getToken() === token) authService.logout();
        return null;
      }
      const data = await response.json();
      if (authService.getToken() !== token) return null;
      const cdVal = data.cooldown_until || data.cooldownUntil;
      const cdUntil = cdVal ? new Date(cdVal) : null;
      const isExpired = cdUntil && cdUntil <= new Date();
      const user = {
        ...data,
        name: data.full_name || data.name,
        avatar: data.avatar_url || data.avatar,
        isAdmin: data.role === 'ADMIN',
        status: isExpired ? 'active' : (data.status || 'active'),
        cooldown_until: isExpired ? null : (data.cooldown_until || data.cooldownUntil || null),
        cooldownUntil: isExpired ? null : (data.cooldown_until || data.cooldownUntil || null),
        cooldown_reason: isExpired ? null : (data.cooldown_reason || null),
        cooldown_violation_text: isExpired ? null : (data.cooldown_violation_text || null),
        banned_until: data.banned_until || null,
        ban_reason: data.ban_reason || null
      };
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
      return user;
    } catch {
      // Khi mất kết nối tạm thời, lấy user từ localStorage nếu có
      return authService.getCurrentUser();
    }
  },

  // Lấy Token hiện tại (trả về null và dọn sạch nếu token đã hết hạn)
  getToken: () => {
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    if (token && isJwtTokenExpired(token)) {
      localStorage.removeItem(STORAGE_KEYS.TOKEN);
      localStorage.removeItem(STORAGE_KEYS.USER);
      localStorage.removeItem('nexussocial_user');
      return null;
    }
    return token;
  },

  // ĐĂNG NHẬP (Hỗ trợ cả Email HOẶC Số điện thoại)
  login: async (identifier, password, retryCount = 1) => {
    if (!identifier || !identifier.trim() || !password || !password.trim()) {
      throw new Error("Vui lòng nhập đầy đủ thông tin");
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(`${API_BASE_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), password: password.trim() }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const rawText = await response.text();
      let data = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { detail: rawText || `Lỗi máy chủ (${response.status})` };
      }

      if (!response.ok) {
        throw new Error(data.detail || data.message || "Email hoặc mật khẩu không chính xác");
      }

      // Chuẩn hóa object người dùng tương thích Frontend
      const user = {
        ...data.user,
        name: data.user.full_name,
        avatar: data.user.avatar_url,
        isAdmin: data.user.role === 'ADMIN',
        status: data.user.status || 'active',
        cooldown_until: data.user.cooldown_until || null,
        cooldownUntil: data.user.cooldown_until || null,
        cooldown_reason: data.user.cooldown_reason || null,
        cooldown_violation_text: data.user.cooldown_violation_text || null,
        banned_until: data.user.banned_until || null,
        ban_reason: data.user.ban_reason || null
      };

      // Lưu token và user vào LocalStorage
      localStorage.setItem(STORAGE_KEYS.TOKEN, data.access_token);
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));

      // Lưu vào danh sách gợi ý tài khoản đã từng đăng nhập
      authService.saveAccountToHistory(user, identifier.trim());

      return { user, token: data.access_token };
    } catch (err) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError' || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        if (retryCount > 0) {
          // Backend có thể đang nạp AI/CSDL, tự động chờ 1.5s và thử lại
          await new Promise(res => setTimeout(res, 1500));
          return authService.login(identifier, password, retryCount - 1);
        }
        throw new Error("⏳ Máy chủ Backend đang trong quá trình nạp mô hình AI & CSDL. Vui lòng chờ 5 - 10 giây rồi thử lại.");
      }
      throw err;
    }
  },

  // ĐĂNG KÝ TÀI KHOẢN MỚI
  register: async ({ fullName, email, phone, password, confirmPassword, termsAccepted }) => {
    if (termsAccepted !== true) {
      throw new Error('Vui lòng đồng ý điều khoản sử dụng trước khi đăng ký.');
    }
    // 1. Kiểm tra thiếu trường
    if (!fullName || !email || !phone || !password || !confirmPassword) {
      throw new Error("Vui lòng điền đầy đủ tất cả các trường bắt buộc");
    }

    // 2. Kiểm tra độ dài tên hiển thị
    const trimmedName = fullName.trim();
    if (trimmedName.length < 3 || trimmedName.length > 30) {
      throw new Error("Tên hiển thị phải từ 3 - 30 kí tự");
    }

    // 3. Kiểm tra định dạng Email
    const emailPattern = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;
    if (!emailPattern.test(email.trim())) {
      throw new Error("Email bắt buộc đúng định dạng (ten@gmail.com)");
    }

    // 4. Kiểm tra số điện thoại
    const phonePattern = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/;
    if (!phonePattern.test(phone.trim().replace(/\s/g, ''))) {
      throw new Error("Số điện thoại không đúng định dạng hợp lệ (10 chữ số)");
    }

    // 5. Kiểm tra mật khẩu (>=8 kí tự, có hoa, thường, số)
    if (password.length < 8) {
      throw new Error("Mật khẩu bắt buộc 8 kí tự đổ lên có kí tự hoa, thường và số");
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
      throw new Error("Mật khẩu bắt buộc có kí tự hoa, thường và số");
    }

    // 6. Kiểm tra xác nhận mật khẩu
    if (password !== confirmPassword) {
      throw new Error("Mật khẩu xác nhận không khớp");
    }

    const regController = new AbortController();
    const regTimeoutId = setTimeout(() => regController.abort(), 12000);

    try {
      const response = await fetch(`${API_BASE_URL}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: trimmedName,
          email: email.trim(),
          phone: phone.trim(),
          password: password,
          confirm_password: confirmPassword,
          terms_accepted: true
        }),
        signal: regController.signal
      });
      clearTimeout(regTimeoutId);

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Đăng ký thất bại");
      }

      return data;
    } catch (err) {
      clearTimeout(regTimeoutId);
      if (err.name === 'AbortError' || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        throw new Error("⏳ Máy chủ Backend đang trong quá trình nạp mô hình AI & CSDL. Vui lòng chờ 5 - 10 giây rồi thử lại.");
      }
      throw err;
    }
  },

  // XÁC THỰC EMAIL BẰNG MÃ OTP THẬT
  verifyEmail: async (email, otp) => {
    if (!email || !email.trim()) {
      throw new Error("Vui lòng nhập email");
    }
    if (!otp || !otp.trim() || otp.trim().length !== 6) {
      throw new Error("Mã xác thực OTP phải gồm 6 chữ số");
    }

    try {
      const response = await fetch(`${API_BASE_URL}/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), otp: otp.trim() })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || data.message || "Mã xác thực không chính xác hoặc đã hết hạn");
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError' || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        throw new Error("⏳ Máy chủ Backend đang trong quá trình nạp mô hình AI & CSDL. Vui lòng chờ 5 - 10 giây rồi thử lại.");
      }
      throw err;
    }
  },

  // GỬI LẠI MÃ XÁC THỰC OTP QUA GMAIL THẬT
  resendVerificationOtp: async (email) => {
    if (!email || !email.trim()) {
      throw new Error("Vui lòng nhập email");
    }

    try {
      const response = await fetch(`${API_BASE_URL}/resend-verification-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || data.message || "Không thể gửi lại mã OTP");
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError' || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        throw new Error("⏳ Máy chủ Backend đang trong quá trình nạp mô hình AI & CSDL. Vui lòng chờ 5 - 10 giây rồi thử lại.");
      }
      throw err;
    }
  },

  // YÊU CẦU ĐẶT LẠI MẬT KHẨU (GỬI MÃ OTP VỀ GMAIL THẬT)
  forgotPassword: async (identifier) => {
    if (!identifier || !identifier.trim()) {
      throw new Error("Vui lòng nhập email hoặc số điện thoại");
    }

    try {
      const response = await fetch(`${API_BASE_URL}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim() })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || data.message || "Không tìm thấy tài khoản");
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError' || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        throw new Error("⏳ Máy chủ Backend đang trong quá trình nạp mô hình AI & CSDL. Vui lòng chờ 5 - 10 giây rồi thử lại.");
      }
      throw err;
    }
  },

  // XÁC THỰC MÃ OTP QUÊN MẬT KHẨU
  verifyResetOtp: async (identifier, otp) => {
    if (!identifier || !identifier.trim()) {
      throw new Error("Vui lòng nhập email hoặc số điện thoại");
    }
    if (!otp || !otp.trim() || otp.trim().length !== 6) {
      throw new Error("Mã xác thực OTP phải gồm 6 chữ số");
    }

    try {
      const response = await fetch(`${API_BASE_URL}/verify-reset-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          otp: otp.trim()
        })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || data.message || "Mã xác thực không chính xác hoặc đã hết hạn");
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError' || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        throw new Error("⏳ Máy chủ Backend đang trong quá trình nạp mô hình AI & CSDL. Vui lòng chờ 5 - 10 giây rồi thử lại.");
      }
      throw err;
    }
  },

  // ĐẶT LẠI MẬT KHẨU MỚI BẰNG OTP THẬT
  resetPassword: async (identifier, otp, newPassword, confirmPassword) => {
    if (!identifier || !identifier.trim()) {
      throw new Error("Vui lòng nhập email hoặc số điện thoại");
    }
    if (!otp || !otp.trim() || otp.trim().length !== 6) {
      throw new Error("Mã xác thực OTP phải gồm 6 chữ số");
    }
    if (!newPassword || newPassword.length < 8) {
      throw new Error("Mật khẩu mới bắt buộc từ 8 kí tự đổ lên");
    }
    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      throw new Error("Mật khẩu mới bắt buộc có kí tự hoa, thường và số");
    }
    if (newPassword !== confirmPassword) {
      throw new Error("Mật khẩu xác nhận không khớp");
    }

    try {
      const response = await fetch(`${API_BASE_URL}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          otp: otp.trim(),
          new_password: newPassword,
          confirm_password: confirmPassword
        })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || data.message || "Đặt lại mật khẩu thất bại");
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError' || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        throw new Error("⏳ Máy chủ Backend đang trong quá trình nạp mô hình AI & CSDL. Vui lòng chờ 5 - 10 giây rồi thử lại.");
      }
      throw err;
    }
  },

  // ĐĂNG XUẤT
  logout: () => {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER);
    try {
      fetch(`${API_BASE_URL}/logout`, { method: 'POST' }).catch(() => { });
    } catch {
      // ignore
    }
  }
};
