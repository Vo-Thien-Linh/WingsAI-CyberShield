import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityGroupsRepository } from '../../../services/post-service/src/repositories/communityGroupsRepository.js';
import { createStoryRepository } from '../../../services/post-service/src/repositories/storyRepository.js';
import { createPostRepository } from '../../../services/post-service/src/repositories/postRepository.js';
import { createReactionRepository } from '../../../services/post-service/src/repositories/reactionRepository.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

function makeMockPool(handler) {
  const query = async (sql, params = []) => handler(String(sql), params);
  return {
    query,
    connect: async () => ({ query, release: () => {} }),
  };
}

describe('CommunityGroupsRepository unit tests', () => {
  test('communityGroupsRepository covers all 40+ SQL repository methods with mock pool', async () => {
    const sampleGroupRow = {
      id: 1, name: 'G1', description: 'D', rules: 'R', privacy: 'public', is_discoverable: true,
      post_approval_mode: 'manual', created_by: U1, member_count: 2, current_role: 'owner',
      membership_status: 'active', created_at: new Date().toISOString(),
    };
    const samplePostRow = {
      id: 10, group_id: 1, group_name: 'G1', author_id: U1, full_name: 'Alice', username: 'alice',
      avatar_url: null, is_verified: false, content: 'Hello', image_url: null, image_moderation: null,
      ai_label: 'Normal', ai_confidence: 0.98, ai_action: 'allow', ai_source: 'phobert',
      review_status: 'approved', review_note: null, is_pinned: false, pinned_at: null,
      likes_count: 1, comments_count: 1, shares_count: 0, created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const sampleCmtRow = {
      id: 20, group_id: 1, post_id: 10, parent_id: null, author_id: U1, full_name: 'Alice',
      username: 'alice', avatar_url: null, is_verified: false, content: 'Cmt', image_url: null,
      image_moderation: null, ai_label: 'Normal', ai_confidence: 0.99, ai_status: 'approved',
      created_at: new Date().toISOString(),
    };

    let saveExists = false;
    const pool = makeMockPool((sql) => {
      if (sql.includes('DELETE FROM') && sql.includes('saved')) {
        return { rows: saveExists ? [{ id: 1 }] : [], rowCount: saveExists ? 1 : 0 };
      }
      if (sql.includes('saved') && sql.includes('SELECT post_id')) {
        return { rows: [{ post_id: 10 }] };
      }
      if (sql.includes('saved') && !sql.includes('JOIN')) {
        return { rows: saveExists ? [{ id: 1 }] : [] };
      }
      if (sql.includes('FROM community_group_post_reactions') && sql.includes('GROUP BY')) {
        return { rows: [{ post_id: 10, reaction_type: 'like', count: 1 }] };
      }
      if (sql.includes('FROM community_group_post_reactions') && sql.includes('JOIN users')) {
        return { rows: [{ user_id: U1, username: 'alice', full_name: 'Alice', avatar_url: null, is_verified: false, reaction_type: 'like', friendship_status: 'accepted', requester_id: U1, addressee_id: U2 }] };
      }
      if (sql.includes('FROM community_group_post_reactions')) {
        return { rows: [{ post_id: 10, reaction_type: 'like' }] };
      }
      if (sql.includes('FROM community_group_comment_reactions') && sql.includes('GROUP BY')) {
        return { rows: [{ comment_id: 20, reaction_type: 'love', count: 1 }] };
      }
      if (sql.includes('FROM community_group_comment_reactions')) {
        return { rows: [{ comment_id: 20, reaction_type: 'love' }] };
      }
      if (sql.includes('community_group_post_shares')) {
        return { rows: [{ id: 1, post_id: 10, shares_count: 1, count: 1 }] };
      }
      if (sql.includes('FROM community_group_post_comments') || sql.includes('INSERT INTO community_group_post_comments')) {
        return { rows: [sampleCmtRow] };
      }
      if (sql.includes('FROM community_group_reports') || sql.includes('INSERT INTO community_group_reports') || sql.includes('UPDATE community_group_reports')) {
        return { rows: [{ id: 30, group_id: 1, reporter_id: U2, reporter_name: 'Bob', target_type: 'post', target_id: 10, parent_post_id: 10, target_author_id: U1, reason: 'spam', details: 'd', status: 'pending', ai_label: 'Toxic', created_at: new Date().toISOString() }] };
      }
      if (sql.includes('FROM community_group_appeals') || sql.includes('INSERT INTO community_group_appeals') || sql.includes('UPDATE community_group_appeals')) {
        return { rows: [{ id: 40, group_id: 1, post_id: 10, user_id: U1, full_name: 'Alice', username: 'alice', appeal_reason: 'r', status: 'pending', post_content: 'c', ai_label: 'Violence', created_at: new Date().toISOString() }] };
      }
      if (sql.includes('FROM community_group_posts') || sql.includes('INSERT INTO community_group_posts') || sql.includes('UPDATE community_group_posts') || sql.includes('DELETE FROM community_group_posts')) {
        return { rows: [samplePostRow] };
      }
      if (sql.includes('FROM community_group_members') || sql.includes('INSERT INTO community_group_members') || sql.includes('UPDATE community_group_members') || sql.includes('DELETE FROM community_group_members')) {
        return { rows: [{ user_id: U2, group_id: 1, role: 'member', status: 'active', full_name: 'Bob', username: 'bob', avatar_url: null, is_verified: false, created_at: new Date().toISOString() }] };
      }
      if (sql.includes('FROM community_groups') || sql.includes('INSERT INTO community_groups') || sql.includes('UPDATE community_groups')) {
        return { rows: [sampleGroupRow] };
      }
      if (sql.includes('UPDATE users') && sql.includes('RETURNING id, trust_score')) {
        return { rows: [{ id: U1, trust_score: 90, status: 'active' }] };
      }
      return { rows: [] };
    });

    const repo = createCommunityGroupsRepository({ pool });
    assert.equal((await repo.listGroups({ viewerId: U1, search: 'G1' })).length, 1);
    assert.equal((await repo.listHomePosts({ viewerId: U1, search: 'Hi' })).length, 1);
    assert.equal((await repo.listSavedPosts({ userId: U1 })).length, 1);
    assert.equal((await repo.toggleSavePost({ userId: U1, groupId: 1, postId: 10 })).isSaved, true);
    saveExists = true;
    assert.equal((await repo.toggleSavePost({ userId: U1, groupId: 1, postId: 10 })).isSaved, false);

    assert.equal(String((await repo.findGroup(1, U1)).id), '1');
    assert.ok(await repo.createGroup({ name: 'G1', description: '', rules: '', privacy: 'public', isDiscoverable: true, postApprovalMode: 'manual', creatorId: U1 }));
    assert.ok(await repo.updatePostApprovalMode({ groupId: 1, postApprovalMode: 'automatic', actorId: U1 }));
    assert.ok(await repo.findMembership(1, U2));
    assert.ok(await repo.upsertMembership({ groupId: 1, userId: U2, status: 'active' }));
    assert.ok(await repo.leaveGroup(1, U2));
    assert.equal((await repo.listMembers(1)).length, 1);
    assert.equal((await repo.listMemberRequests(1)).length, 1);
    assert.ok(await repo.updateMemberRole({ groupId: 1, userId: U2, role: 'moderator', actorId: U1 }));
    assert.equal((await repo.listPosts({ groupId: 1, viewerId: U1 })).length, 1);
    assert.ok(await repo.findPostById({ groupId: 1, postId: 10 }));
    assert.ok(await repo.findApprovedPost({ groupId: 1, postId: 10 }));
    assert.equal((await repo.listPostComments({ groupId: 1, postId: 10, viewerId: U1 })).length, 1);
    assert.ok(await repo.findPostComment({ groupId: 1, postId: 10, commentId: 20 }));
    assert.equal((await repo.listPostReactions({ groupId: 1, postId: 10, viewerId: U1 })).length, 1);
    assert.ok(await repo.setPostReaction({ groupId: 1, postId: 10, userId: U1, reactionType: 'like', action: 'set' }));
    assert.ok(await repo.setPostReaction({ groupId: 1, postId: 10, userId: U1, reactionType: 'like', action: 'remove' }));
    assert.ok(await repo.createPostComment({ groupId: 1, postId: 10, authorId: U1, content: 'c', aiLabel: 'Normal', aiStatus: 'approved' }));
    assert.ok(await repo.setCommentReaction({ groupId: 1, postId: 10, commentId: 20, userId: U1, reactionType: 'love', action: 'set' }));
    assert.ok(await repo.setCommentReaction({ groupId: 1, postId: 10, commentId: 20, userId: U1, reactionType: 'love', action: 'remove' }));
    assert.ok(await repo.recordPostShare({ groupId: 1, postId: 10, userId: U1 }));
    assert.equal((await repo.listReviewQueue(1)).length, 1);
    assert.ok(await repo.createPost({ groupId: 1, authorId: U1, content: 'c', reviewStatus: 'approved', authorTrustPenalty: 5 }));
    assert.ok(await repo.findPostForReview({ groupId: 1, postId: 10 }));
    assert.ok(await repo.reviewPost({ groupId: 1, postId: 10, reviewerId: U1, decision: 'rejected', reason: 'r', authorTrustPenalty: 10, moderatorTrustPenalty: 10, applyCooldownMinutes: 10 }));
    assert.ok(await repo.reviewMemberRequest({ groupId: 1, userId: U2, reviewerId: U1, decision: 'active' }));
    assert.ok(await repo.updatePost({ groupId: 1, postId: 10, content: 'u', reviewStatus: 'approved', authorTrustPenalty: 0 }));
    assert.ok(await repo.deletePost({ groupId: 1, postId: 10, actorId: U1, logModeration: true, reason: 'r' }));
    assert.ok(await repo.createReport({ groupId: 1, reporterId: U2, targetType: 'post', targetId: 10, parentPostId: 10, reason: 'spam' }));
    assert.ok(await repo.createReport({ groupId: 1, reporterId: U2, targetType: 'post', targetId: 10, parentPostId: 10, reason: 'violence', details: 'gửi admin tổng', reportTarget: 'system_admin' }));
    assert.ok(await repo.createReport({ groupId: 1, reporterId: U2, targetType: 'post', targetId: 10, parentPostId: 10, reason: 'violence', reportTarget: 'system_admin' }));
    assert.equal((await repo.listReports(1)).length, 1);
    assert.ok(await repo.findReportById({ groupId: 1, reportId: 30 }));
    assert.ok(await repo.reviewReport({ groupId: 1, reportId: 30, reviewerId: U1, status: 'resolved_violation', authorTrustPenalty: 10 }));
    assert.ok(await repo.createAppeal({ groupId: 1, postId: 10, userId: U1, appealReason: 'r' }));
    assert.equal((await repo.listAppeals(1)).length, 1);
    assert.ok(await repo.reviewAppeal({ groupId: 1, appealId: 40, reviewerId: U1, decision: 'approved' }));
    assert.equal((await repo.listActiveMemberIds(1)).length, 1);
    assert.ok(await repo.removeMember({ groupId: 1, targetUserId: U2, actorId: U1 }));
    assert.ok(await repo.updateGroupPrivacy({ groupId: 1, privacy: 'private', actorId: U1 }));
    assert.ok(await repo.updateGroupSettings({ groupId: 1, name: 'G2', description: 'd', rules: 'r', privacy: 'public', isDiscoverable: true, postApprovalMode: 'manual', actorId: U1 }));
    assert.ok(await repo.setPostPinned({ groupId: 1, postId: 10, isPinned: true, actorId: U1 }));
  });

});
