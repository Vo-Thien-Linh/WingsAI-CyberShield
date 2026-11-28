import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { formatRelativeTime } from '../src/utils/timeAgo.js';
import { formatGridPostDate, groupProfilePostsByMonth, resolvePostDate } from '../src/utils/profilePostLogic.js';
import { handleRealtimeFeedEvent } from '../src/utils/realtimeFeedLogic.js';
import { buildCommentTree, compareCommentsNewestFirst, getCommentSortTimestamp } from '../src/utils/commentThreadLogic.js';
import { filterPostsByQuery } from '../src/utils/postSearchLogic.js';

describe('Frontend Core Utils — Edge-case & Branch Coverage Suite', () => {
  test('formatRelativeTime translates Vietnamese relative strings to English and handles invalid/old dates', () => {
    assert.equal(formatRelativeTime(null), '');
    assert.equal(formatRelativeTime('Vừa xong', 'en'), 'Just now');
    assert.equal(formatRelativeTime('Hôm qua', 'en'), 'Yesterday');
    assert.equal(formatRelativeTime('5 phút trước', 'en'), '5m ago');
    assert.equal(formatRelativeTime('2 giờ trước', 'en'), '2h ago');
    assert.equal(formatRelativeTime('3 ngày trước', 'en'), '3d ago');
    assert.equal(formatRelativeTime('tuần trước', 'en'), '1w ago');
    assert.equal(formatRelativeTime('2 tuần trước', 'en'), '2w ago');
    assert.equal(formatRelativeTime('4 tháng trước', 'en'), '4mo ago');
    assert.equal(formatRelativeTime('not-a-date', 'vi'), 'not-a-date');
    assert.match(formatRelativeTime('2020-05-15T10:00:00.000Z', 'vi'), /2020/);
    assert.match(formatRelativeTime('2020-05-15T10:00:00.000Z', 'en'), /2020/);
  });

  test('profilePostLogic formats grid dates and groups posts by month in vi and en', () => {
    const fallbackDate = resolvePostDate({});
    assert.ok(fallbackDate instanceof Date);

    const p1 = { id: '1', createdAtIso: '2026-03-10T09:05:00.000Z', isPinned: false };
    const p2 = { id: '2', createdAtIso: '2026-03-12T14:30:00.000Z', isPinned: true, pinnedAt: '2026-03-15T00:00:00.000Z' };
    const p3 = { id: '3', createdAtIso: '2026-02-01T08:00:00.000Z', isPinned: false };

    assert.match(formatGridPostDate(p1, false), /tháng 3 lúc/);
    assert.match(formatGridPostDate(p1, true), /Mar/);

    const groupsVi = groupProfilePostsByMonth([p1, p2, p3], false);
    assert.equal(groupsVi.length, 2);
    assert.equal(groupsVi[0].key, '2026-03');
    assert.equal(groupsVi[0].posts[0].id, '2');
    assert.match(groupsVi[0].label, /Tháng 3 năm 2026/);

    const groupsEn = groupProfilePostsByMonth([p1, p3], true);
    assert.match(groupsEn[0].label, /March 2026/);
  });

  test('handleRealtimeFeedEvent handles POST_SHARED, POST_CREATED, POST_DELETED, COMMENT_UPDATED, and unknown events', () => {
    const initial = [
      { id: 'p1', sharesCount: 1, commentsCount: 1, comments: [{ id: 'c1', text: 'Old' }] },
    ];

    assert.equal(handleRealtimeFeedEvent(null, { type: 'POST_CREATED' }), null);
    assert.deepEqual(handleRealtimeFeedEvent(initial, { type: 'UNKNOWN' }), initial);

    const shared = handleRealtimeFeedEvent(initial, {
      type: 'POST_SHARED',
      originalPostId: 'p1',
      post: { id: 'p2', content: 'Shared!' },
    });
    assert.equal(shared.length, 2);
    assert.equal(shared[1].sharesCount, 2);

    const created = handleRealtimeFeedEvent(shared, {
      type: 'POST_CREATED',
      post: { id: 'p3', content: 'New!' },
    });
    assert.equal(created[0].id, 'p3');

    const updatedComment = handleRealtimeFeedEvent(created, {
      type: 'COMMENT_UPDATED',
      postId: 'p1',
      comment: { id: 'c1', text: 'Edited' },
    });
    assert.equal(updatedComment.find((p) => p.id === 'p1').comments[0].text, 'Edited');

    const deleted = handleRealtimeFeedEvent(updatedComment, {
      type: 'POST_DELETED',
      postId: 'p3',
    });
    assert.equal(deleted.some((p) => p.id === 'p3'), false);
  });

  test('commentThreadLogic handles timestamp fallbacks, empty arrays, and tie-breaking by numeric id', () => {
    assert.deepEqual(buildCommentTree([]), []);
    assert.equal(getCommentSortTimestamp(null), 0);
    assert.equal(getCommentSortTimestamp({ id: 'cmt-1700000000000', time: 'Vừa xong' }), 1700000000000);
    assert.ok(getCommentSortTimestamp({ id: 'abc', time: 'Just now' }) > 0);
    assert.equal(getCommentSortTimestamp({ id: '42' }), 42);
    assert.equal(compareCommentsNewestFirst({ id: '1', createdAt: '2026-01-01T00:00:00Z' }, { id: '5', createdAt: '2026-01-01T00:00:00Z' }) > 0, true);
  });

  test('filterPostsByQuery handles empty queries and tags array matches', () => {
    const posts = [
      { id: 1, content: 'Hello', tags: ['#react', '#vitest'] },
      { id: 2, content: 'World', tags: ['#python'] },
    ];
    assert.equal(filterPostsByQuery(posts, '   ').length, 2);
    assert.equal(filterPostsByQuery(posts, '#vitest').length, 1);
    assert.equal(filterPostsByQuery(posts, '#vitest')[0].id, 1);
  });
});
