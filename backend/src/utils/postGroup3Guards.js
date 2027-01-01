import crypto from 'node:crypto';

const DEFAULT_RATE_LIMIT_MAX = 10;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const DEFAULT_DUPLICATE_WINDOW_MS = 30 * 1000;
const DEFAULT_IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const MIN_IDEMPOTENCY_KEY_LEN = 8;
const MAX_IDEMPOTENCY_KEY_LEN = 128;

export function normalizeIdempotencyKey(rawKey) {
  if (rawKey === null || rawKey === undefined) return null;
  const cleaned = String(rawKey).trim();
  if (!cleaned) return null;
  if (cleaned.length < MIN_IDEMPOTENCY_KEY_LEN || cleaned.length > MAX_IDEMPOTENCY_KEY_LEN) {
    const err = new Error(`Idempotency-Key phải có độ dài từ ${MIN_IDEMPOTENCY_KEY_LEN} đến ${MAX_IDEMPOTENCY_KEY_LEN} ký tự.`);
    err.statusCode = 400;
    throw err;
  }
  if (!/^[a-zA-Z0-9._:-]+$/.test(cleaned)) {
    const err = new Error('Idempotency-Key chỉ được chứa chữ cái, số và các ký tự . _ : -');
    err.statusCode = 400;
    throw err;
  }
  return cleaned;
}

