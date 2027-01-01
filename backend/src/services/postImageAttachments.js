export const MAX_POST_IMAGES = 5;

export function normalizePostImageUrls(imageUrls, imageUrl = null) {
  if (imageUrls == null) return typeof imageUrl === 'string' && imageUrl.trim() ? [imageUrl.trim()] : [];
  if (!Array.isArray(imageUrls) || imageUrls.length > MAX_POST_IMAGES ||
      imageUrls.some((url) => typeof url !== 'string' || !url.trim())) {
    const error = new Error('Mỗi bài viết được đính kèm tối đa 5 ảnh hợp lệ.');
    error.statusCode = 400;
    throw error;
  }
  return [...new Set(imageUrls.map((url) => url.trim()))];
}

export async function moderatePostImages(urls, moderate) {
  if (!urls.length) return { moderation: null, attachments: [] };
  const attachments = [];
  for (const url of urls) {
    const result = typeof moderate === 'function' ? await moderate(url) : null;
    const valid = ['safe', 'sensitive', 'pending_review', 'rejected', 'rejected_hold'].includes(result?.decision);
    attachments.push({ url, moderation: valid ? result : { decision: 'pending_review', failed: true } });
  }
  const priority = { safe: 0, sensitive: 1, pending_review: 2, rejected: 3, rejected_hold: 3 };
  const winner = attachments.reduce((a, b) =>
    (priority[b.moderation.decision] ?? 2) > (priority[a.moderation.decision] ?? 2) ? b : a
  ).moderation;
  return {
    attachments,
    moderation: {
      ...winner,
      scores: winner.scores || winner.images?.[0]?.scores || null,
      images: attachments.map(({ moderation: item }) => ({
        decision: item.decision, scores: item.scores || item.images?.[0]?.scores || null
      }))
    }
  };
}
