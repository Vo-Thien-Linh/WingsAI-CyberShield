import { expect, test, vi } from 'vitest';
import {
  createUsersController,
  formatUserProfile,
} from '../../../services/user-service/src/controllers/usersController.js';

const owner = { id: 'owner', role: 'user', full_name: 'Nguyễn An', username: 'an' };
const admin = { id: 'admin', role: 'admin' };

function transport() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
  return { res, next: vi.fn() };
}

test.each([
  { viewerId: 'owner', showEmail: false, showPhone: false, email: 'private@example.test', phone: '0912000000' },
  { viewerId: null, showEmail: false, showPhone: false, email: '', phone: '' },
  { viewerId: 'friend', showEmail: true, showPhone: false, email: 'private@example.test', phone: '' },
  { viewerId: 'friend', showEmail: false, showPhone: true, email: '', phone: '0912000000' },
])('profile privacy reflects the viewer and individual contact toggles (%j)', scenario => {
  const profile = formatUserProfile({
    ...owner, email: 'private@example.test', phone: '0912000000',
    show_email: scenario.showEmail, show_phone: scenario.showPhone,
    workplace: 'QA', location: 'Hà Nội', hometown: 'Huế', bio: 'Testing',
    job_title: 'Tester', education: 'Đại học', high_school: 'THPT',
    relationship_status: 'single', posts_count: 3, friends_count: 1,
  }, { viewerId: scenario.viewerId });
  expect(profile).toMatchObject({
    email: scenario.email, phone: scenario.phone, workplace: 'QA', jobTitle: 'Tester',
    education: 'Đại học', highSchool: 'THPT', hometown: 'Huế', relationship: 'single',
    postsCount: 3, friendsCount: 1, trustScore: 100,
    settings: { show_email: scenario.showEmail, show_phone: scenario.showPhone },
  });
});

test.each([undefined, null, '', -0.01, 100.01, 'bad', Infinity])('invalid trust score %s does not reach persistence', async trustScore => {
  const updateTrustScore = vi.fn();
  const controller = createUsersController({ userRepository: { updateTrustScore } });
  const { res, next } = transport();
  await controller.updateTrustScore({ params: { userId: owner.id }, body: { trustScore }, user: admin }, res, next);
  expect(res.status).toHaveBeenCalledWith(400);
  expect(updateTrustScore).not.toHaveBeenCalled();
  expect(next).not.toHaveBeenCalled();
});

test.each([[0, 0], ['70.4', 70], [99.7, 100], [100, 100]])('trust score %s is normalized and persisted as %s', async (trustScore, score) => {
  const updateTrustScore = vi.fn().mockResolvedValue(owner);
  const controller = createUsersController({ userRepository: { updateTrustScore } });
  const { res, next } = transport();
  await controller.updateTrustScore({ params: { userId: owner.id }, body: { trustScore }, user: admin }, res, next);
  expect(updateTrustScore).toHaveBeenCalledWith({ targetUserId: owner.id, trustScore: score, actorId: admin.id, reason: undefined });
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
    success: true, data: expect.objectContaining({ trustScore: score, changeAmount: 0 }),
  }));
});

test.each([
  ['ban', undefined, 'admin', 200, /vĩnh viễn/],
  ['ban', 7, 'admin', 200, /7 ngày/],
  ['unban', undefined, 'admin', 200, /mở khóa/],
  ['clear_cooldown', undefined, 'moderator', 200, /gỡ án/],
  ['ban', 3, 'moderator', 403, /mới có quyền/],
  ['unban', undefined, 'moderator', 403, /mới có quyền/],
  ['invalid', undefined, 'admin', 400, /không hợp lệ/],
  [undefined, undefined, 'admin', 400, /không hợp lệ/],
])('sanction %s with duration %s from %s returns %s', async (action, durationDays, role, status, message) => {
  const updateSanctionStatus = vi.fn().mockResolvedValue(owner);
  const controller = createUsersController({ userRepository: { updateSanctionStatus } });
  const { res, next } = transport();
  await controller.updateSanction({
    params: { userId: owner.id }, body: { action, durationDays }, user: { id: role, role },
  }, res, next);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(message) }));
  if (status === 200) expect(updateSanctionStatus).toHaveBeenCalledWith(expect.objectContaining({ action, durationDays, actorId: role }));
  else {
    expect(res.status).toHaveBeenCalledWith(status);
    expect(updateSanctionStatus).not.toHaveBeenCalled();
  }
});

test('approved profile post serialization keeps nested legacy and current comment data', async () => {
  const creation = '2026-05-01T09:00:00Z';
  const findUserPosts = vi.fn().mockResolvedValue([{
    id: 88, author_id: owner.id, full_name: owner.full_name, username: owner.username,
    content: 'Bài đã ghim', image_url: '/post.png', privacy: 'friends', isPinned: true,
    pinnedAt: creation, isSaved: true, ai_status: 'approved', ai_label: 'Toxic', ai_confidence: '0.8',
    image_moderation_status: 'sensitive', image_moderation_label: 'nsfw', image_moderation_nsfw: 0.8,
    reaction_counts: { like: 2 }, my_reaction: 'like', likes_count: 2, comments_count: 2, shares_count: 1,
    orig_id: 42, original_post_id: 42, orig_content: 'Bài được chia sẻ', orig_image_url: '/original.png',
    orig_author_id: 'author-original', orig_privacy: 'friends', orig_likes_count: '7',
    comments: [
      { id: 33, parent_id: 32, author_id: owner.id, full_name: owner.full_name, content: 'Bình luận cũ', image_url: '/legacy.jpg', image_moderation_status: 'sensitive' },
      { id: 34, parentId: '32', author: { id: 'other', name: 'Bình', isVerified: true, avatar: '/a.png' },
        content: 'Bình luận mới', image: '/new.jpg', imageLabel: 'Safe', aiLabel: 'Toxic', isSoftHidden: true,
        reactionCounts: { love: 2 }, totalReactions: 2, myReaction: 'love', created_at: creation },
    ],
  }]);
  const controller = createUsersController({ userRepository: { findUserPosts } });
  const { res, next } = transport();
  await controller.getUserPosts({ params: { userId: owner.id }, user: owner }, res, next);
  expect(next).not.toHaveBeenCalled();
  const [entry] = res.json.mock.calls[0][0].data;
  expect(entry).toMatchObject({
    id: '88', isPinned: true, pinnedAt: creation, isSaved: true, isLiked: true,
    myReaction: 'like', privacy: 'friends', aiStatus: { label: 'Toxic', confidence: 0.8 },
    originalPost: { id: '42', image: '/original.png', likesCount: 7, privacy: 'friends' },
  });
  expect(entry.comments).toMatchObject([
    { id: '33', parentId: '32', image: '/legacy.jpg', imageModeration: { status: 'sensitive' } },
    { id: '34', parent_id: '32', image: '/new.jpg', imageLabel: 'Safe', isSoftHidden: true,
      author: { name: 'Bình', isVerified: true }, totalReactions: 2, myReaction: 'love' },
  ]);
});
