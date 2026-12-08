// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import BottomNav from '../../src/components/BottomNav';
import Navbar from '../../src/components/Navbar';
import OfflineFallbackView from '../../src/components/OfflineFallbackView';
import NotificationToast from '../../src/components/NotificationToast';
import InlineNotice from '../../src/components/InlineNotice';
import CommentReactionButton from '../../src/components/CommentReactionButton';
import StoryBar from '../../src/components/StoryBar';
import ImageModerationQueue from '../../src/components/ImageModerationQueue';
import VerifiedBadge from '../../src/components/VerifiedBadge';
import {viewer,author,installBrowserFixtures} from '../helpers/browser-fixtures';
beforeEach(()=>{installBrowserFixtures();});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
test.each(['home','friends','groups','messages','notifications'])('bottom navigation routes to %s and refreshes home',tab=>{
  const navigate=vi.fn(),refresh=vi.fn();const names={home:'Trang chủ',friends:'Bạn bè',groups:'Nhóm',messages:'Tin nhắn',notifications:'Thông báo'};
  render(<BottomNav activeTab="friends" setActiveTab={navigate} onRefreshHome={refresh} unreadCount={101} unreadMessagesCount={2}/>);
  fireEvent.click(screen.getByRole('button',{name:new RegExp(names[tab])}));expect(navigate).toHaveBeenCalledWith(tab);expect(refresh).toHaveBeenCalledTimes(tab==='home'?1:0);expect(screen.getByText('99+')).toBeTruthy();
});
test('clicking the current home tab refreshes without changing the tab',()=>{
  const navigate=vi.fn(),refresh=vi.fn();render(<BottomNav activeTab="home" setActiveTab={navigate} onRefreshHome={refresh}/>);fireEvent.click(screen.getByRole('button',{name:'Trang chủ'}));expect(navigate).not.toHaveBeenCalled();expect(refresh).toHaveBeenCalledOnce();
});
test.each(['offline','404','server_error'])('offline recovery view %s invokes navigation and retries',async type=>{
  const retry=vi.fn().mockResolvedValue(),home=vi.fn(),messages=vi.fn();render(<OfflineFallbackView type={type} onRetry={retry} onGoHome={home} onGoMessages={messages}/>);
  fireEvent.click(screen.getByRole('button',{name:'Về Bảng tin chính'}));fireEvent.click(screen.getByRole('button',{name:'Hộp thư tin nhắn'}));expect(home).toHaveBeenCalledOnce();expect(messages).toHaveBeenCalledOnce();
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Thử kết nối lại'})));expect(retry).toHaveBeenCalledOnce();
});
test.each(['like','comment','share','ai_moderation','system','other'])('notification toast %s opens the item and closes without navigation',type=>{
  const close=vi.fn(),open=vi.fn();const {container}=render(<NotificationToast notification={{id:1,type,user:author,content:'Thông báo kiểm thử',targetPost:{id:101,contentSnippet:'Nội dung bài viết'}}} onClose={close} onClick={open}/>);
  fireEvent.click(container.firstChild.firstChild);expect(open).toHaveBeenCalledOnce();fireEvent.click(screen.getByRole('button'));expect(close).toHaveBeenCalledOnce();expect(open).toHaveBeenCalledOnce();
});
test.each([{type:'delete'},{type:'edit',tone:'danger',message:'Không thể lưu'},{type:'edit',message:'Đã cập nhật'}])('inline notice supports dismissal and its timeout (%j)',async notice=>{
  vi.useFakeTimers();const dismiss=vi.fn();render(<InlineNotice notice={notice} onDismiss={dismiss}/>);expect(screen.getByRole('status')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Đóng'}));expect(dismiss).toHaveBeenCalledOnce();await act(async()=>vi.advanceTimersByTimeAsync(3200));expect(dismiss).toHaveBeenCalledTimes(2);
});
test.each(['Thích','Yêu thích','Haha','Wow','Buồn','Phẫn nộ'])('comment reaction %s sends the selected reaction',async label=>{
  const react=vi.fn().mockResolvedValue({reactionCounts:{like:1,love:2},myReaction:'love'});const {container}=render(<CommentReactionButton onReact={react}/>);
  fireEvent.mouseEnter(container.firstChild);const choice=screen.getAllByRole('button',{name:label})[0];await act(async()=>fireEvent.click(choice));expect(react).toHaveBeenCalledOnce();expect(react.mock.calls[0][0].action).toBe('set');expect(screen.getByText('3')).toBeTruthy();
});
test('reaction failures restore the previous state and anonymous reactions request authentication',async()=>{
  const react=vi.fn().mockRejectedValue(new Error('offline'));const {rerender}=render(<CommentReactionButton initialCounts={{like:1}} initialMyReaction="like" onReact={react}/>);
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:/Thích/})));expect(react).toHaveBeenCalledWith({type:null,action:'remove'});expect(screen.getByText('1')).toBeTruthy();
  const requireAuth=vi.fn();rerender(<CommentReactionButton canReact={false} onRequireAuth={requireAuth}/>);fireEvent.click(screen.getByRole('button',{name:/Thích/}));expect(requireAuth).toHaveBeenCalledOnce();
});
test('disabled reactions stay disabled and hover closes the picker after leaving',async()=>{
  vi.useFakeTimers();const {container,rerender}=render(<CommentReactionButton disabled/>);expect(screen.getByRole('button').disabled).toBe(true);fireEvent.mouseEnter(container.firstChild);expect(screen.queryByTitle('Haha')).toBeNull();
  rerender(<CommentReactionButton/>);fireEvent.mouseEnter(container.firstChild);expect(screen.getByTitle('Haha')).toBeTruthy();fireEvent.mouseLeave(container.firstChild);await act(async()=>vi.advanceTimersByTimeAsync(300));expect(screen.queryByTitle('Haha')).toBeNull();
});
test('story bar enforces authentication and opens the selected author tray',()=>{
  const create=vi.fn(),open=vi.fn(),auth=vi.fn();const tray={author,stories:[{id:1,storyType:'image',mediaUrl:'/story.png',isViewed:false}],hasUnviewed:true};
  const {rerender}=render(<StoryBar currentUser={viewer} storyTrays={[tray]} onOpenCreateStory={create} onOpenStoryViewer={open} onRequireAuth={auth}/>);
  fireEvent.click(screen.getByText(/Tạo tin/));expect(create).toHaveBeenCalledOnce();fireEvent.click(screen.getByText('Lê Bình'));expect(open).toHaveBeenCalledWith(tray);fireEvent.click(screen.getByLabelText('Cuộn trái'));fireEvent.click(screen.getByLabelText('Cuộn phải'));expect(Element.prototype.scrollBy).toHaveBeenCalledTimes(2);
  rerender(<StoryBar storyTrays={[]} onOpenCreateStory={create} onRequireAuth={auth}/>);fireEvent.click(screen.getByText(/Tạo tin/));expect(auth).toHaveBeenCalledOnce();
});
test('review queue renders a playable video, displays errors and submits a moderation decision',()=>{
  const decide=vi.fn();render(<ImageModerationQueue stage="first" items={[{id:1,type:'post',mediaType:'video',videoUrl:'/video.mp4',author,content:'Review content',modelScores:{safe:0.5,nsfw:0.4,violence:0.1}}]} onDecision={decide}/>);
  const video=screen.getByLabelText('Video đang được duyệt');fireEvent.loadedData(video);expect(screen.queryByRole('status')).toBeNull();fireEvent.error(video);expect(screen.getByRole('alert').textContent).toBe('Không thể phát video');
  const decision=screen.getAllByRole('button').find(b=>/An toàn|Duyệt|Giữ nguyên/.test(b.textContent));expect(decision).toBeTruthy();fireEvent.click(decision);expect(decide).toHaveBeenCalledOnce();
});
test('empty queue and absent feedback render their empty states',()=>{
  render(<><ImageModerationQueue items={[]} stage="appeal" emptyText="Không có mục chờ"/><NotificationToast notification={null}/><InlineNotice notice={null}/><VerifiedBadge/></>);expect(screen.getByText('Không có mục chờ')).toBeTruthy();expect(screen.getByTitle('Đã xác minh')).toBeTruthy();
});
