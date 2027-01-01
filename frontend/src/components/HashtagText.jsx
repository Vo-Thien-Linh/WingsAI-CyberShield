import { splitTextWithMentionsAndHashtags } from '../utils/postComposerExtras.js';

export default function HashtagText({ text, className = '', mentions = null, onOpenProfile = null }) {
  const parts = splitTextWithMentionsAndHashtags(text);
  const mentionMap = new Map(
    (Array.isArray(mentions) ? mentions : [])
      .filter((m) => m && m.username)
      .map((m) => [String(m.username).toLowerCase(), m])
  );

  return (
    <span className={className}>
      {parts.map((part, index) => {
        if (part.type === 'hashtag') {
          return (
            <a
              key={`${part.tag}-${index}`}
              href={`#hashtag/${encodeURIComponent(part.tag)}`}
              className={`${part.className} cursor-pointer hover:text-blue-700 hover:underline`}
              onClick={(event) => {
                event.stopPropagation();
                event.preventDefault();
                window.history.pushState({}, '', `#hashtag/${encodeURIComponent(part.tag)}`);
                window.dispatchEvent(new PopStateEvent('popstate'));
              }}
            >
              {part.value}
            </a>
          );
        }
        if (part.type === 'mention') {
          const matchedUser = mentionMap.get(part.username);
          if (matchedUser && typeof onOpenProfile === 'function') {
            return (
              <button
                key={`mention-${part.username}-${index}`}
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenProfile({
                    id: matchedUser.userId || matchedUser.id,
                    username: matchedUser.username,
                    name: matchedUser.fullName || matchedUser.name || matchedUser.username,
                  });
                }}
                className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                title={matchedUser.fullName || part.value}
              >
                {part.value}
              </button>
            );
          }
          return (
            <span
              key={`mention-${part.username}-${index}`}
              className="font-semibold text-indigo-600 dark:text-indigo-400"
            >
              {part.value}
            </span>
          );
        }
        return <span key={`text-${index}`}>{part.value}</span>;
      })}
    </span>
  );
}
