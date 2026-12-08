// @vitest-environment jsdom
// App orchestration unit tests isolate child rendering; full component interactions have their own suites.
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,render} from '@testing-library/react';
const captured=vi.hoisted(()=>({}));
const methods=vi.hoisted(()=>['fetchPosts','fetchPostById','createComment','updatePost','deletePost','sharePost','resolveReportApi','createReportApi','fetchReportsList','fetchAppealsList','createAppealApi','resolveAppealApi','fetchAiOverridesList','createAiOverrideApi','fetchStories','fetchStoryByIdApi','fetchUserStoriesApi']);
vi.mock('../../src/api/client',async original=>({...await original(),...Object.fromEntries(methods.map(name=>[name,vi.fn()]))}));
vi.mock('../../src/services/livestreamService',()=>({livestreamService:{getActiveStreams:vi.fn().mockResolvedValue([]),createLiveStream:vi.fn(),endLiveStream:vi.fn()}}));
vi.mock('../../src/components/Navbar',()=>({default:props=>{captured.Navbar=props;return null;}}));
vi.mock('../../src/components/BottomNav',()=>({default:props=>{captured.BottomNav=props;return null;}}));
vi.mock('../../src/components/HomeView',()=>({default:props=>{captured.HomeView=props;return null;}}));
vi.mock('../../src/components/CommunityGroupsView',()=>({default:props=>{captured.CommunityGroupsView=props;return null;}}));
vi.mock('../../src/components/HashtagView',()=>({default:props=>{captured.HashtagView=props;return null;}}));
vi.mock('../../src/components/FriendsView',()=>({default:props=>{captured.FriendsView=props;return null;}}));
vi.mock('../../src/components/MessagesView',()=>({default:props=>{captured.MessagesView=props;return null;}}));
vi.mock('../../src/components/NotificationsView',()=>({default:props=>{captured.NotificationsView=props;return null;}}));
vi.mock('../../src/components/NotificationToast',()=>({default:props=>{captured.NotificationToast=props;return null;}}));
vi.mock('../../src/components/ProfileView',()=>({default:props=>{captured.ProfileView=props;return null;}}));
vi.mock('../../src/components/AdminDashboardView',()=>({default:props=>{captured.AdminDashboardView=props;return null;}}));
vi.mock('../../src/components/ModeratorView',()=>({default:props=>{captured.ModeratorView=props;return null;}}));
vi.mock('../../src/components/SettingsView',()=>({default:props=>{captured.SettingsView=props;return null;}}));
vi.mock('../../src/components/PostDetailView',()=>({default:props=>{captured.PostDetailView=props;return null;}}));
vi.mock('../../src/components/StoryViewerModal',()=>({default:props=>{captured.StoryViewerModal=props;return null;}}));
vi.mock('../../src/components/AiModerationModal',()=>({default:props=>{captured.AiModerationModal=props;return null;}}));
vi.mock('../../src/components/ReportModal',()=>({default:props=>{captured.ReportModal=props;return null;}}));
vi.mock('../../src/components/AppealModal',()=>({default:props=>{captured.AppealModal=props;return null;}}));
vi.mock('../../src/components/AuthModal',()=>({default:props=>{captured.AuthModal=props;return null;}}));
vi.mock('../../src/components/LiveStreamModal',()=>({default:props=>{captured.LiveStreamModal=props;return null;}}));
vi.mock('../../src/components/CreateLiveStreamModal',()=>({default:props=>{captured.CreateLiveStreamModal=props;return null;}}));
vi.mock('../../src/components/OfflineFallbackView',()=>({default:props=>{captured.OfflineFallbackView=props;return null;}}));
import * as api from '../../src/api/client';
import {livestreamService} from '../../src/services/livestreamService';
import App from '../../src/App';
import {viewer,author,post,installBrowserFixtures,TestSocket} from '../helpers/browser-fixtures';
const flush=async()=>act(async()=>{for(let i=0;i<8;i++)await Promise.resolve();});
const invoke=async(component,method,...args)=>{let result;await act(async()=>{result=await captured[component][method](...args);});await flush();return result;};
const go=async tab=>invoke('Navbar','setActiveTab',tab);
const open=async(user=viewer)=>{installBrowserFixtures(user);render(<App/>);await flush();if(captured.Navbar?.activeTab!=='home')await go('home');};
const report={id:'r1',targetId:'101',targetType:'post',targetAuthor:author,reporter:viewer,contentExcerpt:'Nội dung kiểm duyệt',reason:'toxic',status:'pending'};
const appeal={id:'a1',contentId:'101',contentType:'post',originalText:'Nội dung kiểm duyệt',aiPredictedLabel:'Toxic',user:author,status:'pending'};
beforeEach(()=>{vi.useFakeTimers();window.history.replaceState(null,'','/');for(const key of Object.keys(captured))delete captured[key];for(const name of methods)api[name].mockReset().mockResolvedValue({success:true,data:[]});api.fetchPosts.mockResolvedValue({data:[{...post,comments:[{id:'201',author,content:'Bình luận gốc'}]}]});api.fetchPostById.mockResolvedValue({data:post});api.fetchReportsList.mockResolvedValue({data:[report]});api.fetchAppealsList.mockResolvedValue({data:[appeal]});api.updatePost.mockResolvedValue({data:{...post,content:'Đã sửa bài'}});api.createComment.mockResolvedValue({data:{id:'202',content:'Bình luận mới',author:viewer}});api.resolveReportApi.mockResolvedValue({success:true});api.resolveAppealApi.mockResolvedValue({success:true});livestreamService.createLiveStream.mockReset().mockResolvedValue({id:'l1',streamer_id:viewer.id});livestreamService.endLiveStream.mockReset().mockResolvedValue();vi.spyOn(console,'warn').mockImplementation(()=>{});vi.spyOn(console,'error').mockImplementation(()=>{});vi.spyOn(window,'alert').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();window.history.replaceState(null,'','/');});
test('new posts are prepended exactly once and increment their author count',async()=>{await open();const created={...post,id:'102',author:viewer,content:'Mới đăng'};await invoke('HomeView','onAddPost',created);await invoke('HomeView','onAddPost',created);expect(captured.HomeView.posts.filter(item=>item.id==='102')).toHaveLength(1);expect(captured.Navbar.postsCount).toBe(1);});
test.each(['Toxic','Hate Speech','Violence'])('adding a hidden %s post excludes it from the public feed',async label=>{await open();await invoke('HomeView','onAddPost',{...post,id:'102',aiStatus:{label,status:'hidden'},moderationStatus:'hidden'});expect(captured.HomeView.posts.some(item=>item.id==='102')).toBe(false);});
test('cooldown after creating a post updates the authenticated account',async()=>{await open();await invoke('HomeView','onAddPost',{...post,id:'102'}, {cooldown_until:'2099-01-01',reason:'Violence'},{content:'Rejected'});expect(captured.Navbar.currentUser.status).toBe('cooldown');expect(JSON.parse(localStorage.getItem('nexussocial_current_user')).status).toBe('cooldown');});
test('post menu coordination opens one post then closes it',async()=>{await open();await invoke('HomeView','onTogglePostMenu','101');expect(captured.HomeView.openPostMenuId).toBe('101');await invoke('HomeView','onClosePostMenu');expect(captured.HomeView.openPostMenuId).toBeNull();});
test('post edit calls the API and propagates the updated content',async()=>{await open();await invoke('HomeView','onEditPost','101',{content:'Đã sửa bài',privacy:'friends'});expect(api.updatePost).toHaveBeenCalledWith(expect.objectContaining({postId:'101',userId:viewer.id,privacy:'friends'}));expect(captured.HomeView.posts[0].content).toBe('Đã sửa bài');});
test('edit nudges do not overwrite the original post',async()=>{api.updatePost.mockResolvedValue({nudge:true,message:'Cân nhắc'});await open();expect(await invoke('HomeView','onEditPost','101',{content:'Chưa được lưu'})).toMatchObject({nudge:true});expect(captured.HomeView.posts[0].content).toBe(post.content);});
test('editing a disappeared post produces a clear missing-post error',async()=>{api.updatePost.mockRejectedValue(Object.assign(Error('missing'),{status:404}));await open();await expect(invoke('HomeView','onEditPost','101',{content:'Changed'})).rejects.toThrow('Bài viết không tồn tại');});
test('other edit failures remain failures rather than successful local saves',async()=>{api.updatePost.mockRejectedValue(Error('Database unavailable'));await open();await expect(invoke('HomeView','onEditPost','101',{content:'Changed'})).rejects.toThrow('Database unavailable');});
test('comment-only updates replace the comment list without a post mutation request',async()=>{await open();await invoke('HomeView','onEditPost','101',{comments:[{id:'300',content:'Sửa bình luận'}],commentsCount:1});expect(captured.HomeView.posts[0].comments[0].id).toBe('300');expect(api.updatePost).not.toHaveBeenCalled();});
test('final rejected media removes a post from state',async()=>{await open();await invoke('HomeView','onEditPost','101',{imageModeration:{status:'rejected_final'}});expect(captured.HomeView.posts).toEqual([]);});
test('comment moderation updates only the selected comment',async()=>{await open();await invoke('HomeView','onEditPost','101',{commentModeration:{id:'201',imageModeration:{status:'appeal_pending'}}});expect(captured.HomeView.posts[0].comments[0].imageModeration.status).toBe('appeal_pending');});
test('deletion calls the server and removes the post from visible content',async()=>{await open();await invoke('HomeView','onDeletePost','101');expect(api.deletePost).toHaveBeenCalledWith({userId:viewer.id,postId:'101'});expect(captured.HomeView.posts[0].inlineNotice.type).toBe('delete');});
test('delete errors retain the post and propagate to its dialog',async()=>{api.deletePost.mockRejectedValue(Error('Delete failed'));await open();await expect(invoke('HomeView','onDeletePost','101')).rejects.toThrow('Delete failed');expect(captured.HomeView.posts[0].id).toBe('101');});
test('saved and shared posts propagate between feed instances',async()=>{await open();await invoke('HomeView','onToggleSave','101',true);expect(captured.HomeView.posts[0].isSaved).toBe(true);await invoke('HomeView','onSharePost',{...post,id:'103'});expect(captured.HomeView.posts[0].id).toBe('103');});
test('comment creation appends the server ID and preserves its reply parent',async()=>{await open();await invoke('HomeView','onAddComment','101',{id:'local',content:'Bình luận mới',parentId:'201'});expect(api.createComment).toHaveBeenCalledWith(expect.objectContaining({postId:'101',parentId:'201',content:'Bình luận mới'}));expect(captured.HomeView.posts[0].comments.at(-1)).toMatchObject({id:'202',parentId:'201'});});
test('comment nudges preserve the content without appending a rejected comment',async()=>{api.createComment.mockResolvedValue({nudge:true,message:'Cân nhắc',warningType:'toxic'});await open();expect(await invoke('HomeView','onAddComment','101',{id:'local',content:'Nháp'})).toMatchObject({nudge:true,content:'Nháp'});expect(captured.HomeView.posts[0].comments).toHaveLength(1);});
test.each([{isAuthorBlacklisted:true,data:{id:'202'}},{data:{id:'202',is_hidden:true}}])('hidden comments stay absent from the feed',async response=>{api.createComment.mockResolvedValue(response);await open();await invoke('HomeView','onAddComment','101',{id:'local',content:'Hidden'});expect(captured.HomeView.posts[0].comments).toHaveLength(1);});
test('comment cooldown responses update the account restriction',async()=>{api.createComment.mockResolvedValue({cooldown:{cooldown_until:'2099-01-01',reason:'Violation'},data:{id:'202',content:'Saved'}});await open();await invoke('HomeView','onAddComment','101',{id:'local',content:'Draft'});expect(captured.Navbar.currentUser.status).toBe('cooldown');});
test('comment errors with cooldown metadata still synchronize the penalty',async()=>{api.createComment.mockRejectedValue(Object.assign(Error('Violation'),{cooldown:{cooldown_until:'2099-01-01'}}));await open();await invoke('HomeView','onAddComment','101',{id:'local',content:'Draft'});expect(captured.Navbar.currentUser.status).toBe('cooldown');});
test('post search and hashtag selection preserve their navigation state',async()=>{await open();await invoke('Navbar','onSearchPosts','kiểm thử');expect(captured.HomeView.searchQuery).toBe('kiểm thử');await invoke('HomeView','onClearSearch');expect(captured.HomeView.searchQuery).toBe('');await invoke('HomeView','onSelectHashtag','#WINGS');expect(captured.HashtagView.tag).toBe('wings');await invoke('HashtagView','onBack');expect(captured.Navbar.activeTab).toBe('home');});
test('profile navigation passes the selected author rather than the viewer',async()=>{await open();await invoke('HomeView','onOpenProfile',author);expect(captured.ProfileView.viewedUser.id).toBe(author.id);await invoke('ProfileView','onBack');expect(captured.Navbar.activeTab).toBe('home');});
test('friend chat navigation opens the selected recipient',async()=>{await open();await go('friends');await invoke('FriendsView','onOpenChat',author);expect(captured.MessagesView.initialChatUserId).toBe(author.id);});
test('group navigation validates and forwards a target post',async()=>{await open();await invoke('HomeView','onOpenGroup','1','101');expect(captured.CommunityGroupsView.initialGroupRequest).toMatchObject({groupId:'1',postId:'101'});await invoke('CommunityGroupsView','onInitialGroupOpened',captured.CommunityGroupsView.initialGroupRequest.requestId);expect(captured.CommunityGroupsView.initialGroupRequest).toBeNull();});
test('post-detail navigation uses a cached post and records its return destination',async()=>{await open();await invoke('HomeView','onViewPost','101',{type:'comment',targetCommentId:'201'});expect(captured.PostDetailView.postId).toBe('101');expect(captured.PostDetailView.meta.targetCommentId).toBe('201');await invoke('PostDetailView','onBack');expect(captured.Navbar.activeTab).toBe('home');});
test('uncached post navigation fetches its server snapshot',async()=>{await open();await invoke('HomeView','onViewPost','999');expect(api.fetchPostById).toHaveBeenCalled();expect(captured.PostDetailView.postId).toBe('999');});
test('theme toggling and logout update the active identity and storage',async()=>{await open();await invoke('Navbar','onToggleTheme');expect(captured.Navbar.theme).toBe('dark');await invoke('Navbar','onLogout');expect(captured.Navbar.currentUser).toBeNull();expect(localStorage.getItem('nexussocial_token')).toBeNull();expect(captured.AuthModal.isOpen).toBe(true);});
test('create-live workflow transfers media ownership and ends the created room',async()=>{await open();await invoke('HomeView','onOpenLiveStream');expect(captured.CreateLiveStreamModal.isOpen).toBe(true);const track={stop:vi.fn()},stream={getTracks:()=>[track]};await invoke('CreateLiveStreamModal','onCreateStream',{title:'Live'},stream);expect(captured.LiveStreamModal.mode).toBe('broadcast');await invoke('LiveStreamModal','onEndStream','l1');expect(track.stop).toHaveBeenCalledOnce();expect(livestreamService.endLiveStream).toHaveBeenCalledWith('l1');});
test.each([viewer.id,author.id])('watching stream owned by %s selects the correct role',async id=>{await open();await invoke('HomeView','onWatchStream',{id:'l2',streamer_id:id});expect(captured.LiveStreamModal.mode).toBe(id===viewer.id?'broadcast':'view');await invoke('LiveStreamModal','onClose');expect(captured.LiveStreamModal.isOpen).toBe(false);});
test('report submission uses authenticated attribution and opens the correct target',async()=>{await open();await invoke('HomeView','onOpenReportModal',report);expect(captured.ReportModal.target).toBe(report);await invoke('ReportModal','onSubmitReport',report);expect(api.createReportApi).toHaveBeenCalledWith(expect.objectContaining({targetId:'101',reporter:{id:viewer.id,name:viewer.name}}),viewer.id);await invoke('ReportModal','onClose');expect(captured.ReportModal.isOpen).toBe(false);});
test('appeal submission updates its original post and persists to the API',async()=>{await open();await invoke('HomeView','onOpenAppealModal',post);await invoke('AppealModal','onSubmitAppeal',{...appeal,appealReason:'Sai ngữ cảnh'});expect(api.createAppealApi).toHaveBeenCalledWith(expect.objectContaining({contentId:'101',appealReason:'Sai ngữ cảnh'}),viewer.id);expect(captured.HomeView.posts[0].appeal.status).toBe('pending');});
test.each(['Normal','Toxic','Hate Speech','Violence'])('moderation resolution changes post policy to %s',async label=>{await open({...viewer,role:'ADMIN'});await go('moderation');await invoke('ModeratorView','onResolveReport','r1',{status:'resolved_violation',newLabel:label,oldLabel:'Normal',adminNotes:'Reviewed'});expect(api.resolveReportApi).toHaveBeenCalled();await go('home');const stored=captured.Navbar.clientPosts.find(item=>item.id==='101');expect(stored.ai_label||stored.aiStatus?.label).toBe(label);});
test.each(['Normal','Toxic','Hate Speech','Violence'])('approved appeal applies the %s visibility policy',async label=>{await open({...viewer,role:'ADMIN'});await go('moderation');await invoke('ModeratorView','onResolveAppeal','a1',{status:'approved',newLabel:label,adminNotes:'Reviewed'});expect(api.resolveAppealApi).toHaveBeenCalled();expect(captured.ModeratorView.posts.find(item=>item.id==='101').ai_label).toBe(label);});
test('rejected appeals persist without rewriting content',async()=>{await open({...viewer,role:'ADMIN'});await go('moderation');await invoke('ModeratorView','onResolveAppeal','a1','rejected','Reason');expect(api.resolveAppealApi).toHaveBeenCalled();});
test('rejecting a comment appeal updates only the matching comment state',async()=>{api.fetchAppealsList.mockResolvedValue({success:true,data:[{id:'app-2',contentType:'comment',contentId:'201',user:author,status:'pending'}]});await open({...viewer,role:'ADMIN'});await go('moderation');await invoke('ModeratorView','onResolveAppeal','app-2','rejected','Reason');expect(api.resolveAppealApi).toHaveBeenCalledWith(expect.objectContaining({appealId:'app-2',status:'rejected'}));});

