import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mapPostToResponse } from '../../../services/post-service/src/controllers/postsController.js';

describe('mapPostToResponse unit tests', () => {
  test('maps video post metadata with numeric dimensions and moderation fields', () => {
    const response = mapPostToResponse({
      id: 101,
      author_id: 'user-1',
      content: 'Video demo',
      video_url: 'https://cdn.test/video.mp4',
      video_thumbnail_url: 'https://cdn.test/thumb.jpg',
      video_duration_seconds: '15',
      video_width: '1280',
      video_height: '720',
      video_processing_status: 'ready',
      video_moderation_status: 'safe',
      video_moderation_label: 'Safe',
      video_moderation_summary: 'No violation detected',
      created_at: new Date().toISOString(),
      comments: [],
    }, 'user-1');

    assert.equal(response.mediaType, 'video');
    assert.deepEqual(response.video, {
      url: 'https://cdn.test/video.mp4',
      thumbnailUrl: 'https://cdn.test/thumb.jpg',
      durationSeconds: 15,
      width: 1280,
      height: 720,
      processingStatus: 'ready',
      moderationStatus: 'safe',
      moderationLabel: 'Safe',
      moderationSummary: 'No violation detected',
    });
  });

  test('preserves pin fields for approved safe posts and clears them when hidden or held', () => {
    const pinnedAt = '2026-12-01T10:00:00.000Z';

    const approved = mapPostToResponse({
      id: 102,
      author_id: 'user-1',
      content: 'Pinned post',
      is_pinned: true,
      pinned_at: pinnedAt,
      ai_status: 'approved',
      image_moderation_status: 'safe',
      created_at: pinnedAt,
      comments: [],
    }, 'user-1');

    assert.equal(approved.isPinned, true);
    assert.equal(approved.pinnedAt, pinnedAt);

    const hiddenByAi = mapPostToResponse({
      id: 103,
      author_id: 'user-1',
      content: 'Hidden post',
      is_pinned: true,
      pinned_at: pinnedAt,
      ai_status: 'hidden',
      image_moderation_status: 'safe',
      created_at: pinnedAt,
      comments: [],
    }, 'user-1');

    assert.equal(hiddenByAi.isPinned, false);
    assert.equal(hiddenByAi.pinnedAt, null);

    const heldStatuses = [
      'pending_review',
      'rejected_hold',
      'rejected_admin',
      'appeal_pending',
      'rejected_final',
    ];

    for (const status of heldStatuses) {
      const heldPost = mapPostToResponse({
        id: 104,
        author_id: 'user-1',
        content: `Post ${status}`,
        is_pinned: true,
        pinned_at: pinnedAt,
        ai_status: 'approved',
        image_moderation_status: status,
        created_at: pinnedAt,
        comments: [],
      }, 'user-1');

      assert.equal(heldPost.isPinned, false, `expected isPinned=false for ${status}`);
      assert.equal(heldPost.pinnedAt, null, `expected pinnedAt=null for ${status}`);
    }
  });

  test('maps originalPost for shared posts, deleted originals, and non-shared posts', () => {
    const createdAt = '2026-12-01T10:00:00.000Z';

    const sharedWithOriginal = mapPostToResponse({
      id: 201,
      author_id: 'user-2',
      content: 'Shared this',
      original_post_id: 99,
      original_post: {
        id: 99,
        content: 'Original content',
        image_url: 'https://cdn.test/original.jpg',
        created_at: createdAt,
        likes_count: 5,
        comments_count: 2,
        shares_count: 1,
        author_id: 'user-1',
        full_name: 'Author One',
        username: 'author1',
        avatar_url: 'https://cdn.test/avatar.jpg',
      },
      created_at: createdAt,
      comments: [],
    }, 'user-2');

    assert.equal(sharedWithOriginal.originalPostId, '99');
    assert.equal(sharedWithOriginal.originalPost.id, '99');
    assert.equal(sharedWithOriginal.originalPost.content, 'Original content');
    assert.equal(sharedWithOriginal.originalPost.image, 'https://cdn.test/original.jpg');
    assert.equal(sharedWithOriginal.originalPost.likesCount, 5);
    assert.equal(sharedWithOriginal.originalPost.commentsCount, 2);
    assert.equal(sharedWithOriginal.originalPost.sharesCount, 1);
    assert.deepEqual(sharedWithOriginal.originalPost.author, {
      id: 'user-1',
      name: 'Author One',
      username: 'author1',
      avatar: 'https://cdn.test/avatar.jpg',
    });

    const sharedDeletedOriginal = mapPostToResponse({
      id: 202,
      author_id: 'user-2',
      content: 'Shared deleted post',
      original_post_id: 88,
      original_post: null,
      created_at: createdAt,
      comments: [],
    }, 'user-2');

    assert.equal(sharedDeletedOriginal.originalPostId, '88');
    assert.equal(sharedDeletedOriginal.originalPost, null);

    const regularPost = mapPostToResponse({
      id: 203,
      author_id: 'user-2',
      content: 'Regular post',
      created_at: createdAt,
      comments: [],
    }, 'user-2');

    assert.equal(regularPost.originalPost, undefined);
    assert.equal('originalPostId' in regularPost, false);
  });
});
