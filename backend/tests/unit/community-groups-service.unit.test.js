import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityGroupsService } from '../../src/services/communityGroupsService.js';
import { createCloudinaryCleanupTicket } from '../../src/utils/cloudinaryCleanupTicket.js';

const SECRET = 'unit-test-cloudinary-secret-key-at-least-32-chars';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const activeUser = { id: U1, status: 'active' };
const memberUser = { id: U2, status: 'active' };

function makeGroup(overrides = {}) {
  return {
    id: 10,
    name: 'Test Group',
    description: 'Desc',
    rules: 'Rules',
    privacy: 'public',
    isDiscoverable: true,
    postApprovalMode: 'manual',
    currentRole: 'owner',
    membershipStatus: 'active',
    ...overrides,
  };
}

function makeRepo(overrides = {}) {
  return {
    listGroups: async () => [],
    listHomePosts: async () => [{ id: 1 }],
    findGroup: async () => makeGroup(),
    createGroup: async (input) => ({ id: 10, ...input }),
    updatePostApprovalMode: async (input) => ({ id: 10, ...input }),
    findMembership: async () => null,
    upsertMembership: async (input) => ({ ...input }),
    leaveGroup: async () => ({ status: 'left' }),
    listMembers: async () => [],
    listActiveMemberIds: async () => [U1, U2],
    listPosts: async () => [],
    findApprovedPost: async () => ({ id: 100, authorId: U1, status: 'approved' }),
    findPostById: async () => ({ id: 100, authorId: U1, status: 'approved', aiLabel: 'Normal', imageUrl: null, imageModeration: null }),
    findPostForReview: async () => ({ id: 100, authorId: U2, status: 'pending', aiLabel: 'Normal', aiConfidence: 0.9, imageModeration: null }),
    findPostComment: async () => ({ id: 50, authorId: U2 }),
    listPostComments: async () => [],
    listPostReactions: async () => [],
    setPostReaction: async () => ({ myReaction: 'like' }),
    setCommentReaction: async () => ({ myReaction: 'love' }),
    createPostComment: async (input) => ({ id: 51, ...input }),
    recordPostShare: async () => ({ sharesCount: 1 }),
    toggleSavePost: async () => ({ isSaved: true }),
    listSavedPosts: async () => [],
    createPost: async (input) => ({ id: 101, status: input.reviewStatus, ...input }),
    updatePost: async (input) => ({ id: input.postId, status: input.reviewStatus, ...input }),
    deletePost: async () => ({ deleted: true }),
    listReviewQueue: async () => [],
    reviewPost: async (input) => ({ id: input.postId, status: input.decision }),
    createReport: async (input) => ({ id: 70, ...input }),
    listReports: async () => [],
    findReportById: async () => ({ id: 70, status: 'pending', targetType: 'post', targetId: 100, aiLabel: 'Toxic' }),
    reviewReport: async (input) => ({ id: input.reportId, status: input.status, targetType: 'post', targetId: 100 }),
    createAppeal: async (input) => ({ id: 80, ...input }),
    listAppeals: async () => [],
    reviewAppeal: async (input) => ({ id: input.appealId, status: input.decision }),
    listMemberRequests: async () => [],
    reviewMemberRequest: async (input) => ({ userId: input.userId, status: input.decision }),
    updateMemberRole: async (input) => ({ userId: input.userId, role: input.role }),
    removeMember: async () => true,
    updateGroupPrivacy: async (input) => ({ id: input.groupId, privacy: input.privacy }),
    updateGroupSettings: async (input) => ({ id: input.groupId, ...input }),
    setPostPinned: async (input) => ({ id: input.postId, isPinned: input.isPinned }),
    ...overrides,
  };
}

function makeService({ repoOverrides = {}, moderateTextContent, moderateImageUrl, deleteUploadedImage, realtimeService } = {}) {
  return createCommunityGroupsService({
    repository: makeRepo(repoOverrides),
    moderateTextContent: moderateTextContent || (async () => ({ label: 'Normal', confidence: 0.99, action: 'allow', source: 'phobert' })),
    moderateImageUrl: moderateImageUrl || (async () => ({
      decision: 'safe',
      scores: { safe: 0.96, nsfw: 0.02, violence: 0.02 },
      thresholds: {},
      source: 'efficientnet-b1',
    })),
    deleteUploadedImage: deleteUploadedImage || (async () => ({ result: 'ok' })),
    realtimeService: realtimeService ?? { broadcast: async () => {} },
    cloudinaryCleanupSecret: SECRET,
  });
}