const rawStory = {
  id: 19, author_id: author.id, author_name: author.name, author_username: author.username,
  story_type: 'image', media_url: '/story.png', text_content: 'Ảnh kiểm thử',
  background_style: '{"overlayColor":"#eee"}',
};

test('story notifications open the author tray at the referenced story and viewer', async () => {
  const tray = { author, stories: [{ id: 17 }, { id: 19 }] };
  api.fetchStoryByIdApi.mockResolvedValue({ data: rawStory });
  api.fetchUserStoriesApi.mockResolvedValue({ data: tray });
  await open();
  await go('notifications');
  expect(await invoke('NotificationsView', 'onOpenStoryViewer', {
    storyId: 19, initialShowViewers: true, targetViewerId: author.id,
  })).toEqual({ success: true });
  expect(captured.StoryViewerModal).toMatchObject({
    tray, initialStoryId: '19', initialShowViewers: true, targetViewerId: author.id,
  });
  await invoke('StoryViewerModal', 'onClose');
});

test.each([
  ['valid JSON', rawStory.background_style, { overlayColor: '#eee' }],
  ['invalid JSON', '{broken', {}],
  ['object', { zoomLevel: 1.2 }, { zoomLevel: 1.2 }],
])('single-story view accepts %s metadata when the author tray is unavailable', async (_label, background, expected) => {
  api.fetchStoryByIdApi.mockResolvedValue({ data: { ...rawStory, background_style: background } });
  api.fetchUserStoriesApi.mockRejectedValue(Error('Tray unavailable'));
  await open();
  await go('notifications');
  expect(await invoke('NotificationsView', 'onOpenStoryViewer', { storyId: 19 })).toEqual({ success: true });
  expect(captured.StoryViewerModal.tray.stories[0]).toMatchObject({
    id: '19', mediaUrl: '/story.png', storyType: 'image', backgroundStyle: expected,
  });
});