export function buildPostContentFingerprint({ content = '', imageUrl = null, imageUrls = null, videoUrl = null, poll = null }) {
  const normalizedText = String(content || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const mediaList = Array.isArray(imageUrls) && imageUrls.length > 0
    ? imageUrls.map((u) => String(u || '').trim()).filter(Boolean)
    : (imageUrl ? [String(imageUrl).trim()] : []);
  const pollSig = poll && typeof poll === 'object'
    ? `${String(poll.question || '').trim().toLowerCase()}|${(Array.isArray(poll.options) ? poll.options : []).map((o) => String(typeof o === 'string' ? o : o?.text || '').trim().toLowerCase()).join(',')}`
    : '';
  const payload = JSON.stringify({
    text: normalizedText,
    media: mediaList,
    video: videoUrl ? String(videoUrl).trim() : '',
    poll: pollSig,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

const activeGuardStores = new Set();

export function resetAllPostGuardStores() {
  for (const store of activeGuardStores) {
    store.reset();
  }
}

export function createPostGuardStore({
  maxPostsPerWindow = DEFAULT_RATE_LIMIT_MAX,
  rateLimitWindowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
  duplicateWindowMs = DEFAULT_DUPLICATE_WINDOW_MS,
  idempotencyTtlMs = DEFAULT_IDEMPOTENCY_TTL_MS,
  clock = () => Date.now(),
} = {}) {
  const idempotencyRecords = new Map(); // `${userId}:${key}` -> { status: 'pending' | 'done', response, expiresAt }
  const postTimestampsByUser = new Map(); // userId -> number[]
  const recentFingerprintsByUser = new Map(); // userId -> Array<{ hash, at }>

  const pruneExpired = (now) => {
    for (const [k, rec] of idempotencyRecords.entries()) {
      if (rec.expiresAt <= now) idempotencyRecords.delete(k);
    }
  };

  const store = {
    beginIdempotentRequest(userId, key) {
      if (!userId || !key) return { state: 'none' };
      const now = clock();
      pruneExpired(now);
      const mapKey = `${userId}:${key}`;
      const existing = idempotencyRecords.get(mapKey);
      if (existing) {
        if (existing.status === 'pending') {
          return { state: 'in_flight' };
        }
        return { state: 'replay', response: existing.response };
      }
      idempotencyRecords.set(mapKey, {
        status: 'pending',
        response: null,
        expiresAt: now + idempotencyTtlMs,
      });
      return { state: 'acquired' };
    },

    completeIdempotentRequest(userId, key, response) {
      if (!userId || !key) return;
      const now = clock();
      idempotencyRecords.set(`${userId}:${key}`, {
        status: 'done',
        response,
        expiresAt: now + idempotencyTtlMs,
      });
    },

    releaseIdempotentRequest(userId, key) {
      if (!userId || !key) return;
      const mapKey = `${userId}:${key}`;
      const existing = idempotencyRecords.get(mapKey);
      if (existing && existing.status === 'pending') {
        idempotencyRecords.delete(mapKey);
      }
    },

    checkRateLimitAndDuplicate(userId, fingerprint) {
      if (!userId) return { allowed: true };
      const uid = String(userId);
      const now = clock();

      const recentTimes = (postTimestampsByUser.get(uid) || []).filter((ts) => now - ts < rateLimitWindowMs);
      postTimestampsByUser.set(uid, recentTimes);
      if (recentTimes.length >= maxPostsPerWindow) {
        const oldest = recentTimes[0];
        const retryAfterSeconds = Math.max(1, Math.ceil((rateLimitWindowMs - (now - oldest)) / 1000));
        return {
          allowed: false,
          reason: 'rate_limit',
          statusCode: 429,
          retryAfterSeconds,
          message: `Bạn đang đăng bài quá nhanh (tối đa ${maxPostsPerWindow} bài mỗi phút). Vui lòng thử lại sau ${retryAfterSeconds} giây.`,
        };
      }

      if (fingerprint) {
        const recentFps = (recentFingerprintsByUser.get(uid) || []).filter((item) => now - item.at < duplicateWindowMs);
        recentFingerprintsByUser.set(uid, recentFps);
        const dup = recentFps.find((item) => item.hash === fingerprint);
        if (dup) {
          const retryAfterSeconds = Math.max(1, Math.ceil((duplicateWindowMs - (now - dup.at)) / 1000));
          return {
            allowed: false,
            reason: 'duplicate_spam',
            statusCode: 429,
            retryAfterSeconds,
            message: `Bạn vừa đăng nội dung giống hệt trước đó. Vui lòng chờ ${retryAfterSeconds} giây hoặc thay đổi nội dung.`,
          };
        }
      }

      return { allowed: true };
    },

    recordSuccessfulPost(userId, fingerprint) {
      if (!userId) return;
      const uid = String(userId);
      const now = clock();
      const times = (postTimestampsByUser.get(uid) || []).filter((ts) => now - ts < rateLimitWindowMs);
      times.push(now);
      postTimestampsByUser.set(uid, times);

      if (fingerprint) {
        const fps = (recentFingerprintsByUser.get(uid) || []).filter((item) => now - item.at < duplicateWindowMs);
        fps.push({ hash: fingerprint, at: now });
        recentFingerprintsByUser.set(uid, fps);
      }
    },

    reset() {
      idempotencyRecords.clear();
      postTimestampsByUser.clear();
      recentFingerprintsByUser.clear();
    },
  };
  activeGuardStores.add(store);
  return store;
}

/**
 * Computes transparent Newsfeed ranking score balancing:
 * - Recency (fresh posts decay smoothly over 12h half-life)
 * - Engagement (log-dampened reactions, comments, shares)
 * - Author Trust Score (0..100 normalized multiplier)
 */
export function computeFeedRankScore(post, nowMs = Date.now()) {
  const createdMs = new Date(post?.created_at || post?.createdAtIso || post?.createdAt || nowMs).getTime();
  const ageHours = Number.isFinite(createdMs) ? Math.max(0, (nowMs - createdMs) / 3600_000) : 0;
  const recencyScore = 100 / (1 + ageHours / 12);

  const likes = Number(post?.total_reactions ?? post?.totalReactions ?? post?.likes_count ?? post?.likesCount ?? 0) || 0;
  const comments = Number(post?.comments_count ?? post?.commentsCount ?? 0) || 0;
  const shares = Number(post?.shares_count ?? post?.sharesCount ?? 0) || 0;
  const rawEngagement = likes * 1.5 + comments * 3 + shares * 4;
  const engagementScore = Math.log10(1 + Math.max(0, rawEngagement)) * 28;

  const rawTrust = post?.author_trust_score ?? post?.author?.trustScore ?? 80;
  const trustScore = Math.max(0, Math.min(100, Number(rawTrust) || 80));
  const trustMultiplier = 0.75 + (trustScore / 100) * 0.4; // 0.75x (low trust) .. 1.15x (100 trust)

  return Number(((recencyScore + engagementScore) * trustMultiplier).toFixed(4));
}

export function encodeFeedCursor({ createdAt, id, score = null, sort = 'latest' }) {
  const payload = sort === 'ranked'
    ? { s: 'ranked', sc: Number(score || 0), t: String(createdAt || ''), id: String(id || '') }
    : { s: 'latest', t: String(createdAt || ''), id: String(id || '') };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeFeedCursor(rawCursor) {
  if (!rawCursor || typeof rawCursor !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(rawCursor.trim(), 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || !parsed.id) return null;
    return {
      sort: parsed.s === 'ranked' ? 'ranked' : 'latest',
      score: typeof parsed.sc === 'number' ? parsed.sc : null,
      createdAt: parsed.t || '',
      id: String(parsed.id),
    };
  } catch {
    return null;
  }
}

export function paginateAndRankPosts(posts, { sort = 'latest', cursor = null, limit = null, nowMs = Date.now() } = {}) {
  const normalizedSort = String(sort || 'latest').toLowerCase() === 'ranked' ? 'ranked' : 'latest';
  const items = Array.isArray(posts) ? [...posts] : [];

  if (normalizedSort === 'ranked') {
    items.forEach((item) => {
      item._feedScore = computeFeedRankScore(item, nowMs);
    });
    items.sort((a, b) => {
      if (b._feedScore !== a._feedScore) return b._feedScore - a._feedScore;
      const ta = new Date(a.created_at || a.createdAtIso || 0).getTime();
      const tb = new Date(b.created_at || b.createdAtIso || 0).getTime();
      if (tb !== ta) return tb - ta;
      return Number(String(b.id).replace(/\D/g, '')) - Number(String(a.id).replace(/\D/g, ''));
    });
  } else {
    items.sort((a, b) => {
      const ta = new Date(a.created_at || a.createdAtIso || 0).getTime();
      const tb = new Date(b.created_at || b.createdAtIso || 0).getTime();
      if (tb !== ta) return tb - ta;
      return Number(String(b.id).replace(/\D/g, '')) - Number(String(a.id).replace(/\D/g, ''));
    });
  }

  let filtered = items;
  if (cursor) {
    const decoded = decodeFeedCursor(cursor);
    if (!decoded) {
      const err = new Error('Cursor phân trang không hợp lệ');
      err.statusCode = 400;
      throw err;
    }
    const cursorIdx = items.findIndex((p) => String(p.id) === String(decoded.id));
    if (cursorIdx >= 0) {
      filtered = items.slice(cursorIdx + 1);
    } else if (decoded.sort === 'latest' && decoded.createdAt) {
      const cursorTime = new Date(decoded.createdAt).getTime();
      const cursorNumId = Number(String(decoded.id).replace(/\D/g, '')) || 0;
      filtered = items.filter((p) => {
        const pt = new Date(p.created_at || p.createdAtIso || 0).getTime();
        const pid = Number(String(p.id).replace(/\D/g, '')) || 0;
        return pt < cursorTime || (pt === cursorTime && pid < cursorNumId);
      });
    } else if (decoded.sort === 'ranked' && decoded.score != null) {
      filtered = items.filter((p) => (p._feedScore ?? 0) < decoded.score);
    }
  }

  const parsedLimit = limit != null ? Math.min(50, Math.max(1, Number(limit) || 10)) : null;
  if (!parsedLimit) {
    return {
      items: filtered,
      pagination: {
        sort: normalizedSort,
        limit: null,
        hasMore: false,
        nextCursor: null,
      },
    };
  }

  const pageItems = filtered.slice(0, parsedLimit);
  const hasMore = filtered.length > parsedLimit;
  const last = pageItems[pageItems.length - 1] || null;
  const nextCursor = hasMore && last
    ? encodeFeedCursor({
        createdAt: last.created_at || last.createdAtIso || '',
        id: last.id,
        score: last._feedScore ?? null,
        sort: normalizedSort,
      })
    : null;

  return {
    items: pageItems,
    pagination: {
      sort: normalizedSort,
      limit: parsedLimit,
      hasMore,
      nextCursor,
    },
  };
}