describe('CommunityGroupsService unit tests', () => {
  test('requireUser, listHomePosts, getGroup, createGroup, joinGroup, leaveGroup, and privacy guards', async () => {
    const svc = makeService();
    assert.deepEqual(await svc.listHomePosts({ user: null, search: '' }), []);
    assert.equal((await svc.listHomePosts({ user: activeUser, search: 'abc' })).length, 1);

    // User status checks
    await assert.rejects(() => svc.createGroup({ user: null, name: 'G' }), { statusCode: 401 });
    await assert.rejects(() => svc.createGroup({ user: { id: U1, status: 'banned' }, name: 'G' }), { statusCode: 403 });
    await assert.rejects(
      () => svc.createGroup({ user: { id: U1, status: 'cooldown', cooldown_until: new Date(Date.now() + 60000).toISOString() }, name: 'G' }),
      { statusCode: 403 }
    );

    // createGroup validations
    await assert.rejects(() => svc.createGroup({ user: activeUser, name: '  ' }), { statusCode: 400 });
    await assert.rejects(() => svc.createGroup({ user: activeUser, name: 'a'.repeat(101) }), { statusCode: 400 });
    await assert.rejects(() => svc.createGroup({ user: activeUser, name: 'Valid', privacy: 'secret' }), { statusCode: 400 });
    await assert.rejects(() => svc.createGroup({ user: activeUser, name: 'Valid', postApprovalMode: 'bad' }), { statusCode: 400 });

    // Non-discoverable hidden group 404
    const hiddenSvc = makeService({
      repoOverrides: { findGroup: async () => makeGroup({ privacy: 'private', isDiscoverable: false, membershipStatus: null, currentRole: null }) },
    });
    await assert.rejects(() => hiddenSvc.getGroup({ groupId: 10, user: memberUser }), { statusCode: 404 });
    await assert.rejects(() => hiddenSvc.joinGroup({ groupId: 10, user: memberUser }), { statusCode: 404 });
    await assert.rejects(() => hiddenSvc.listMembers({ groupId: 10, user: memberUser }), { statusCode: 403 });
    await assert.rejects(() => hiddenSvc.listPosts({ groupId: 10, user: memberUser }), { statusCode: 403 });
    await assert.rejects(() => hiddenSvc.listPostComments({ groupId: 10, postId: 1, user: memberUser }), { statusCode: 403 });
    await assert.rejects(() => hiddenSvc.listPostReactions({ groupId: 10, postId: 1, user: memberUser }), { statusCode: 403 });
    await assert.rejects(() => hiddenSvc.toggleSavePost({ groupId: 10, postId: 1, user: memberUser }), { statusCode: 403 });

    // Banned/existing/failed membership & owner leave 409
    const bannedMemberSvc = makeService({ repoOverrides: { findMembership: async () => ({ status: 'banned' }) } });
    await assert.rejects(() => bannedMemberSvc.joinGroup({ groupId: 10, user: memberUser }), { statusCode: 403 });

    const existingMemberSvc = makeService({ repoOverrides: { findMembership: async () => ({ status: 'active' }) } });
    assert.equal((await existingMemberSvc.joinGroup({ groupId: 10, user: memberUser })).status, 'active');

    const failJoinSvc = makeService({ repoOverrides: { upsertMembership: async () => null, leaveGroup: async () => null } });
    await assert.rejects(() => failJoinSvc.joinGroup({ groupId: 10, user: memberUser }), { statusCode: 409 });
    await assert.rejects(() => failJoinSvc.leaveGroup({ groupId: 10, user: activeUser }), { statusCode: 409 });
  });

  test('Reactions, comments, image validation/moderation, cloudinary cleanup, and shares/saves', async () => {
    const cleaned = [];
    const svc = makeService({
      deleteUploadedImage: async (pid) => {
        cleaned.push(pid);
        if (pid.includes('fail')) return { result: 'error' };
        return { result: 'ok' };
      },
      realtimeService: { broadcast: async () => { throw new Error('rt fail'); } },
    });

    // Reactions & comment reactions error/success paths
    await assert.rejects(() => svc.setPostReaction({ groupId: 10, postId: 1, user: activeUser, action: 'bad' }), { statusCode: 400 });
    await assert.rejects(() => svc.setPostReaction({ groupId: 10, postId: 1, user: activeUser, action: 'set', reactionType: 'nope' }), { statusCode: 400 });
    await assert.rejects(() => svc.setCommentReaction({ groupId: 10, postId: 1, commentId: 1, user: activeUser, action: 'bad' }), { statusCode: 400 });
    await assert.rejects(() => svc.setCommentReaction({ groupId: 10, postId: 1, commentId: 1, user: activeUser, action: 'set', reactionType: 'nope' }), { statusCode: 400 });
    assert.equal((await svc.setPostReaction({ groupId: 10, postId: 1, user: activeUser, action: 'set', reactionType: 'like' })).myReaction, 'like');
    assert.equal((await svc.setCommentReaction({ groupId: 10, postId: 1, commentId: 1, user: activeUser, action: 'remove' })).myReaction, 'love');

    // Comments: validation, missing parent, text error 503, hide 400, rejected image 400 with cleanup error path
    await assert.rejects(() => svc.createPostComment({ groupId: 10, postId: 1, user: activeUser, content: '  ' }), { statusCode: 400 });
    await assert.rejects(() => svc.createPostComment({ groupId: 10, postId: 1, user: activeUser, content: 'x'.repeat(2001) }), { statusCode: 400 });

    const cmtOk = await svc.createPostComment({
      groupId: 10,
      postId: 1,
      user: activeUser,
      content: 'Nice comment',
      parentId: 50,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/nexussocial_uploads/c1.png',
    });
    assert.equal(cmtOk.id, 51);

    const errModSvc = makeService({
      moderateTextContent: async () => { throw new Error('down'); },
      repoOverrides: { findPostComment: async () => null },
    });
    await assert.rejects(() => errModSvc.createPostComment({ groupId: 10, postId: 1, user: activeUser, content: 'hi', parentId: 999 }), { statusCode: 404 });
    await assert.rejects(() => errModSvc.createPostComment({ groupId: 10, postId: 1, user: activeUser, content: 'hi' }), { statusCode: 503 });

    const hideCmtSvc = makeService({
      moderateTextContent: async () => ({ label: 'Violence', confidence: 0.9, action: 'hide', source: 'phobert' }),
      moderateImageUrl: async () => ({ decision: 'rejected', scores: { safe: 0.05, nsfw: 0.05, violence: 0.9 } }),
      deleteUploadedImage: async () => ({ result: 'error' }),
    });
    await assert.rejects(() => hideCmtSvc.createPostComment({ groupId: 10, postId: 1, user: activeUser, content: 'bad' }), { statusCode: 400 });
    const badImgUrl = 'https://res.cloudinary.com/demo/image/upload/v1/nexussocial_uploads/fail_cmt.png';
    const ticket = createCloudinaryCleanupTicket({ userId: U1, publicId: 'nexussocial_uploads/fail_cmt', secret: SECRET });
    await assert.rejects(
      () => hideCmtSvc.createPostComment({ groupId: 10, postId: 1, user: activeUser, content: '', imageUrl: badImgUrl, imageCleanupToken: ticket }),
      { statusCode: 400 }
    );

    // Share & save & listSavedPosts + null repo fallback
    assert.equal((await svc.shareGroupPost({ groupId: 10, postId: 1, user: activeUser })).sharesCount, 1);
    assert.equal((await svc.toggleSavePost({ groupId: 10, postId: 1, user: activeUser })).isSaved, true);
    assert.deepEqual(await svc.listSavedPosts({ user: activeUser }), []);

    const nullRepoSvc = makeService({
      repoOverrides: { setPostReaction: async () => null, setCommentReaction: async () => null, recordPostShare: async () => null, createPostComment: async () => null },
    });
    await assert.rejects(() => nullRepoSvc.setPostReaction({ groupId: 10, postId: 1, user: activeUser, action: 'remove' }), { statusCode: 404 });
    await assert.rejects(() => nullRepoSvc.setCommentReaction({ groupId: 10, postId: 1, commentId: 1, user: activeUser, action: 'remove' }), { statusCode: 404 });
    await assert.rejects(() => nullRepoSvc.shareGroupPost({ groupId: 10, postId: 1, user: activeUser }), { statusCode: 404 });
    await assert.rejects(() => nullRepoSvc.createPostComment({ groupId: 10, postId: 1, user: activeUser, content: 'ok' }), { statusCode: 404 });
  });

  test('Post create/edit/delete, reviewPost, reports, appeals, member requests, roles, removeMember, settings, privacy & pin', async () => {
    const privRepo = { findGroup: async () => makeGroup({ privacy: 'private', postApprovalMode: 'automatic' }) };
    const svc = makeService({ repoOverrides: privRepo });

    // Create, edit (same image + changed image), delete (author & moderator)
    const imgUrl = 'https://res.cloudinary.com/demo/image/upload/v1/nexussocial_uploads/p1.png';
    const created = await svc.createPost({ groupId: 10, user: activeUser, content: 'Hello', imageUrl: imgUrl });
    assert.equal(created.status, 'approved');

    const edited = await svc.editPost({ groupId: 10, postId: 100, user: activeUser, content: 'Updated', imageUrl: imgUrl });
    assert.equal(edited.id, 100);

    await assert.rejects(() => svc.editPost({ groupId: 10, postId: 100, user: memberUser, content: 'Hack' }), { statusCode: 403 });
    await assert.rejects(() => svc.editPost({ groupId: 10, postId: 100, user: activeUser, content: '' }), { statusCode: 400 });
    await assert.rejects(() => svc.editPost({ groupId: 10, postId: 100, user: activeUser, content: 'a'.repeat(10001) }), { statusCode: 400 });
    await assert.rejects(() => svc.createPost({ groupId: 10, user: activeUser, content: 'bad', imageUrl: 'http://res.cloudinary.com/a.jpg' }), { statusCode: 400 });
    await assert.rejects(() => svc.createPost({ groupId: 10, user: activeUser, content: 'bad', imageUrl: 'not-a-url' }), { statusCode: 400 });

    assert.equal((await svc.deletePost({ groupId: 10, postId: 100, user: activeUser, reason: 'cleanup' })).deleted, true);

    // reviewPost with flagged Violence -> autoRejectedAfterApproval
    const flaggedSvc = makeService({
      repoOverrides: {
        findPostForReview: async () => ({
          id: 100,
          authorId: U2,
          status: 'pending',
          aiLabel: 'Violence',
          aiConfidence: 0.95,
          imageModeration: { decision: 'pending_review', confidenceLabel: 'Bạo lực', scores: { safe: 0.1, nsfw: 0.1, violence: 0.8 } },
        }),
      },
    });
    const revFlagged = await flaggedSvc.reviewPost({ groupId: 10, postId: 100, user: activeUser, decision: 'approved' });
    assert.equal(revFlagged.systemBlockedByAi, true);
    assert.equal(revFlagged.status, 'rejected');

    // Reports: post, comment, self-report 400, duplicate 23505 -> 409, reviewReport resolved_violation
    const postRep = await makeService({
      repoOverrides: { findPostById: async () => ({ id: 100, authorId: U2, status: 'approved' }) },
    });
    assert.equal((await postRep.createReport({ groupId: 10, user: activeUser, targetType: 'post', targetId: 100, reason: 'spam' })).id, 70);
    assert.equal((await postRep.createReport({ groupId: 10, user: activeUser, targetType: 'post', targetId: 100, reason: 'spam', reportTarget: 'system_admin', details: 'vi phạm nặng' })).id, 70);
    assert.equal((await postRep.createReport({ groupId: 10, user: activeUser, targetType: 'comment', targetId: 50, parentPostId: 100, reason: 'toxic' })).id, 70);
    await assert.rejects(() => svc.createReport({ groupId: 10, user: activeUser, targetType: 'post', targetId: 100, reason: 'spam', reportTarget: 'invalid_target' }), { statusCode: 400 });
    await assert.rejects(() => svc.createReport({ groupId: 10, user: activeUser, targetType: 'post', targetId: 100, reason: 'spam' }), { statusCode: 400 });
    await assert.rejects(() => svc.createReport({ groupId: 10, user: activeUser, targetType: 'bad', targetId: 100, reason: 'spam' }), { statusCode: 400 });
    await assert.rejects(() => svc.createReport({ groupId: 10, user: activeUser, targetType: 'post', targetId: 100, reason: '' }), { statusCode: 400 });

    const dupSvc = makeService({
      repoOverrides: {
        findPostById: async () => ({ id: 100, authorId: U2, status: 'approved' }),
        createReport: async () => { const e = new Error('dup'); e.code = '23505'; throw e; },
        createAppeal: async () => { const e = new Error('dup'); e.code = '23505'; throw e; },
      },
    });
    await assert.rejects(() => dupSvc.createReport({ groupId: 10, user: activeUser, targetType: 'post', targetId: 100, reason: 'spam' }), { statusCode: 409 });

    assert.equal((await svc.reviewReport({ groupId: 10, reportId: 70, user: activeUser, decision: 'resolved_violation' })).status, 'resolved_violation');
    assert.deepEqual(await svc.listReports({ groupId: 10, user: activeUser }), []);

    // Appeals: create, duplicate 409, list, review
    const rejPostSvc = makeService({
      repoOverrides: {
        findPostById: async () => ({ id: 100, authorId: U1, status: 'rejected', aiLabel: 'Hate Speech', imageModeration: null }),
      },
    });
    assert.equal((await rejPostSvc.createAppeal({ groupId: 10, postId: 100, user: activeUser, appealReason: 'Mistake' })).id, 80);
    assert.deepEqual(await rejPostSvc.listAppeals({ groupId: 10, user: activeUser }), []);
    assert.equal((await rejPostSvc.reviewAppeal({ groupId: 10, appealId: 80, user: activeUser, decision: 'approved' })).status, 'approved');
    await assert.rejects(() => svc.createAppeal({ groupId: 10, postId: 100, user: activeUser, appealReason: 'Normal' }), { statusCode: 400 });

    // Member requests, roles, removeMember, privacy, settings, pin
    assert.deepEqual(await svc.listMemberRequests({ groupId: 10, user: activeUser }), []);
    assert.equal((await svc.reviewMemberRequest({ groupId: 10, targetUserId: U2, user: activeUser, decision: 'active' })).status, 'active');
    assert.equal((await svc.updateMemberRole({ groupId: 10, targetUserId: U2, user: activeUser, role: 'moderator' })).role, 'moderator');
    assert.equal((await svc.removeMember({ groupId: 10, targetUserId: U2, user: activeUser })).success, true);
    await assert.rejects(() => svc.removeMember({ groupId: 10, targetUserId: U1, user: activeUser }), { statusCode: 400 });
    assert.equal((await svc.updateGroupPrivacy({ groupId: 10, user: activeUser, privacy: 'public' })).privacy, 'public');
    assert.equal((await svc.updateGroupSettings({ groupId: 10, user: activeUser, name: 'Renamed', privacy: 'private', isDiscoverable: false, postApprovalMode: 'automatic' })).name, 'Renamed');
    assert.equal((await svc.togglePinPost({ groupId: 10, postId: 100, user: activeUser, isPinned: true })).isPinned, true);

    // Non-admin / non-owner 403 checks
    const nonAdminSvc = makeService({ repoOverrides: { findGroup: async () => makeGroup({ currentRole: 'member' }) } });
    await assert.rejects(() => nonAdminSvc.updatePostApprovalMode({ groupId: 10, user: memberUser, postApprovalMode: 'manual' }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.listReviewQueue({ groupId: 10, user: memberUser }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.reviewPost({ groupId: 10, postId: 1, user: memberUser, decision: 'approved' }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.listReports({ groupId: 10, user: memberUser }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.reviewReport({ groupId: 10, reportId: 1, user: memberUser, decision: 'dismissed' }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.listAppeals({ groupId: 10, user: memberUser }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.reviewAppeal({ groupId: 10, appealId: 1, user: memberUser, decision: 'rejected' }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.listMemberRequests({ groupId: 10, user: memberUser }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.updateMemberRole({ groupId: 10, targetUserId: U1, user: memberUser, role: 'member' }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.removeMember({ groupId: 10, targetUserId: U1, user: memberUser }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.updateGroupPrivacy({ groupId: 10, user: memberUser, privacy: 'public' }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.updateGroupSettings({ groupId: 10, user: memberUser, name: 'X' }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.togglePinPost({ groupId: 10, postId: 1, user: memberUser, isPinned: true }), { statusCode: 403 });
    await assert.rejects(() => nonAdminSvc.deletePost({ groupId: 10, postId: 100, user: memberUser }), { statusCode: 403 });
  });
});
