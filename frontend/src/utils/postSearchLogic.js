/**
 * Pure helper for filtering posts by keyword across content, hashtag, and author.
 */

export function filterPostsByQuery(posts, query) {
  const trimmed = (query || '').trim().toLowerCase();
  if (!trimmed) return posts || [];
  return (posts || []).filter((p) => {
    const contentMatch = Boolean(p.content && p.content.toLowerCase().includes(trimmed));
    const tagMatch = Boolean(p.tag && p.tag.toLowerCase().includes(trimmed));
    const tagsMatch = Array.isArray(p.tags)
      && p.tags.some((t) => String(t).toLowerCase().includes(trimmed));
    const authorMatch = Boolean(
      p.author && (
        (p.author.name && p.author.name.toLowerCase().includes(trimmed)) ||
        (p.author.username && p.author.username.toLowerCase().includes(trimmed))
      )
    );
    return contentMatch || tagMatch || tagsMatch || authorMatch;
  });
}
