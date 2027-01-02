const sources = { report: 'Báo cáo', appeal: 'Khiếu nại', manual: 'Thủ công', unknown: 'Chưa rõ' };

export const overrideSourceName = log => sources[log.source] || sources.unknown;
export const overrideTypeName = log =>
  ({ group_post: 'Bài viết nhóm', post: 'Bài viết', comment: 'Bình luận', message: 'Tin nhắn', image: 'Hình ảnh' })[log.contentType]
  || (log.imageUrl ? 'Hình ảnh' : 'Khác');

const normalize = value => String(value || '').trim().toLowerCase();
const searchable = value => normalize(value).normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
const oldLabel = log => normalize(log.originalAiLabel || log.oldLabel);
const newLabel = log => normalize(log.correctedLabel || log.newLabel);

export function filterOverrides(logs, filters) {
  const query = searchable(filters.search);
  return logs.filter(log => {
    const before = oldLabel(log);
    const after = newLabel(log);
    if (filters.before && filters.before !== before) return false;
    if (filters.after && filters.after !== after) return false;
    if (filters.source && filters.source !== overrideSourceName(log)) return false;
    if (filters.type && filters.type !== overrideTypeName(log)) return false;
    if (filters.change === 'changed' && (!before || !after || before === after)) return false;
    if (filters.change === 'same' && (!before || before !== after)) return false;
    return !query || [log.rawText, log.content, log.contentExcerpt, log.overrideReason, log.adminNotes,
      log.adminName, log.reviewedBy].some(value => searchable(value).includes(query));
  });
}
