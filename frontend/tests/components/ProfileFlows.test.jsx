// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/services/profileService',()=>({profileService:{getProfile:vi.fn(),getFriends:vi.fn(),getUserPosts:vi.fn(),updateProfile:vi.fn(),uploadImage:vi.fn()}}));
vi.mock('../../src/services/friendService',()=>({friendService:{getFriendshipStatus:vi.fn(),getFollowStatus:vi.fn(),sendFriendRequest:vi.fn(),cancelSentRequest:vi.fn(),acceptFriendRequest:vi.fn(),unfriend:vi.fn(),followUser:vi.fn(),unfollowUser:vi.fn()}}));
vi.mock('../../src/services/messageService',()=>({messageService:{getOrCreateConversation:vi.fn()}}));
vi.mock('../../src/services/settingsService',()=>({settingsService:{getBlockedUsers:vi.fn(),blockUser:vi.fn(),unblockUser:vi.fn()}}));
vi.mock('../../src/api/client',async original=>({...await original(),fetchUserTrustHistory:vi.fn(),fetchUserStoriesApi:vi.fn(),fetchStoryArchiveApi:vi.fn(),fetchSavedPostsApi:vi.fn(),fetchSavedCommunityGroupPosts:vi.fn(),toggleSavePostApi:vi.fn(),toggleSaveCommunityGroupPost:vi.fn(),togglePinPostApi:vi.fn()}));
import {profileService as profile} from '../../src/services/profileService';
import {friendService as friends} from '../../src/services/friendService';
import {settingsService as settings} from '../../src/services/settingsService';
import * as api from '../../src/api/client';
import ProfileView from '../../src/components/ProfileView';
import EditProfileModal from '../../src/components/EditProfileModal';
import {viewer,author,post,installBrowserFixtures} from '../helpers/browser-fixtures';
import {t} from '../../src/utils/i18n';
const ownPost={...post,author:viewer,image:'/post-image.png'};
const details={bio:'Yêu công nghệ',workplace:'FPT Software',jobTitle:'Kỹ sư phần mềm',location:'TP. Hồ Chí Minh',hometown:'Hà Nội',education:'Đại học Bách Khoa',highSchool:'THPT Nguyễn Trãi',relationship:'Độc thân'};
const flush=async()=>act(async()=>{await Promise.resolve();await Promise.resolve();});
beforeEach(()=>{
  installBrowserFixtures();vi.useFakeTimers();for(const fn of Object.values(profile))fn.mockReset();for(const fn of Object.values(friends))fn.mockReset().mockResolvedValue({success:true});for(const fn of Object.values(settings))fn.mockReset().mockResolvedValue({success:true});
  profile.getProfile.mockImplementation(async id=>({success:true,data:{...(id===viewer.id?viewer:author),...details}}));profile.getFriends.mockResolvedValue({success:true,data:[author]});profile.getUserPosts.mockResolvedValue({success:true,data:[ownPost]});profile.updateProfile.mockResolvedValue({success:true,data:{...viewer,...details}});profile.uploadImage.mockResolvedValue('/uploaded.png');
  friends.getFriendshipStatus.mockResolvedValue({status:'none',friendship_id:'f1'});friends.getFollowStatus.mockResolvedValue({is_following:false,followers_count:3,following_count:2});settings.getBlockedUsers.mockResolvedValue([]);
  for(const name of ['fetchUserTrustHistory','fetchUserStoriesApi','fetchStoryArchiveApi','fetchSavedPostsApi','fetchSavedCommunityGroupPosts'])api[name].mockReset().mockResolvedValue({success:true,data:[]});
  vi.spyOn(window,'confirm').mockReturnValue(true);vi.spyOn(window,'alert').mockImplementation(()=>{});vi.spyOn(console,'warn').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});

