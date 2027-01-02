import { MessageCircle, PhoneMissed, X } from 'lucide-react';
import { DEFAULT_AVATAR } from '../constants/defaults';
import { useTranslation } from '../utils/i18n';

export default function MessageToast({ toast, onOpen, onClose }) {
  const { isEn } = useTranslation();
  if (!toast) return null;

  const isCall = toast.kind === 'call';
  const Icon = isCall ? PhoneMissed : MessageCircle;

  return (
    <aside
      role="status"
      data-testid="message-toast"
      className="fixed top-20 left-4 right-4 sm:left-auto sm:right-6 sm:w-96 animate-slide-up-fade"
    >
      <div className="relative rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl">
        <button
          type="button"
          onClick={onOpen}
          className="w-full p-3.5 pr-11 flex items-center gap-3 text-left rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          <span className="relative shrink-0">
            <img src={toast.avatar || DEFAULT_AVATAR} alt="" className="w-11 h-11 rounded-full object-cover" />
            <span className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full text-white ring-2 ring-white dark:ring-slate-900 flex items-center justify-center ${isCall ? 'bg-rose-500' : 'bg-blue-600'}`}>
              <Icon className="w-3 h-3" />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{toast.title}</span>
            <span className="block text-sm text-slate-600 dark:text-slate-300 line-clamp-2 break-words">{toast.body}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? 'Close' : 'Đóng'}
          className="absolute top-2.5 right-2.5 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
}
