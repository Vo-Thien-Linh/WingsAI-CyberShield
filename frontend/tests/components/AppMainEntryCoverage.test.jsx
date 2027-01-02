// @vitest-environment jsdom
// Focused coverage for App orchestration paths (story viewer + realtime feed) and the main.jsx entrypoint.
import { StrictMode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const captured = vi.hoisted(() => ({}));
const methods = vi.hoisted(() => ['fetchPosts', 'fetchPostById', 'createComment', 'updatePost', 'deletePost', 'sharePost', 'resolveReportApi', 'createReportApi', 'fetchReportsList', 'fetchAppealsList', 'createAppealApi', 'resolveAppealApi', 'fetchAiOverridesList', 'createAiOverrideApi', 'fetchStories', 'fetchStoryByIdApi', 'fetchUserStoriesApi']);

vi.mock('../../src/api/client', async original => ({
  ...await original(),
  ...Object.fromEntries(methods.map(name => [name, vi.fn()])),
}));
vi.mock('../../src/services/livestreamService', () => ({
  livestreamService: { getActiveStreams: vi.fn().mockResolvedValue([]), createLiveStream: vi.fn(), endLiveStream: vi.fn() },
}));

// Presentation children are mocked so captured props reveal App state without real side effects.
vi.mock('../../src/components/Navbar', () => ({ default: props => { captured.Navbar = props; return null; } }));
vi.mock('../../src/components/BottomNav', () => ({ default: props => { captured.BottomNav = props; return null; } }));
vi.mock('../../src/components/HomeView', () => ({ default: props => { captured.HomeView = props; return null; } }));
vi.mock('../../src/components/CommunityGroupsView', () => ({ default: props => { captured.CommunityGroupsView = props; return null; } }));
vi.mock('../../src/components/HashtagView', () => ({ default: props => { captured.HashtagView = props; return null; } }));
vi.mock('../../src/components/FriendsView', () => ({ default: props => { captured.FriendsView = props; return null; } }));
vi.mock('../../src/components/MessagesView', () => ({ default: props => { captured.MessagesView = props; return null; } }));
vi.mock('../../src/components/NotificationsView', () => ({ default: props => { captured.NotificationsView = props; return null; } }));
vi.mock('../../src/components/NotificationToast', () => ({ default: props => { captured.NotificationToast = props; return null; } }));
vi.mock('../../src/components/ProfileView', () => ({ default: props => { captured.ProfileView = props; return null; } }));
vi.mock('../../src/components/AdminDashboardView', () => ({ default: props => { captured.AdminDashboardView = props; return null; } }));
vi.mock('../../src/components/ModeratorView', () => ({ default: props => { captured.ModeratorView = props; return null; } }));
vi.mock('../../src/components/SettingsView', () => ({ default: props => { captured.SettingsView = props; return null; } }));
vi.mock('../../src/components/PostDetailView', () => ({ default: props => { captured.PostDetailView = props; return null; } }));
vi.mock('../../src/components/StoryViewerModal', () => ({ default: props => { captured.StoryViewerModal = props; return null; } }));
vi.mock('../../src/components/AiModerationModal', () => ({ default: props => { captured.AiModerationModal = props; return null; } }));
vi.mock('../../src/components/ReportModal', () => ({ default: props => { captured.ReportModal = props; return null; } }));
vi.mock('../../src/components/AppealModal', () => ({ default: props => { captured.AppealModal = props; return null; } }));
vi.mock('../../src/components/AuthModal', () => ({ default: props => { captured.AuthModal = props; return null; } }));
vi.mock('../../src/components/LiveStreamModal', () => ({ default: props => { captured.LiveStreamModal = props; return null; } }));
vi.mock('../../src/components/CreateLiveStreamModal', () => ({ default: props => { captured.CreateLiveStreamModal = props; return null; } }));
vi.mock('../../src/components/OfflineFallbackView', () => ({ default: props => { captured.OfflineFallbackView = props; return null; } }));

import * as api from '../../src/api/client';
import { livestreamService } from '../../src/services/livestreamService';
import App from '../../src/App';
import { viewer, author, post, installBrowserFixtures, TestSocket } from '../helpers/browser-fixtures';

const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  });
};