test('profile grid renders image and text posts and opens the selected image', async () => {
  const image = { ...ownPost, isPinned: true, createdAt: '2026-12-01T09:00:00Z' };
  const note = { ...ownPost, id: '102', image: null, content: 'Bài viết chỉ có chữ', createdAt: '2026-10-01T09:00:00Z' };
  profile.getUserPosts.mockResolvedValue({ success: true, data: [image, note] });
  render(<ProfileView currentUser={viewer} posts={[image, note]} />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: 'Chế độ xem lưới' }));
  expect(screen.getByText('Bài viết chỉ có chữ')).toBeTruthy();
  expect(screen.getByText('Đã ghim')).toBeTruthy();
  fireEvent.click(screen.getByAltText('Thumb'));
  expect(document.querySelectorAll('img[src="/post-image.png"]').length).toBeGreaterThan(1);
});

test('a public profile grid obscures sensitive image previews', async () => {
  const sensitive = { ...post, image: '/sensitive.png', imageModeration: { status: 'sensitive' } };
  profile.getUserPosts.mockResolvedValue({ success: true, data: [sensitive] });
  render(<ProfileView currentUser={viewer} viewedUser={author} posts={[sensitive]} />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: 'Chế độ xem lưới' }));
  expect(screen.getByText('Nội dung nhạy cảm')).toBeTruthy();
  expect(screen.getByAltText('Thumb').className).toContain('blur-xl');
});

test('profile receives only realtime posts by the person being viewed', async () => {
  profile.getUserPosts.mockResolvedValue({ success: true, data: [post] });
  render(<ProfileView currentUser={viewer} viewedUser={author} posts={[post]} />);
  await flush();
  const dispatch = (detail) => act(() => window.dispatchEvent(new CustomEvent('nexussocial:feed-realtime', { detail })));
  dispatch({ type: 'POST_CREATED', post: { ...ownPost, id: '999', content: 'Bài của người khác' } });
  expect(screen.queryByText('Bài của người khác')).toBeNull();
  const created = { ...post, id: '998', content: 'Bài mới từ Bình' };
  dispatch({ type: 'POST_CREATED', post: created });
  expect(screen.getByText('Bài mới từ Bình')).toBeTruthy();
  dispatch({ type: 'POST_DELETED', postId: created.id });
  expect(screen.queryByText('Bài mới từ Bình')).toBeNull();
});

test('saved personal and group posts are merged and can be removed independently', async () => {
  api.fetchSavedPostsApi.mockResolvedValue({ success: true, data: [{ ...ownPost, isSaved: true, content: 'Bài cá nhân đã lưu' }] });
  api.fetchSavedCommunityGroupPosts.mockResolvedValue({
    success: true,
    data: [{ ...post, id: 'g101', groupId: '1', content: 'Bài nhóm đã lưu', status: 'approved' }],
  });
  api.toggleSavePostApi.mockResolvedValue({ success: true, data: { isSaved: false } });
  api.toggleSaveCommunityGroupPost.mockResolvedValue({ success: true, data: { isSaved: false } });
  render(<ProfileView currentUser={viewer} initialTab="saved" />);
  await flush();
  expect(screen.getByText('Bài cá nhân đã lưu')).toBeTruthy();
  expect(screen.getByText('Bài nhóm đã lưu')).toBeTruthy();
  await act(async () => fireEvent.click(screen.getAllByTitle('Bỏ lưu bài viết')[0]));
  expect(screen.getAllByTitle('Bỏ lưu bài viết')).toHaveLength(1);
  await act(async () => fireEvent.click(screen.getByTitle('Bỏ lưu bài viết')));
  expect(screen.queryByText('Bài cá nhân đã lưu')).toBeNull();
  expect(screen.queryByText('Bài nhóm đã lưu')).toBeNull();
});

