// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const state = vi.hoisted(() => ({ postCard: null }));
vi.mock('../../src/components/PostCard', () => ({ default: props => { state.postCard = props; return null; } }));
vi.mock('../../src/components/GroupPostCard', () => ({ default: () => null }));
vi.mock('../../src/services/profileService', () => ({ profileService: {
  getProfile: vi.fn(), getFriends: vi.fn(), getUserPosts: vi.fn(), updateProfile: vi.fn(), uploadImage: vi.fn(),
} }));
vi.mock('../../src/services/friendService', () => ({ friendService: {
  getFriendshipStatus: vi.fn(), getFollowStatus: vi.fn(), sendFriendRequest: vi.fn(), cancelSentRequest: vi.fn(),
  acceptFriendRequest: vi.fn(), unfriend: vi.fn(), followUser: vi.fn(), unfollowUser: vi.fn(),
} }));
vi.mock('../../src/services/settingsService', () => ({ settingsService: {
  getBlockedUsers: vi.fn().mockResolvedValue([]), blockUser: vi.fn(), unblockUser: vi.fn(),
} }));
vi.mock('../../src/services/messageService', () => ({ messageService: { getOrCreateConversation: vi.fn() } }));
vi.mock('../../src/api/client', async original => ({
  ...await original(),
  fetchUserStoriesApi: vi.fn().mockResolvedValue({ data: null }),
  fetchUserTrustHistory: vi.fn().mockResolvedValue({ success: true, data: [] }),
  updatePostReaction: vi.fn().mockResolvedValue({ success: true }),
}));

import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import ProfileView from '../../src/components/ProfileView';
import { viewer, author, post, installBrowserFixtures } from '../helpers/browser-fixtures';

const profilePost = { ...post, id: '301', author, comments: [{ id: 'c1', content: 'Original' }] };
const flush = async () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });

beforeEach(() => {
  installBrowserFixtures(viewer);
  state.postCard = null;
  profileService.getProfile.mockReset().mockResolvedValue({ success: true, data: author });
  profileService.getFriends.mockReset().mockResolvedValue({ success: true, data: [] });
  profileService.getUserPosts.mockReset().mockResolvedValue({ success: true, data: [profilePost] });
  profileService.updateProfile.mockReset().mockResolvedValue({ success: true, data: viewer });
  profileService.uploadImage.mockReset().mockResolvedValue('/upload.png');
  friendService.getFollowStatus.mockReset().mockResolvedValue({ is_following: false, followers_count: 0, following_count: 0 });
  friendService.getFriendshipStatus.mockReset().mockResolvedValue({ status: 'none', friendship_id: null });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('profile post callbacks append visible comments, ignore nudges/hidden comments, and synchronize moderation edits', async () => {
  const addComment = vi.fn().mockResolvedValue({ data: { id: 'c2', parentId: 'c1', content: 'Reply' } });
  const editPost = vi.fn();
  render(<ProfileView currentUser={viewer} viewedUser={author} posts={[profilePost]} onAddComment={addComment} onEditPost={editPost} />);
  await flush();

  addComment.mockResolvedValueOnce({ nudge: true, message: 'Review this comment' });
  await act(async () => state.postCard.onAddComment('301', { content: 'Draft' }, { parentId: 'c1' }));
  expect(state.postCard.post.comments).toHaveLength(1);

  await act(async () => state.postCard.onAddComment('301', { content: 'Reply', parentId: 'c1' }, { parentId: 'c1' }));
  await flush();
  expect(state.postCard.post.comments).toContainEqual(expect.objectContaining({ id: 'c2', parentId: 'c1' }));

  addComment.mockResolvedValueOnce({ data: { id: 'c3', content: 'Hidden', is_hidden: true } });
  await act(async () => state.postCard.onAddComment('301', { content: 'Hidden' }));
  await flush();
  expect(state.postCard.post.comments.some(comment => comment.id === 'c3')).toBe(false);

  const commentModeration = { id: 'c1', ai_status: 'approved', isHidden: false };
  await act(async () => state.postCard.onUpdatePost('301', { commentModeration }));
  await flush();
  expect(state.postCard.post.comments[0]).toMatchObject({ ai_status: 'approved', isHidden: false });
  expect(editPost).toHaveBeenCalledWith('301', { commentModeration });
});

test('profile post save and pin callbacks notify App with the selected values', async () => {
  const toggleSave = vi.fn();
  const togglePin = vi.fn();
  render(<ProfileView currentUser={viewer} viewedUser={author} posts={[profilePost]} onToggleSave={toggleSave} onTogglePin={togglePin} />);
  await flush();

  await act(async () => state.postCard.onToggleSave('301', true));
  await act(async () => state.postCard.onTogglePin('301', true, '2026-12-01T00:00:00Z'));
  expect(toggleSave).toHaveBeenCalledWith('301', true);
  expect(togglePin).toHaveBeenCalledWith('301', true, '2026-12-01T00:00:00Z');
});
