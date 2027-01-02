import { useState } from 'react';
import { useTranslation } from '../utils/i18n';
import { getBrowserNotificationPermission, requestBrowserNotificationPermission } from '../utils/browserNotification';

/** Xin quyền hiện thông báo của trình duyệt (lưu theo từng trình duyệt, không lưu trên máy chủ). */
export default function DesktopNotificationSetting() {
  const { isEn } = useTranslation();
  const [permission, setPermission] = useState(getBrowserNotificationPermission);

  const description = {
    default: isEn
      ? 'Show messages and calls on your computer when you are in another tab or window.'
      : 'Hiện tin nhắn và cuộc gọi trên máy tính khi bạn đang ở tab hoặc cửa sổ khác.',
    granted: isEn
      ? 'On for this browser. You will be alerted when you are in another tab or window.'
      : 'Đã bật trên trình duyệt này. Bạn sẽ được báo khi đang ở tab hoặc cửa sổ khác.',
    denied: isEn
      ? 'Blocked by this browser. Click the icon to the left of the address bar to allow notifications, then reload the page.'
      : 'Trình duyệt đang chặn. Bấm biểu tượng bên trái thanh địa chỉ để cho phép thông báo, rồi tải lại trang.',
    unsupported: isEn ? 'This browser does not support notifications.' : 'Trình duyệt này không hỗ trợ thông báo.',
  }[permission];

  return (
    <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-750">
      <div>
        <h4 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
          {isEn ? 'Desktop notifications' : 'Thông báo trên máy tính'}
        </h4>
        <p className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">{description}</p>
      </div>
      {permission === 'default' && (
        <button
          type="button"
          onClick={async () => setPermission(await requestBrowserNotificationPermission())}
          className="shrink-0 px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition cursor-pointer"
        >
          {isEn ? 'Turn on' : 'Bật'}
        </button>
      )}
    </div>
  );
}
