import { useState } from 'react';
import { Reply, X } from 'lucide-react';
import { REACTIONS } from '../utils/reactionLogic';
import { groupMessageReactions, RECALLED_MESSAGE_TEXT } from '../utils/messageLogic';

/** Bảng 6 cảm xúc nổi phía trên tin nhắn. */
export function MessageReactionPicker({ selected, alignRight, onSelect }) {
  return (
    <div
      role="group"
      aria-label="Chọn cảm xúc cho tin nhắn"
      className={
        'absolute bottom-full mb-1 z-20 flex items-center gap-0.5 p-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-full shadow-lg ' +
        (alignRight ? 'right-0' : 'left-0')
      }
    >
      {REACTIONS.map((reaction) => (
        <button
          key={reaction.id}
          type="button"
          title={reaction.label}
          aria-label={reaction.label}
          aria-pressed={selected === reaction.id}
          onClick={() => onSelect(reaction.id)}
          className={
            'w-8 h-8 flex items-center justify-center text-xl rounded-full transition cursor-pointer hover:scale-125 ' +
            (selected === reaction.id ? 'bg-blue-100 dark:bg-blue-900/50' : '')
          }
        >
          {reaction.emoji}
        </button>
      ))}
    </div>
  );
}

/**
 * Cụm icon cảm xúc đè lên mép dưới bong bóng tin nhắn.
 * Tin của mình: neo góc trái, icon mới đẩy icon cũ sang phải.
 * Tin của người khác: neo góc phải, icon mới đẩy icon cũ sang trái.
 * Rê chuột, focus hoặc chạm vào để xem số lượng và danh sách người đã thả.
 */
export function MessageReactionSummary({ reactions, currentUserId, isMine }) {
  const [showDetails, setShowDetails] = useState(false);
  const groups = groupMessageReactions(reactions, currentUserId);
  if (groups.length === 0) return null;

  const icons = isMine ? [...groups].reverse() : groups;
  return (
    <div
      data-testid="message-reactions"
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={() => setShowDetails(true)}
      onMouseLeave={() => setShowDetails(false)}
      className={'absolute inset-x-0 -bottom-2.5 z-10 px-2 flex pointer-events-none ' + (isMine ? 'justify-start' : 'justify-end')}
    >
      <button
        type="button"
        aria-label={`Cảm xúc: ${groups.map((group) => `${group.label} ${group.count}`).join(', ')}`}
        aria-expanded={showDetails}
        onFocus={() => setShowDetails(true)}
        onBlur={() => setShowDetails(false)}
        className="pointer-events-auto flex items-center -space-x-0.5 whitespace-nowrap text-base leading-none cursor-pointer select-none drop-shadow-sm"
      >
        {icons.map((group) => <span key={group.id}>{group.emoji}</span>)}
      </button>

      {/* Bảng nằm sát cụm icon; nếu rộng hơn bong bóng thì nở vào giữa khung chat thay vì tràn ra mép */}
      {showDetails && (
        <div className={'absolute bottom-full z-30 flex w-max min-w-full ' + (isMine ? 'right-0 justify-start' : 'left-0 justify-end')}>
          <div className="pb-1.5 pointer-events-auto">
            <ul
              data-testid="message-reaction-details"
              className="w-max max-w-60 max-h-48 overflow-y-auto p-2.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg"
            >
              {groups.map((group) => (
                <li key={group.id} className="flex items-start gap-2">
                  <span className="flex items-center gap-1 font-semibold shrink-0">
                    <span className="text-sm leading-none">{group.emoji}</span>
                    {group.count}
                  </span>
                  <span className="min-w-0 break-words">{group.names.join(', ')}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function getReplyExcerpt(replyTo, formatText) {
  if (replyTo.isRecalled) return RECALLED_MESSAGE_TEXT;
  if (replyTo.mediaType === 'image') return `[Hình ảnh] ${replyTo.text}`.trim();
  if (replyTo.mediaType === 'file') return `[Tệp tin] ${replyTo.text}`.trim();
  if (replyTo.mediaType === 'call_log') return `[Cuộc gọi] ${replyTo.text}`.trim();
  return formatText(replyTo.text);
}

/** Trích dẫn tin gốc phía trên tin trả lời; bấm để cuộn tới tin gốc. */
export function MessageReplyQuote({ replyTo, formatText, onJump }) {
  return (
    <button
      type="button"
      onClick={() => onJump(replyTo.id)}
      title="Xem tin nhắn gốc"
      data-testid="message-reply-quote"
      className="max-w-full min-w-0 mb-1 px-3 py-1.5 text-left rounded-xl border-l-4 border-blue-400 bg-slate-100 dark:bg-slate-800/70 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition cursor-pointer"
    >
      <span className="flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
        <Reply className="w-3 h-3 shrink-0" />
        <span className="truncate">{replyTo.isMine ? 'Bạn' : replyTo.senderName}</span>
      </span>
      <span className={'block text-xs text-slate-500 dark:text-slate-400 line-clamp-2 break-words ' + (replyTo.isRecalled ? 'italic' : '')}>
        {getReplyExcerpt(replyTo, formatText)}
      </span>
    </button>
  );
}

/** Thanh "Đang trả lời ..." phía trên ô nhập. */
export function ReplyComposerBar({ replyTo, formatText, onCancel }) {
  return (
    <div className="px-4 pt-3 flex items-center gap-2" data-testid="reply-composer-bar">
      <div className="flex-1 min-w-0 pl-3 border-l-4 border-blue-500">
        <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 truncate">
          Đang trả lời {replyTo.isMine ? 'chính mình' : replyTo.senderName}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{getReplyExcerpt(replyTo, formatText)}</p>
      </div>
      <button
        type="button"
        onClick={onCancel}
        title="Hủy trả lời"
        className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
