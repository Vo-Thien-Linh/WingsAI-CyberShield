/**
 * Thông báo của trình duyệt / hệ điều hành, dùng khi người dùng đang ở tab hoặc cửa sổ khác.
 */
const getNotificationApi = () => (typeof window !== 'undefined' ? window.Notification : undefined);

// 'unsupported' | 'default' | 'granted' | 'denied'
export function getBrowserNotificationPermission() {
  return getNotificationApi()?.permission || 'unsupported';
}

export async function requestBrowserNotificationPermission() {
  const api = getNotificationApi();
  if (!api) return 'unsupported';
  try {
    return await api.requestPermission();
  } catch {
    return getBrowserNotificationPermission();
  }
}

export function isPageInBackground() {
  return document.visibilityState === 'hidden' || !document.hasFocus();
}

export function showBrowserNotification({ title, onClick, ...options }) {
  if (getBrowserNotificationPermission() !== 'granted') return null;
  try {
    const Api = getNotificationApi();
    // Âm thanh do ứng dụng tự phát theo cài đặt của người dùng nên tắt tiếng của hệ điều hành.
    const notification = new Api(title, { silent: true, renotify: true, ...options });
    notification.onclick = () => {
      window.focus();
      notification.close();
      onClick?.();
    };
    return notification;
  } catch {
    // Chrome trên Android không cho tạo Notification trực tiếp từ trang
    return null;
  }
}
