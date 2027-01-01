import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_FEELING_LEN = 100;
const MAX_LOCATION_LEN = 150;
const MAX_MENTIONS = 20;
const MAX_POLL_OPTIONS = 4;
const MIN_POLL_OPTIONS = 2;
const MAX_POLL_TEXT_LEN = 120;
const MAX_SCHEDULE_DAYS = 30;
const LINK_PREVIEW_TIMEOUT_MS = 3500;
const LINK_PREVIEW_MAX_BYTES = 128 * 1024;

function fail(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function normalizeFeeling(value) {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_FEELING_LEN);
}

export function normalizeLocation(value) {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_LOCATION_LEN);
}

/**
 * Extracts unique @username mentions from post text (ignores email addresses).
 */
export function extractMentionUsernames(content) {
  if (!content || typeof content !== 'string') return [];
  const regex = /(?:^|[\s([{"'])@([a-zA-Z0-9._]{2,32})\b/g;
  const seen = new Set();
  const usernames = [];
  let match;
  while ((match = regex.exec(content)) !== null) {
    const uname = match[1].toLowerCase();
    if (!seen.has(uname)) {
      seen.add(uname);
      usernames.push(uname);
      if (usernames.length >= MAX_MENTIONS) break;
    }
  }
  return usernames;
}

export function normalizeMentions(mentions) {
  if (!Array.isArray(mentions) || mentions.length === 0) return [];
  const seen = new Set();
  const out = [];
  for (const item of mentions) {
    if (!item || typeof item !== 'object') continue;
    const userId = item.userId ? String(item.userId).trim() : '';
    const username = item.username ? String(item.username).trim().replace(/^@/, '') : '';
    const fullName = item.fullName ? String(item.fullName).trim() : (item.name ? String(item.name).trim() : username);
    if (!userId && !username) continue;
    const key = userId || username.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...(userId ? { userId } : {}),
      username,
      fullName: fullName || username,
    });
    if (out.length >= MAX_MENTIONS) break;
  }
  return out;
}

export function normalizePollInput(poll, now = new Date()) {
  if (poll === null || poll === undefined) return null;
  if (typeof poll !== 'object') throw fail('Dữ liệu khảo sát không hợp lệ', 400);

  const rawOptions = Array.isArray(poll.options) ? poll.options : [];
  const seenText = new Set();
  const cleanOptions = [];
  for (const opt of rawOptions) {
    const rawText = typeof opt === 'string' ? opt : opt?.text;
    const text = String(rawText || '').trim().slice(0, MAX_POLL_TEXT_LEN);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seenText.has(key)) continue;
    seenText.add(key);
    cleanOptions.push({
      id: `opt_${cleanOptions.length + 1}`,
      text,
      votes: [],
    });
    if (cleanOptions.length >= MAX_POLL_OPTIONS) break;
  }

  if (cleanOptions.length < MIN_POLL_OPTIONS) {
    throw fail('Khảo sát cần ít nhất 2 lựa chọn khác nhau', 400);
  }

  const question = String(poll.question || '').trim().slice(0, 200);
  const rawHours = Number(poll.durationHours);
  const durationHours = Number.isFinite(rawHours) && rawHours >= 1 && rawHours <= 168 ? Math.round(rawHours) : 24;
  const expiresAt = new Date(now.getTime() + durationHours * 3600 * 1000).toISOString();

  return {
    question,
    options: cleanOptions,
    expiresAt,
    allowMultiple: Boolean(poll.allowMultiple),
  };
}

export function formatPollForViewer(poll, viewerId = null, now = new Date()) {
  if (!poll || !Array.isArray(poll.options)) return null;
  const viewerStr = viewerId ? String(viewerId) : null;
  const expiresDate = poll.expiresAt ? new Date(poll.expiresAt) : null;
  const isExpired = Boolean(expiresDate && !Number.isNaN(expiresDate.getTime()) && expiresDate <= now);

  let totalVotes = 0;
  const voterSet = new Set();
  const normalizedOptions = poll.options.map((opt, idx) => {
    const votes = Array.isArray(opt.votes) ? opt.votes.map(String) : [];
    totalVotes += votes.length;
    votes.forEach((v) => voterSet.add(v));
    return {
      id: String(opt.id || `opt_${idx + 1}`),
      text: String(opt.text || ''),
      voteCount: votes.length,
      votedByMe: Boolean(viewerStr && votes.includes(viewerStr)),
    };
  });

  const options = normalizedOptions.map((opt) => ({
    ...opt,
    percentage: totalVotes > 0 ? Math.round((opt.voteCount / totalVotes) * 100) : 0,
  }));

  return {
    question: poll.question || '',
    allowMultiple: Boolean(poll.allowMultiple),
    expiresAt: poll.expiresAt || null,
    isExpired,
    totalVotes,
    totalVoters: voterSet.size,
    myVotes: options.filter((o) => o.votedByMe).map((o) => o.id),
    options,
  };
}

export function applyPollVote(poll, { userId, optionId, now = new Date() }) {
  if (!poll || !Array.isArray(poll.options)) {
    throw fail('Bài viết không có khảo sát', 404);
  }
  const expiresDate = poll.expiresAt ? new Date(poll.expiresAt) : null;
  if (expiresDate && !Number.isNaN(expiresDate.getTime()) && expiresDate <= now) {
    throw fail('Khảo sát đã kết thúc, không thể bình chọn thêm', 400);
  }

  const uid = String(userId);
  const targetId = String(optionId || '');
  const found = poll.options.some((o) => String(o.id) === targetId);
  if (!found) {
    throw fail('Lựa chọn khảo sát không tồn tại', 404);
  }

  const allowMultiple = Boolean(poll.allowMultiple);
  const nextOptions = poll.options.map((opt) => {
    const votes = Array.isArray(opt.votes) ? opt.votes.map(String) : [];
    const isTarget = String(opt.id) === targetId;
    const alreadyVoted = votes.includes(uid);

    if (allowMultiple) {
      if (!isTarget) return { ...opt, votes };
      return {
        ...opt,
        votes: alreadyVoted ? votes.filter((v) => v !== uid) : [...votes, uid],
      };
    }

    // Single choice: clicking the already-selected option toggles it off; clicking another switches vote
    const withoutUser = votes.filter((v) => v !== uid);
    if (isTarget && !alreadyVoted) {
      withoutUser.push(uid);
    }
    return { ...opt, votes: withoutUser };
  });

  return {
    ...poll,
    options: nextOptions,
  };
}

export function normalizeScheduledAt(value, now = new Date()) {
  if (value === null || value === undefined || String(value).trim() === '') {
    return { scheduledAt: null, publishStatus: 'published' };
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw fail('Thời gian hẹn giờ đăng bài không hợp lệ', 400);
  }
  const minMs = now.getTime() + 60 * 1000;
  const maxMs = now.getTime() + MAX_SCHEDULE_DAYS * 24 * 3600 * 1000;
  if (parsed.getTime() < minMs) {
    throw fail('Thời gian hẹn giờ phải lớn hơn hiện tại ít nhất 1 phút', 400);
  }
  if (parsed.getTime() > maxMs) {
    throw fail(`Chỉ hỗ trợ hẹn giờ đăng bài tối đa ${MAX_SCHEDULE_DAYS} ngày tới`, 400);
  }
  return {
    scheduledAt: parsed.toISOString(),
    publishStatus: 'scheduled',
  };
}

export function extractFirstUrl(content) {
  if (!content || typeof content !== 'string') return null;
  const match = content.match(/https?:\/\/[^\s<>"'`]+/i);
  if (!match) return null;
  return match[0].replace(/[),.;!?]+$/, '');
}

export function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== 'string') return true;
  const clean = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    const lower = clean.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
    return false;
  }
  return true;
}