const invoke = async (component, method, ...args) => {
  let result;
  await act(async () => {
    result = await captured[component][method](...args);
  });
  await flush();
  return result;
};

const go = async tab => invoke('Navbar', 'setActiveTab', tab);

const open = async (user = viewer) => {
  installBrowserFixtures(user);
  render(<App />);
  await flush();
};

beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/');
  for (const key of Object.keys(captured)) delete captured[key];
  for (const name of methods) api[name].mockReset().mockResolvedValue({ success: true, data: [] });
  api.fetchPosts.mockResolvedValue({ success: true, data: [post] });
  api.fetchStories.mockResolvedValue({ success: true, data: [] });
  api.fetchStoryByIdApi.mockResolvedValue({ success: true, data: null });
  api.fetchUserStoriesApi.mockResolvedValue({ success: true, data: [] });
  livestreamService.getActiveStreams.mockReset().mockResolvedValue([]);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(window, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

test('storyId loads the single story, then prefers the author active tray for the viewer', async () => {
  await open();
  await go('notifications');

  api.fetchStoryByIdApi.mockResolvedValue({
    data: {
      id: '777',
      author_id: author.id,
      author_name: author.name,
      author_username: author.username,
      author_avatar: author.avatar,
      story_type: 'text',
      text_content: 'Xin chào',
      expires_at: '2099-01-01T00:00:00Z',
    },
  });
  const activeTray = {
    author: { id: author.id, name: author.name },
    stories: [{ id: '777' }, { id: '778' }],
  };
  api.fetchUserStoriesApi.mockResolvedValue({ data: activeTray });

  const result = await invoke('NotificationsView', 'onOpenStoryViewer', { storyId: '777' });

  expect(result).toEqual({ success: true });
  expect(api.fetchStoryByIdApi).toHaveBeenCalledWith('777', viewer.id);
  expect(api.fetchUserStoriesApi).toHaveBeenCalledWith(author.id);
  expect(captured.StoryViewerModal).toBeTruthy();
  expect(captured.StoryViewerModal.isOpen).toBe(true);
  expect(captured.StoryViewerModal.initialStoryId).toBe('777');
  expect(captured.StoryViewerModal.tray.author.id).toBe(author.id);
  expect(captured.StoryViewerModal.tray.stories.map(story => story.id)).toEqual(['777', '778']);
});

test('storyId with no author tray falls back to a normalized single-story tray owned by the viewer', async () => {
  await open();
  await go('notifications');

  api.fetchStoryByIdApi.mockResolvedValue({
    data: {
      id: 778,
      author_id: viewer.id,
      author_name: viewer.name,
      author_username: viewer.username,
      author_avatar: viewer.avatar,
      story_type: 'image',
      media_url: '/story.png',
      text_content: 'Ảnh mới',
      background_style: '{"gradient":"purple"}',
      expires_at: '2099-01-01T00:00:00Z',
    },
  });
  api.fetchUserStoriesApi.mockRejectedValue(new Error('tray unavailable'));

  const result = await invoke('NotificationsView', 'onOpenStoryViewer', { storyId: '778' });

  expect(result).toEqual({ success: true });
  const modal = captured.StoryViewerModal;
  expect(modal.initialStoryId).toBe('778');
  expect(modal.tray.isSelf).toBe(true);
  expect(modal.tray.author).toMatchObject({
    id: viewer.id,
    name: viewer.name,
    username: viewer.username,
    avatar: viewer.avatar,
  });
  expect(modal.tray.stories).toHaveLength(1);
  expect(modal.tray.stories[0]).toMatchObject({
    id: '778',
    storyType: 'image',
    mediaUrl: '/story.png',
    textContent: 'Ảnh mới',
    backgroundStyle: { gradient: 'purple' },
    isExpired: false,
  });
});

test('an expired story from another author is blocked before the viewer opens', async () => {
  await open();
  await go('notifications');

  api.fetchStoryByIdApi.mockResolvedValue({
    data: { id: '779', author_id: author.id, expires_at: '2000-01-01T00:00:00Z' },
  });

  const result = await invoke('NotificationsView', 'onOpenStoryViewer', { storyId: '779' });

  expect(result).toEqual({ expired: true, canView: false });
  expect(captured.StoryViewerModal).toBeUndefined();
  expect(api.fetchUserStoriesApi).not.toHaveBeenCalled();
});

test('a failed story lookup reports deleted instead of opening an unrelated tray', async () => {
  await open();
  await go('notifications');

  api.fetchStoryByIdApi.mockRejectedValue(new Error('404 not found'));

  const result = await invoke('NotificationsView', 'onOpenStoryViewer', { storyId: '780' });

  expect(result).toEqual({ deleted: true, canView: false });
  expect(captured.StoryViewerModal).toBeUndefined();
  expect(console.warn).toHaveBeenCalledWith('Không thể tải tin theo ID:', '404 not found');
});

test('realtime POST_CREATED prepends the post and dispatches a feed event', async () => {
  await open();
  const socket = TestSocket.instances[0];
  expect(socket).toBeTruthy();

  const feedEvents = [];
  const onFeed = event => feedEvents.push(event);
  window.addEventListener('nexussocial:feed-realtime', onFeed);
  const before = captured.HomeView.posts.length;

  await act(async () => {
    socket.emit('message', { type: 'POST_CREATED', post: { ...post, id: '9999', author: viewer } });
  });
  await flush();
  window.removeEventListener('nexussocial:feed-realtime', onFeed);

  expect(captured.HomeView.posts).toHaveLength(before + 1);
  expect(captured.HomeView.posts[0].id).toBe('9999');
  expect(feedEvents).toHaveLength(1);
  expect(feedEvents[0].detail).toMatchObject({ type: 'POST_CREATED' });
});

test('realtime GROUP_* events dispatch to the group channel without touching the feed', async () => {
  await open();
  const socket = TestSocket.instances[0];
  expect(socket).toBeTruthy();

  const feedEvents = [];
  const groupEvents = [];
  const onFeed = event => feedEvents.push(event);
  const onGroup = event => groupEvents.push(event);
  window.addEventListener('nexussocial:feed-realtime', onFeed);
  window.addEventListener('nexussocial:group-realtime', onGroup);
  const before = captured.HomeView.posts.length;

  await act(async () => {
    socket.emit('message', { type: 'GROUP_POST_CREATED', post: { ...post, id: '8888' } });
  });
  await flush();
  window.removeEventListener('nexussocial:feed-realtime', onFeed);
  window.removeEventListener('nexussocial:group-realtime', onGroup);

  expect(groupEvents).toHaveLength(1);
  expect(groupEvents[0].detail).toMatchObject({ type: 'GROUP_POST_CREATED' });
  expect(feedEvents).toHaveLength(0);
  expect(captured.HomeView.posts).toHaveLength(before);
});

test('invalid realtime JSON is logged and leaves the feed untouched', async () => {
  await open();
  const socket = TestSocket.instances[0];
  expect(typeof socket.onmessage).toBe('function');
  const before = captured.HomeView.posts.length;

  await act(async () => {
    socket.onmessage(new MessageEvent('message', { data: '{not-json' }));
  });
  await flush();

  expect(console.warn).toHaveBeenCalledWith('Realtime parse error:', expect.anything());
  expect(captured.HomeView.posts).toHaveLength(before);
});

test('?storyId= query auto-opens the viewer on mount and cleans the URL', async () => {
  window.history.replaceState(null, '', '/?storyId=555');
  api.fetchStoryByIdApi.mockResolvedValue({
    data: {
      id: '555',
      author_id: author.id,
      author_name: author.name,
      story_type: 'text',
      text_content: 'Từ liên kết',
      expires_at: '2099-01-01T00:00:00Z',
    },
  });
  api.fetchUserStoriesApi.mockResolvedValue({
    data: { author: { id: author.id }, stories: [{ id: '555' }] },
  });

  await open();
  await flush();

  expect(api.fetchStoryByIdApi).toHaveBeenCalledWith('555', viewer.id);
  expect(captured.StoryViewerModal).toBeTruthy();
  expect(captured.StoryViewerModal.initialStoryId).toBe('555');
  expect(window.location.search).toBe('');
});

test('initial URL opens a numeric group request and ignores an invalid group post id', async () => {
  window.history.replaceState(null, '', '/?groupId=42&groupPostId=bad');
  await open();
  expect(captured.CommunityGroupsView.initialGroupRequest).toMatchObject({ groupId: '42', postId: '' });
  expect(captured.Navbar.activeTab).toBe('groups');
});

test('initial URL opens post detail and parses hashtag routes', async () => {
  window.history.replaceState(null, '', '/#post-101');
  await open();
  expect(captured.PostDetailView.postId).toBe('101');

  cleanup();
  window.history.replaceState(null, '', '/#hashtag/wings');
  await open();
  expect(captured.HashtagView.hashtag || captured.HashtagView.tag).toMatch(/wings/i);
  expect(captured.Navbar.activeTab).toBe('hashtag');
});

test('anonymous protected URL is redirected to home with the login modal', async () => {
  installBrowserFixtures(null);
  window.history.replaceState(null, '', '/#moderation');
  render(<App />);
  await flush();
  expect(captured.Navbar.activeTab).toBe('home');
  expect(captured.AuthModal.isOpen).toBe(true);
});

test('browser back navigation restores post, profile and public tab states', async () => {
  await open();
  window.history.replaceState({ tab: 'post', postId: '101' }, '', '/#post-101');
  await act(async () => window.dispatchEvent(new PopStateEvent('popstate', { state: { tab: 'post', postId: '101' } })));
  await flush();
  expect(captured.PostDetailView.postId).toBe('101');

  const viewedUser = { id: author.id, name: author.name };
  window.history.replaceState({ tab: 'profile', viewedUser }, '', '/#profile');
  await act(async () => window.dispatchEvent(new PopStateEvent('popstate', { state: { tab: 'profile', viewedUser } })));
  await flush();
  expect(captured.ProfileView.viewedUser).toEqual(viewedUser);

  window.history.replaceState({ tab: 'home' }, '', '/#home');
  await act(async () => window.dispatchEvent(new PopStateEvent('popstate', { state: { tab: 'home' } })));
  await flush();
  expect(captured.HomeView).toBeTruthy();
});

test('feed excludes blocked and other users private posts but keeps the current user private posts', async () => {
  api.fetchPosts.mockResolvedValue({ success: true, data: [
    { ...post, id: 'blocked-post', author_id: author.id, author },
    { ...post, id: 'private-post', author_id: author.id, author, privacy: 'private' },
    { ...post, id: 'own-private-post', author_id: viewer.id, author: viewer, privacy: 'only_me' },
  ] });

  installBrowserFixtures(viewer);
  localStorage.setItem('nexussocial_blocked_users', JSON.stringify([{ id: author.id }]));
  render(<App />);
  await flush();

  expect(captured.HomeView.posts.map(item => item.id)).toEqual(['own-private-post']);
});

test('malformed blocked-user storage is ignored by the feed filter', async () => {
  installBrowserFixtures(viewer);
  localStorage.setItem('nexussocial_blocked_users', '{invalid json');
  render(<App />);
  await flush();
  expect(captured.HomeView.posts).toHaveLength(1);
});

test('successful post edits clear their temporary notice after the timeout', async () => {
  api.updatePost.mockResolvedValue({ data: { ...post, content: 'Edited from the feed' } });
  await open();

  await invoke('HomeView', 'onEditPost', post.id, { content: 'Edited from the feed' });
  expect(captured.HomeView.posts[0].inlineNotice).toBeTruthy();

  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  await flush();
  expect(captured.HomeView.posts[0].inlineNotice).toBeFalsy();
});

test('live stream cleanup tolerates a media stream that throws while reading tracks', async () => {
  await open();
  await invoke('HomeView', 'onOpenLiveStream');
  await invoke('CreateLiveStreamModal', 'onCreateStream', { title: 'Live' }, {
    getTracks() { throw new Error('Media stream already stopped'); },
  });

  await expect(invoke('LiveStreamModal', 'onClose')).resolves.toBeUndefined();
  expect(captured.LiveStreamModal.isOpen).toBe(false);
});

test('App forwards its account, admin, notification, live and modal actions to orchestration handlers', async () => {
  await open({ ...viewer, role: 'ADMIN' });

  await go('settings');
  await invoke('SettingsView', 'onSetTheme', 'dark');
  expect(captured.SettingsView.theme).toBe('dark');

  await go('admin');
  await invoke('AdminDashboardView', 'onNavigateToModeration');
  expect(captured.ModeratorView).toBeTruthy();
  await invoke('ModeratorView', 'onUnhidePost', '101');
  await invoke('ModeratorView', 'onRefresh');

  await go('notifications');
  await invoke('NotificationsView', 'onRefresh');
  await invoke('NotificationToast', 'onClose');
  await invoke('NotificationToast', 'onClick');
  expect(captured.Navbar.activeTab).toBe('notifications');

  await go('profile');
  await invoke('ProfileView', 'onOpenSettings');
  expect(captured.SettingsView).toBeTruthy();

  await go('home');
  await invoke('Navbar', 'onOpenAuthModal', 'register');
  expect(captured.AuthModal.initialTab).toBe('register');
  await invoke('AuthModal', 'onAuthSuccess', { ...viewer, role: 'USER' });
  expect(captured.Navbar.currentUser.id).toBe(viewer.id);

  await invoke('HomeView', 'onOpenAiLab');
  expect(captured.AiModerationModal.isOpen).toBe(true);
  await invoke('AiModerationModal', 'onClose');
  await invoke('HomeView', 'onOpenAuthModal', 'login');
  await invoke('AuthModal', 'onClose');
  await invoke('HomeView', 'onRequireAuth');
  await invoke('HomeView', 'onRequireLogin');
  expect(window.alert).toHaveBeenCalled();

  await invoke('HomeView', 'onOpenLiveStream');
  await invoke('CreateLiveStreamModal', 'onClose');
});

test('App resolves a clean comment report without blindly overriding the author account sanction', async () => {
  const commentReport = {
    id: 'report-comment-clean', targetType: 'comment', targetId: '201', parentPostId: '101',
    status: 'pending', targetAuthor: { id: viewer.id }, contentExcerpt: 'Comment to restore',
  };
  api.fetchReportsList.mockResolvedValue({ success: true, data: [commentReport] });
  await open({ ...viewer, role: 'ADMIN', status: 'cooldown' });
  await go('moderation');
  await invoke('ModeratorView', 'onResolveReport', commentReport.id, {
    status: 'resolved_violation', newLabel: 'Normal', oldLabel: 'Toxic',
  });
  expect(api.resolveReportApi).toHaveBeenCalledWith(expect.objectContaining({ reportId: commentReport.id, status: 'resolved_violation' }));
  expect(captured.Navbar.currentUser.status).toBe('cooldown');
});

test('main.jsx mounts App into #root inside React.StrictMode via createRoot', async () => {
  vi.useRealTimers();
  vi.resetModules();

  const render = vi.fn();
  const createRoot = vi.fn(() => ({ render }));
  const MockApp = () => null;
  vi.doMock('react-dom/client', () => ({ createRoot }));
  vi.doMock('../../src/App.jsx', () => ({ default: MockApp }));

  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);

  try {
    await import('../../src/main.jsx');

    expect(createRoot).toHaveBeenCalledWith(root);
    expect(render).toHaveBeenCalledTimes(1);
    const element = render.mock.calls[0][0];
    expect(element.type).toBe(StrictMode);
    expect(element.props.children.type).toBe(MockApp);
  } finally {
    vi.doUnmock('../../src/App.jsx');
    vi.doUnmock('react-dom/client');
    vi.resetModules();
    root.remove();
  }
});