test.each([
  { isExpired: true },
  { expires_at: '2001-01-01' },
  { canView: false },
])('expired or unavailable story links do not open content (%j)', async fields => {
  api.fetchStoryByIdApi.mockResolvedValue({ data: { ...rawStory, ...fields } });
  await open();
  await go('notifications');
  expect(await invoke('NotificationsView', 'onOpenStoryViewer', { storyId: 19 }))
    .toEqual({ expired: true, canView: false });
  expect(captured.StoryViewerModal).toBeUndefined();
});

test('an expired story remains available in its owner archive', async () => {
  api.fetchStoryByIdApi.mockResolvedValue({ data: { ...rawStory, isExpired: true, author_id: viewer.id } });
  await open();
  await go('notifications');
  expect(await invoke('NotificationsView', 'onOpenStoryViewer', { storyId: 19 })).toEqual({ success: true });
  expect(captured.StoryViewerModal.tray).toMatchObject({ isSelf: true, stories: [{ isExpired: true }] });
  expect(api.fetchUserStoriesApi).not.toHaveBeenCalled();
});

test('missing direct story links never fall through to unrelated stories', async () => {
  api.fetchStoryByIdApi.mockRejectedValue(Object.assign(Error('Missing'), { status: 404 }));
  await open();
  await go('notifications');
  const count = api.fetchStories.mock.calls.length;
  expect(await invoke('NotificationsView', 'onOpenStoryViewer', { storyId: 19 }))
    .toEqual({ deleted: true, canView: false });
  expect(api.fetchStories).toHaveBeenCalledTimes(count);
  expect(captured.StoryViewerModal).toBeUndefined();
});