export function normalizeLinkPreview(input) {
  if (!input || typeof input !== 'object') return null;
  const rawUrl = String(input.url || '').trim();
  if (!rawUrl) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    return null;
  }
  const title = String(input.title || '').trim().slice(0, 200);
  const description = String(input.description || '').trim().slice(0, 400);
  let image = null;
  if (input.image) {
    try {
      const imgUrl = new URL(String(input.image).trim(), parsed.origin);
      if (['http:', 'https:'].includes(imgUrl.protocol)) {
        image = imgUrl.toString().slice(0, 1024);
      }
    } catch {
      image = null;
    }
  }
  return {
    url: parsed.toString().slice(0, 1024),
    title: title || parsed.hostname,
    description,
    image,
    domain: String(input.domain || parsed.hostname).replace(/^www\./i, '').slice(0, 120),
  };
}

function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .trim();
}

export function parseOpenGraphHtml(html, baseUrl) {
  const source = String(html || '').slice(0, LINK_PREVIEW_MAX_BYTES);
  const metaTags = source.match(/<meta\b[^>]*>/gi) || [];
  const metaMap = new Map();
  for (const tag of metaTags) {
    const keyMatch = tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i);
    const contentMatch = tag.match(/content\s*=\s*["']([^"']*)["']/i);
    if (keyMatch && contentMatch) {
      const key = keyMatch[1].toLowerCase().trim();
      if (!metaMap.has(key)) metaMap.set(key, decodeHtmlEntities(contentMatch[1]));
    }
  }
  const titleTagMatch = source.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = metaMap.get('og:title') || metaMap.get('twitter:title') || (titleTagMatch ? decodeHtmlEntities(titleTagMatch[1]) : '');
  const description = metaMap.get('og:description') || metaMap.get('twitter:description') || metaMap.get('description') || '';
  const image = metaMap.get('og:image') || metaMap.get('twitter:image') || null;
  const parsedBase = new URL(baseUrl);
  const domain = metaMap.get('og:site_name') || parsedBase.hostname.replace(/^www\./i, '');

  return normalizeLinkPreview({ url: baseUrl, title, description, image, domain });
}

