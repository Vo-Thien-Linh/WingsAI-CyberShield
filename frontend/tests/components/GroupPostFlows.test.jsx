// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/api/client',async original=>({...await original(),createPost:vi.fn(),fetchCommunityGroupPostComments:vi.fn(),updateCommunityGroupPostReaction:vi.fn(),updateCommunityGroupCommentReaction:vi.fn(),createCommunityGroupPostComment:vi.fn(),toggleSaveCommunityGroupPost:vi.fn(),togglePinCommunityGroupPost:vi.fn(),updateCommunityGroupPost:vi.fn(),deleteCommunityGroupPost:vi.fn(),uploadCommunityGroupPostImage:vi.fn(),createCommunityGroupReport:vi.fn(),createCommunityGroupPostAppeal:vi.fn(),shareCommunityGroupPost:vi.fn()}));
import * as api from '../../src/api/client';
import GroupPostCard from '../../src/components/GroupPostCard';
import {viewer,author,post,installBrowserFixtures} from '../helpers/browser-fixtures';
const groupPost={...post,groupId:'g1',groupName:'Nhóm học tập',authorId:author.id,status:'approved',aiLabel:'Normal',aiConfidence:0.99};
const comment={id:'201',authorId:author.id,author,content:'Bình luận trong nhóm',createdAt:'2026-12-07T10:00:00Z',reactionCounts:{like:1}};
const flush=async()=>act(async()=>{await Promise.resolve();await Promise.resolve();});
const open=async(data={},props={})=>{render(<GroupPostCard post={{...groupPost,...data}} currentUser={viewer} canInteract inCommentModal {...props}/>);await flush();};
beforeEach(()=>{installBrowserFixtures();vi.useFakeTimers();for(const name of ['createPost','fetchCommunityGroupPostComments','updateCommunityGroupPostReaction','updateCommunityGroupCommentReaction','createCommunityGroupPostComment','toggleSaveCommunityGroupPost','togglePinCommunityGroupPost','updateCommunityGroupPost','deleteCommunityGroupPost','uploadCommunityGroupPostImage','createCommunityGroupReport','createCommunityGroupPostAppeal','shareCommunityGroupPost'])api[name].mockReset().mockResolvedValue({success:true,data:{}});api.fetchCommunityGroupPostComments.mockResolvedValue({data:[comment]});api.createCommunityGroupPostComment.mockResolvedValue({data:{...comment,id:'202',author:viewer,content:'Mới'}});api.toggleSaveCommunityGroupPost.mockResolvedValue({data:{isSaved:true}});api.togglePinCommunityGroupPost.mockResolvedValue({data:{isPinned:true}});vi.spyOn(console,'error').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
test('inline comments load through the group endpoint',async()=>{const count=vi.fn();await open({}, {onCommentsCountChange:count});expect(api.fetchCommunityGroupPostComments).toHaveBeenCalledWith({groupId:'g1',postId:'101'});expect(screen.getByText('Bình luận trong nhóm')).toBeTruthy();expect(count).toHaveBeenCalledWith(1);});
test('comment load failures stay visible',async()=>{api.fetchCommunityGroupPostComments.mockRejectedValue(new Error('Tải bình luận lỗi'));await open();expect(screen.getByText('Tải bình luận lỗi')).toBeTruthy();});
test.each([['like','Thích'],['love','Yêu thích'],['haha','Haha'],['wow','Wow'],['sad','Buồn'],['angry','Phẫn nộ']])('group post reaction %s uses the group ID',async(type,label)=>{api.updateCommunityGroupPostReaction.mockResolvedValue({data:{myReaction:type,reactionCounts:{[type]:2}}});await open();fireEvent.mouseEnter(screen.getAllByRole('button',{name:'Thích',exact:true})[0]);await act(async()=>fireEvent.click(screen.getAllByTitle(label).at(-1)));expect(api.updateCommunityGroupPostReaction).toHaveBeenCalledWith(expect.objectContaining({groupId:'g1',postId:'101',type}));});
test('reaction failure rolls back the count and shows an error',async()=>{api.updateCommunityGroupPostReaction.mockRejectedValue(new Error('Không thể thả cảm xúc'));await open();await act(async()=>fireEvent.click(screen.getAllByRole('button',{name:'Thích',exact:true})[0]));expect(screen.getByText('Không thể thả cảm xúc')).toBeTruthy();});
test('anonymous group reactions request login',async()=>{const auth=vi.fn();await open({}, {currentUser:null,onRequireAuth:auth});await act(async()=>fireEvent.click(screen.getAllByRole('button',{name:'Thích',exact:true})[0]));expect(auth).toHaveBeenCalled();});
test('saving a group post uses the server state',async()=>{const save=vi.fn();await open({}, {onToggleSave:save});await act(async()=>fireEvent.click(screen.getByTitle('Lưu bài viết')));expect(api.toggleSaveCommunityGroupPost).toHaveBeenCalledWith({groupId:'g1',postId:'101'});expect(save).toHaveBeenCalledWith('101',true);expect(screen.getByTitle('Bỏ lưu bài viết')).toBeTruthy();});
test('save failure restores its previous state',async()=>{api.toggleSaveCommunityGroupPost.mockRejectedValue(new Error('Không lưu được'));await open();await act(async()=>fireEvent.click(screen.getByTitle('Lưu bài viết')));expect(screen.getByTitle('Lưu bài viết')).toBeTruthy();expect(screen.getByText('Không lưu được')).toBeTruthy();});
test('group staff can pin approved posts',async()=>{const update=vi.fn();await open({}, {currentGroupRole:'moderator',onPostUpdated:update});fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));await act(async()=>fireEvent.click(screen.getByRole('menuitem',{name:'Ghim lên đầu nhóm'})));expect(api.togglePinCommunityGroupPost).toHaveBeenCalledWith({groupId:'g1',postId:'101',isPinned:true});expect(update).toHaveBeenCalledWith(expect.objectContaining({isPinned:true}));});
test('group pin failure is actionable',async()=>{api.togglePinCommunityGroupPost.mockRejectedValue(new Error('Ghim lỗi'));await open({}, {currentGroupRole:'owner'});fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));await act(async()=>fireEvent.click(screen.getByRole('menuitem',{name:'Ghim lên đầu nhóm'})));expect(screen.getByText('Ghim lỗi')).toBeTruthy();});
test('author can confirm deleting a group post',async()=>{const remove=vi.fn();await open({author:viewer,authorId:viewer.id},{onPostDeleted:remove});fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));fireEvent.click(screen.getByRole('menuitem',{name:'Xóa bài viết'}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Xác nhận xóa'})));expect(api.deleteCommunityGroupPost).toHaveBeenCalledWith({groupId:'g1',postId:'101'});expect(remove).toHaveBeenCalledWith('101');});
test('failed deletion keeps the confirmation and server message',async()=>{api.deleteCommunityGroupPost.mockRejectedValue(new Error('Xóa nhóm lỗi'));await open({author:viewer,authorId:viewer.id});fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));fireEvent.click(screen.getByRole('menuitem',{name:'Xóa bài viết'}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Xác nhận xóa'})));expect(screen.getByText('Xóa nhóm lỗi')).toBeTruthy();});
test('new comments send group and parent identifiers',async()=>{await open();const input=screen.getByPlaceholderText(/Bình luận dưới tên/);fireEvent.change(input,{target:{value:' Mới '}});await act(async()=>fireEvent.submit(input.closest('form')));expect(api.createCommunityGroupPostComment).toHaveBeenCalledWith(expect.objectContaining({groupId:'g1',postId:'101',content:'Mới'}));expect(input.value).toBe('');});
test('replying to a group comment preserves its parent',async()=>{await open();fireEvent.click(screen.getByRole('button',{name:'Trả lời',exact:true}));const input=screen.getByPlaceholderText(/Trả lời @/);fireEvent.change(input,{target:{value:'Phản hồi'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(api.createCommunityGroupPostComment).toHaveBeenCalledWith(expect.objectContaining({parentId:'201',content:'Phản hồi'}));});
test('comment submission failures keep the draft',async()=>{api.createCommunityGroupPostComment.mockRejectedValue(new Error('Bình luận lỗi'));await open();const input=screen.getByPlaceholderText(/Bình luận dưới tên/);fireEvent.change(input,{target:{value:'Mới'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(input.value).toBe('Mới');expect(screen.getByText('Bình luận lỗi')).toBeTruthy();});
test('profile and group links supply their intended identities',async()=>{const profile=vi.fn(),group=vi.fn();await open({}, {showGroup:true,onOpenProfile:profile,onOpenGroup:group});fireEvent.click(screen.getAllByText(author.name)[0]);expect(profile).toHaveBeenCalledWith(expect.objectContaining({id:author.id}));fireEvent.click(screen.getByText(/Đã đăng trong nhóm Nhóm học tập/));expect(group).toHaveBeenCalledWith('g1','101');});
test.each(['Toxic','Violence','Hate Speech','Unknown'])('moderation label %s renders its policy state',async label=>{await open({aiLabel:label,content:'Nội dung kiểm duyệt'});if(['Violence','Hate Speech'].includes(label))expect(screen.queryByText('Nội dung kiểm duyệt')).toBeNull();else expect(screen.getByTitle(/Hệ thống AI phân loại/)).toBeTruthy();});
test('post media and pinned status render without losing attachments',async()=>{await open({isPinned:true,imageUrl:'/group.png',video:{url:'/group.mp4'}});expect(document.querySelector('img[src="/group.png"]')).toBeTruthy();});

test('a new group comment is added once when a duplicate server event arrives', async () => {
  await open();
  const event = (postId) => new CustomEvent('nexussocial:group-realtime', {
    detail: { type: 'GROUP_COMMENT_CREATED', postId, comment: { ...comment, id: '202', content: 'Bình luận realtime' } },
  });
  act(() => window.dispatchEvent(event('unrelated')));
  expect(screen.queryByText('Bình luận realtime')).toBeNull();
  act(() => window.dispatchEvent(event('101')));
  act(() => window.dispatchEvent(event('101')));
  expect(screen.getAllByText('Bình luận realtime')).toHaveLength(1);
});

test.each(['post', 'comment'])('a group report identifies the %s and its group context', async targetType => {
  await open();
  if (targetType === 'post') {
    fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Báo cáo bài viết' }));
  } else {
    fireEvent.click(screen.getByRole('button', { name: 'Báo cáo', exact: true }));
  }
  const details = screen.getByPlaceholderText(/Ví dụ: Người này/);
  fireEvent.change(details, { target: { value: 'Nội dung phản ánh' } });
  await act(async () => fireEvent.submit(details.closest('form')));
  expect(api.createCommunityGroupReport).toHaveBeenCalledWith(expect.objectContaining({
    groupId: 'g1', targetType, targetId: targetType === 'post' ? '101' : '201',
    parentPostId: '101', details: 'Nội dung phản ánh', reportTarget: 'group_admin',
  }));
});

test('a group post report can be sent directly to system admin', async () => {
  await open();
  fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Báo cáo bài viết' }));
  fireEvent.click(screen.getByRole('button', { name: /Ban quản trị nền tảng/i }));
  const details = screen.getByPlaceholderText(/Ví dụ: Người này/);
  fireEvent.change(details, { target: { value: 'Admin nhóm bao che vi phạm' } });
  await act(async () => fireEvent.submit(details.closest('form')));
  expect(api.createCommunityGroupReport).toHaveBeenCalledWith(expect.objectContaining({
    groupId: 'g1',
    targetType: 'post',
    targetId: '101',
    parentPostId: '101',
    details: 'Admin nhóm bao che vi phạm',
    reportTarget: 'system_admin',
  }));
  expect(screen.getByText('Đã gửi báo cáo tới Ban quản trị nền tảng.')).toBeTruthy();
});

test.each(['approved', 'pending', 'rejected'])('editing group posts shows the resulting %s moderation state', async status => {
  const updated = vi.fn();
  api.updateCommunityGroupPost.mockResolvedValue({ success: true, data: { ...groupPost, status, content: 'Đã chỉnh sửa' } });
  await open({ author: viewer, authorId: viewer.id }, { onPostUpdated: updated });
  fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Chỉnh sửa bài viết' }));
  const editor = screen.getByPlaceholderText('Nội dung bài viết');
  fireEvent.change(editor, { target: { value: 'Đã chỉnh sửa' } });
  await act(async () => fireEvent.submit(editor.closest('form')));
  expect(api.updateCommunityGroupPost).toHaveBeenCalledWith(expect.objectContaining({
    groupId: 'g1', postId: '101', content: 'Đã chỉnh sửa',
  }));
  expect(updated).toHaveBeenCalledWith(expect.objectContaining({ status }));
});

test('an author appeals a rejected group post with a written reason', async () => {
  const submitted = vi.fn();
  await open({ author: viewer, authorId: viewer.id, aiLabel: 'Toxic', status: 'rejected' }, { onAppealSubmitted: submitted });
  fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Khiếu nại kiểm duyệt' }));
  const reason = screen.getByPlaceholderText(/Hãy giải thích rõ ngữ cảnh/);
  fireEvent.change(reason, { target: { value: 'Nội dung nói về cách phòng tránh.' } });
  await act(async () => fireEvent.submit(reason.closest('form')));
  expect(api.createCommunityGroupPostAppeal).toHaveBeenCalledWith({
    groupId: 'g1', postId: '101', appealReason: 'Nội dung nói về cách phòng tránh.',
  });
  expect(submitted).toHaveBeenCalledOnce();
});

test('comment reactions in groups send both the comment and parent IDs', async () => {
  api.updateCommunityGroupCommentReaction.mockResolvedValue({
    data: { myReaction: 'like', reactionCounts: { like: 2 }, totalReactions: 2 },
  });
  await open();
  const buttons = screen.getAllByRole('button', { name: 'Thích', exact: true });
  await act(async () => fireEvent.click(buttons.at(-1)));
  expect(api.updateCommunityGroupCommentReaction).toHaveBeenCalledWith(expect.objectContaining({
    groupId: 'g1', postId: '101', commentId: '201', type: 'like',
  }));
});