test('opening a user story falls back to that author in the public tray list', async () => {
  const tray = { author, stories: [{ id: 19 }] };
  api.fetchUserStoriesApi.mockRejectedValue(Error('Unavailable'));
  api.fetchStories.mockResolvedValue({ success: true, data: [tray] });
  await open();
  await go('notifications');
  expect(await invoke('NotificationsView', 'onOpenStoryViewer', { userId: author.id })).toEqual({ success: true });
  expect(captured.StoryViewerModal.tray).toEqual(tray);
});

test('direct story URL consumes the story parameter and preserves other query parameters', async () => {
  window.history.replaceState(null, '', '/?story=19&entry=share');
  api.fetchStoryByIdApi.mockResolvedValue({ data: rawStory });
  await open();
  expect(api.fetchStoryByIdApi).toHaveBeenCalledWith('19', viewer.id);
  expect(window.location.search).toBe('?entry=share');
  expect(captured.StoryViewerModal.initialStoryId).toBe('19');
});

test('realtime stream separates group events from feed changes and survives malformed events', async () => {
  const group = vi.fn();
  window.addEventListener('nexussocial:group-realtime', group, { once: true });
  await open();
  const source = TestSocket.instances.find(socket => socket.url.includes('/api/realtime/stream'));
  const groupEvent = { type: 'GROUP_POST_CREATED', postId: 'group-post' };
  act(() => source.emit('message', groupEvent));
  expect(group.mock.calls[0][0].detail).toEqual(groupEvent);
  act(() => source.onmessage({ data: '{invalid' }));
  expect(console.warn).toHaveBeenCalledWith('Realtime parse error:', expect.any(Error));
  const newPost = { ...post, id: '999', content: 'Bài realtime' };
  act(() => source.emit('message', { type: 'POST_CREATED', post: newPost }));
  expect(captured.HomeView.posts).toContainEqual(newPost);
  act(() => source.emit('message', { type: 'POST_DELETED', postId: newPost.id }));
  expect(captured.HomeView.posts.some(item => item.id === newPost.id)).toBe(false);
});