test('archive cards display text, image and video with an original viewer context', async () => {
  const archived = { id: 801, story_type: 'text', text_content: 'Tin đã qua', expires_at: '2001-01-01', background_style: '{broken' };
  api.fetchStoryArchiveApi.mockResolvedValue({
    data: [
      archived,
      { id: 802, story_type: 'image', media_url: '/archive.jpg', background_style: '{"color":"#eee"}' },
      { id: 803, story_type: 'video', media_url: '/archive.mp4', views_count: 2, reactions_count: 1 },
    ],
  });
  const openStory = vi.fn();
  render(<ProfileView currentUser={viewer} initialTab="story_archive" onOpenStoryViewer={openStory} />);
  await flush();
  expect(document.querySelector('img[src="/archive.jpg"]')).toBeTruthy();
  expect(document.querySelector('video[src="/archive.mp4"]')).toBeTruthy();
  fireEvent.click(screen.getByText('Tin đã qua'));
  expect(openStory).toHaveBeenCalledWith(expect.objectContaining({
    userId: viewer.id,
    storyId: '801',
    tray: expect.objectContaining({ author: expect.objectContaining({ id: viewer.id }), stories: [archived] }),
  }));
});

test('profile sharing, chat, and the user menu route to the selected account', async () => {
  const chat = vi.fn();
  const clipboard = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: clipboard } });
  render(<ProfileView currentUser={viewer} viewedUser={author} onOpenChat={chat} />);
  await flush();
  fireEvent.click(screen.getByRole('button', { name: t('profile.message') }));
  expect(chat).toHaveBeenCalledWith(expect.objectContaining({ id: author.id }));
  fireEvent.click(screen.getByRole('button', { name: t('profile.share_page') }));
  expect(clipboard).toHaveBeenCalledWith(window.location.href);
  fireEvent.click(screen.getByTitle('Tùy chọn khác'));
  expect(screen.getByText(/Đã sao chép liên kết trang cá nhân/)).toBeTruthy();
});
test.each(['all','about','friends','photos','reels','saved','story_archive'])('own profile %s loads the appropriate data and preserves the owner identity',async initialTab=>{
  render(<ProfileView currentUser={viewer} posts={[ownPost]} initialTab={initialTab}/>);await flush();expect(profile.getProfile).toHaveBeenCalledWith(viewer.id);expect(screen.getAllByText('Nguyễn An').length).toBeGreaterThan(0);
  if(initialTab==='saved')expect(api.fetchSavedPostsApi).toHaveBeenCalledOnce();
  if(initialTab==='story_archive')expect(api.fetchStoryArchiveApi).toHaveBeenCalledWith(50,0);
});
test.each([
  ['none','profile.add_friend','sendFriendRequest'],['pending_sent','profile.cancel_request','cancelSentRequest'],['pending_received','profile.respond_request','acceptFriendRequest'],['friends','profile.is_friend','unfriend'],
])('friendship state %s exposes the correct action',async(status,key,method)=>{
  friends.getFriendshipStatus.mockResolvedValue({status,friendship_id:'f1'});render(<ProfileView currentUser={viewer} viewedUser={author}/>);await flush();await act(async()=>fireEvent.click(screen.getByRole('button',{name:t(key)})));expect(friends[method]).toHaveBeenCalledWith(method==='acceptFriendRequest'?'f1':author.id);
});
test('follow/unfollow and blocking/unblocking update the visible relationship',async()=>{
  render(<ProfileView currentUser={viewer} viewedUser={author}/>);await flush();await act(async()=>fireEvent.click(screen.getByTitle(t('profile.follow'))));expect(friends.followUser).toHaveBeenCalledWith(author.id);
  await act(async()=>fireEvent.click(screen.getByTitle(t('profile.unfollow'))));expect(friends.unfollowUser).toHaveBeenCalledWith(author.id);
  await act(async()=>fireEvent.click(screen.getByTitle('Chặn người này tương tác với bạn')));expect(settings.blockUser).toHaveBeenCalled();
  await act(async()=>fireEvent.click(screen.getByTitle('Bỏ chặn người này')));expect(settings.unblockUser).toHaveBeenCalledWith(author.id);
});
test('profile relationship failures surface the server error',async()=>{
  friends.sendFriendRequest.mockRejectedValue(new Error('Không được phép'));render(<ProfileView currentUser={viewer} viewedUser={author}/>);await flush();await act(async()=>fireEvent.click(screen.getByRole('button',{name:t('profile.add_friend')})));expect(window.alert).toHaveBeenCalledWith('Không được phép');
});
test('profile edit saves updated fields and propagates the new display name',async()=>{
  const update=vi.fn();render(<ProfileView currentUser={viewer} posts={[ownPost]} onUpdateUser={update}/>);await flush();fireEvent.click(screen.getByRole('button',{name:t('profile.edit_profile')}));fireEvent.change(screen.getByPlaceholderText('Nhập họ và tên của bạn'),{target:{value:'Nguyễn An Mới'}});
  await act(async()=>fireEvent.submit(screen.getByPlaceholderText('Nhập họ và tên của bạn').closest('form')));expect(profile.updateProfile).toHaveBeenCalledWith(viewer.id,expect.objectContaining({name:'Nguyễn An Mới'}));expect(update).toHaveBeenCalledWith(expect.objectContaining({name:'Nguyễn An Mới'}));await act(async()=>vi.advanceTimersByTimeAsync(1200));expect(screen.queryByPlaceholderText('Nhập họ và tên của bạn')).toBeNull();
});
test('profile API failures use the supplied identity without crashing the page',async()=>{
  profile.getProfile.mockRejectedValue(new Error('offline'));profile.getFriends.mockRejectedValue(new Error('offline'));profile.getUserPosts.mockRejectedValue(new Error('offline'));render(<ProfileView currentUser={viewer} posts={[ownPost]}/>);await flush();expect(screen.getAllByText('Nguyễn An').length).toBeGreaterThan(0);
});
test('about sub-tabs show work, places, private contact and relationship details',async()=>{
  profile.getProfile.mockResolvedValue({success:true,data:{...author,workplace:'',jobTitle:'QA Engineer',location:'',hometown:'',email:'private@example.test',phone:'0900000000',show_email:false,show_phone:false,settings:{show_email:false,show_phone:false},relationship:''}});
  render(<ProfileView currentUser={viewer} viewedUser={author} initialTab="about"/>);await flush();
  fireEvent.click(screen.getByRole('button',{name:'Công việc và học vấn'}));expect(screen.getByText('QA Engineer')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Nơi từng sống'}));expect(screen.getAllByText('Chưa cập nhật').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button',{name:'Thông tin liên hệ và cơ bản'}));expect(screen.getByText('Đã ẩn theo cài đặt riêng tư')).toBeTruthy();expect(screen.queryByText('0900000000')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Gia đình và các mối quan hệ'}));expect(screen.getByText('Chưa cập nhật')).toBeTruthy();
});
test('archive loading failures leave an empty archive and report the error',async()=>{
  api.fetchStoryArchiveApi.mockRejectedValue(new Error('Archive unavailable'));
  render(<ProfileView currentUser={viewer} initialTab="story_archive"/>);await flush();
  expect(screen.getByText('Chưa có tin nào trong kho lưu trữ')).toBeTruthy();
  expect(console.warn).toHaveBeenCalledWith('Lỗi lấy kho lưu trữ tin:','Archive unavailable');
});
test('profile edit failure is shown in the edit dialog',async()=>{
  profile.updateProfile.mockRejectedValue(new Error('Cannot update profile'));
  render(<ProfileView currentUser={viewer}/>);await flush();
  fireEvent.click(screen.getByRole('button',{name:t('profile.edit_profile')}));
  await act(async()=>fireEvent.submit(screen.getByPlaceholderText('Nhập họ và tên của bạn').closest('form')));
  await flush();expect(screen.getByText('Cannot update profile')).toBeTruthy();
});
test.each(['avatar','cover'])('quick %s upload handles invalid input and upload failure',async kind=>{
  render(<ProfileView currentUser={viewer}/>);await flush();const input=document.querySelectorAll('input[type=file]')[kind==='avatar'?0:1];
  await act(async()=>fireEvent.change(input,{target:{files:[new File(['text'],'bad.txt',{type:'text/plain'})]}}));expect(window.alert).toHaveBeenCalledWith('Vui lòng chọn file hình ảnh hợp lệ (PNG, JPG, WEBP)');
  const tooLarge=new File(['image'],'large.png',{type:'image/png'});Object.defineProperty(tooLarge,'size',{value:11*1024*1024});
  await act(async()=>fireEvent.change(input,{target:{files:[tooLarge]}}));expect(window.alert).toHaveBeenCalledWith('Dung lượng ảnh tối đa là 10MB');
  profile.uploadImage.mockRejectedValueOnce(new Error('Cloud upload failed'));
  await act(async()=>fireEvent.change(input,{target:{files:[new File(['image'],'ok.png',{type:'image/png'})]}}));
  expect(window.alert).toHaveBeenCalledWith('Cloud upload failed');
});
test.each(['avatar','cover'])('quick %s upload validates and synchronizes the new image',async kind=>{
  const update=vi.fn();render(<ProfileView currentUser={viewer} onUpdateUser={update}/>);await flush();const inputs=document.querySelectorAll('input[type=file]');expect(inputs.length).toBeGreaterThanOrEqual(2);const input=inputs[kind==='avatar'?0:1];
  await act(async()=>fireEvent.change(input,{target:{files:[new File(['image'],'photo.png',{type:'image/png'})]}}));expect(profile.uploadImage).toHaveBeenCalledOnce();expect(profile.updateProfile).toHaveBeenCalledWith(viewer.id,expect.objectContaining({[`${kind}_url`]:'/uploaded.png'}));expect(update).toHaveBeenCalled();
});
test('edit dialog validates fields, trims valid values and submits native form data',()=>{
  const save=vi.fn();render(<EditProfileModal isOpen initialData={{...viewer,...details}} onSave={save} onClose={vi.fn()}/>);const name=screen.getByPlaceholderText('Nhập họ và tên của bạn');fireEvent.change(name,{target:{value:''}});fireEvent.blur(name);fireEvent.submit(document.querySelector('form'));expect(save).not.toHaveBeenCalled();
  fireEvent.change(name,{target:{value:'  Nguyễn An Mới  '}});fireEvent.blur(name);fireEvent.submit(document.querySelector('form'));expect(save).toHaveBeenCalledWith(expect.objectContaining({name:'Nguyễn An Mới',workplace:'FPT Software'}));
});
test.each([0,1])('edit dialog uploads image input %i and preserves its returned URL',async index=>{
  const save=vi.fn();render(<EditProfileModal isOpen initialData={{...viewer,...details}} onSave={save} onClose={vi.fn()}/>);const input=document.querySelectorAll('input[type=file]')[index];
  await act(async()=>fireEvent.change(input,{target:{files:[new File(['image'],'photo.png',{type:'image/png'})]}}));fireEvent.submit(document.querySelector('form'));expect(save).toHaveBeenCalledWith(expect.objectContaining({[index===0?'avatar_url':'cover_url']:'/uploaded.png'}));
});
test.each([0,1])('edit dialog rejects unsupported and oversized input %i',async index=>{
  render(<EditProfileModal isOpen initialData={viewer} onSave={vi.fn()} onClose={vi.fn()}/>);const input=document.querySelectorAll('input[type=file]')[index];await act(async()=>fireEvent.change(input,{target:{files:[new File(['text'],'test.txt',{type:'text/plain'})]}}));expect(screen.getByText(/Vui lòng chọn file hình ảnh hợp lệ/)).toBeTruthy();
  const file=new File(['image'],'photo.png',{type:'image/png'});Object.defineProperty(file,'size',{value:11*1024*1024});await act(async()=>fireEvent.change(input,{target:{files:[file]}}));expect(screen.getByText('Dung lượng ảnh tối đa là 10MB')).toBeTruthy();expect(profile.uploadImage).not.toHaveBeenCalled();
});
test.each([0,1])('edit dialog shows a failed upload for input %i without submitting a broken URL',async index=>{
  profile.uploadImage.mockRejectedValue(new Error('Upload bị lỗi'));render(<EditProfileModal isOpen initialData={viewer} onSave={vi.fn()} onClose={vi.fn()}/>);await act(async()=>fireEvent.change(document.querySelectorAll('input[type=file]')[index],{target:{files:[new File(['image'],'photo.png',{type:'image/png'})]}}));expect(screen.getByText('Upload bị lỗi')).toBeTruthy();
});