export async function fetchLinkPreview(rawUrl, { fetchImpl = globalThis.fetch, lookupImpl = dns.lookup } = {}) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw fail('Vui lòng cung cấp đường dẫn hợp lệ', 400);
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw fail('Đường dẫn không hợp lệ', 400);
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw fail('Chỉ hỗ trợ liên kết HTTP/HTTPS công khai', 400);
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw fail('Không cho phép xem trước liên kết nội bộ', 400);
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw fail('Không cho phép xem trước địa chỉ IP nội bộ', 400);
    }
  } else {
    let records;
    try {
      records = await lookupImpl(hostname, { all: true });
    } catch {
      throw fail('Không thể phân giải tên miền liên kết', 422);
    }
    const addrList = Array.isArray(records) ? records : [records];
    if (!addrList.length || addrList.some((r) => isPrivateOrReservedIp(r?.address))) {
      throw fail('Không cho phép xem trước địa chỉ IP nội bộ', 400);
    }
  }

  let response;
  try {
    response = await fetchImpl(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(LINK_PREVIEW_TIMEOUT_MS),
      headers: {
        'User-Agent': 'WINGSSocialLinkPreview/1.0',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
  } catch {
    throw fail('Không thể tải thông tin xem trước từ liên kết này', 422);
  }
  if (!response?.ok) {
    throw fail('Liên kết không phản hồi thành công để xem trước', 422);
  }
  const finalUrl = response.url || parsed.toString();
  const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
  if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
    return normalizeLinkPreview({ url: finalUrl, title: parsed.hostname, description: '', image: null, domain: parsed.hostname });
  }
  const html = (await response.text()).slice(0, LINK_PREVIEW_MAX_BYTES);
  const preview = parseOpenGraphHtml(html, finalUrl);
  if (!preview) {
    throw fail('Không thể trích xuất dữ liệu xem trước từ liên kết', 422);
  }
  return preview;
}