test('updating profile data synchronizes the displayed account and stored session', async () => {
  await open();
  await go('profile');
  await invoke('ProfileView', 'onUpdateUser', { name: 'Tên vừa thay đổi', bio: 'Hồ sơ QA' });
  expect(captured.Navbar.currentUser).toMatchObject({ id: viewer.id, name: 'Tên vừa thay đổi', bio: 'Hồ sơ QA' });
  expect(JSON.parse(localStorage.getItem('nexussocial_current_user')).name).toBe('Tên vừa thay đổi');
});

test('pinning a fourth post unpins the oldest post for the same author only', async () => {
  const pinned = Array.from({ length: 3 }, (_, i) => ({
    ...post, id: String(201 + i), author: viewer, isPinned: true, pinnedAt: `2026-10-0${i + 1}T00:00:00Z`,
  }));
  api.fetchPosts.mockResolvedValue({ data: [...pinned, { ...post, id: '204', author: viewer }] });
  await open();
  await go('profile');
  await invoke('ProfileView', 'onTogglePin', '204', true, '2026-11-01T00:00:00Z');
  expect(captured.ProfileView.posts.filter(item => item.isPinned).map(item => item.id)).toEqual(['202', '203', '204']);
  await invoke('ProfileView', 'onTogglePin', '204', false);
  expect(captured.ProfileView.posts.find(item => item.id === '204')).toMatchObject({ isPinned: false, pinnedAt: null });
});

test('dismissing the deletion notice removes the deleted post and preserves unrelated posts', async () => {
  await open();
  await invoke('HomeView', 'onSharePost', { ...post, id: '102' });
  await invoke('HomeView', 'onDeletePost', '101');
  await invoke('HomeView', 'onDismissNotice', '101');
  expect(captured.HomeView.posts.map(item => item.id)).toEqual(['102']);
});
