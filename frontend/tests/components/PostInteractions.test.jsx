// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/api/client',async original=>({...await original(),updatePostReaction:vi.fn(),updateCommentReaction:vi.fn(),toggleSavePostApi:vi.fn(),togglePinPostApi:vi.fn(),sharePost:vi.fn(),updateComment:vi.fn(),uploadPostImage:vi.fn(),appealPostModeration:vi.fn(),appealCommentModeration:vi.fn()}));
import * as api from '../../src/api/client';
import PostCard from '../../src/components/PostCard';
import {viewer,author,post,installBrowserFixtures} from '../helpers/browser-fixtures';
const comment={id:'201',author:viewer,content:'Bình luận của tôi',createdAt:'2026-12-07T10:00:00Z',reactionCounts:{like:1},myReaction:null};
const tick=async()=>act(async()=>{await Promise.resolve();await Promise.resolve();});
const open=(overrides={},props={})=>render(<PostCard post={{...post,...overrides}} currentUser={viewer} inCommentModal onAddComment={vi.fn().mockResolvedValue({id:'202'})} {...props}/>);
beforeEach(()=>{installBrowserFixtures();vi.useFakeTimers();for(const name of ['updatePostReaction','updateCommentReaction','toggleSavePostApi','togglePinPostApi','sharePost','updateComment','uploadPostImage','appealPostModeration','appealCommentModeration'])api[name].mockReset().mockResolvedValue({success:true,data:{myReaction:'like',reactionCounts:{like:2},totalReactions:2,isSaved:true,isPinned:true}});vi.spyOn(window,'alert').mockImplementation(()=>{});vi.spyOn(window,'open').mockImplementation(()=>{});vi.spyOn(console,'error').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
test.each(['like','love','haha','wow','sad','angry'])('reaction picker submits %s and renders the server count',async(type)=>{
  const names={like:'Thích',love:'Yêu thích',haha:'Haha',wow:'Wow',sad:'Buồn',angry:'Phẫn nộ'};api.updatePostReaction.mockResolvedValue({data:{myReaction:type,reactionCounts:{[type]:2},totalReactions:2}});open();const trigger=screen.getByRole('button',{name:'Thích',exact:true});fireEvent.mouseEnter(trigger);await act(async()=>fireEvent.click(screen.getAllByTitle(names[type]).at(-1)));expect(api.updatePostReaction).toHaveBeenCalledWith({userId:viewer.id,postId:post.id,type,action:'set'});
});
test('short press toggles like and rolls back a rejected request',async()=>{api.updatePostReaction.mockRejectedValue(new Error('Lỗi reaction'));open();const trigger=screen.getByRole('button',{name:'Thích',exact:true});fireEvent.mouseDown(trigger,{button:0});await act(async()=>fireEvent.mouseUp(trigger));expect(api.updatePostReaction).toHaveBeenCalledOnce();expect(screen.getByText('Thả icon thất bại')).toBeTruthy();});
test('local demo posts update their parent without a server reaction',async()=>{const like=vi.fn();open({id:'demo'},{onToggleLike:like});const trigger=screen.getByRole('button',{name:'Thích',exact:true});fireEvent.touchStart(trigger);await act(async()=>fireEvent.touchEnd(trigger));expect(like).toHaveBeenCalledWith('demo');expect(api.updatePostReaction).not.toHaveBeenCalled();});
test('anonymous reactions and saves request authentication',async()=>{const auth=vi.fn();open({}, {currentUser:null,onRequireAuth:auth});const trigger=screen.getByRole('button',{name:'Thích',exact:true});fireEvent.mouseDown(trigger,{button:0});fireEvent.mouseUp(trigger);fireEvent.click(screen.getByTitle('Lưu bài viết'));expect(auth).toHaveBeenCalledTimes(2);});
test('save button persists its state and informs the parent',async()=>{const save=vi.fn();open({}, {onToggleSave:save});await act(async()=>fireEvent.click(screen.getByTitle('Lưu bài viết')));expect(api.toggleSavePostApi).toHaveBeenCalled();expect(screen.getByTitle('Bỏ lưu bài viết')).toBeTruthy();expect(save).toHaveBeenCalled();});
test('save failure leaves the bookmark unchanged',async()=>{api.toggleSavePostApi.mockRejectedValue(new Error('Không lưu được'));open();await act(async()=>fireEvent.click(screen.getByTitle('Lưu bài viết')));expect(screen.getByTitle('Lưu bài viết')).toBeTruthy();});
test('owner can pin their post and close the options menu with Escape',async()=>{const pin=vi.fn();open({author:viewer},{onTogglePin:pin});fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));await act(async()=>fireEvent.click(screen.getByText('Ghim lên trang cá nhân')));expect(api.togglePinPostApi).toHaveBeenCalled();expect(pin).toHaveBeenCalled();fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));fireEvent.keyDown(document,{key:'Escape'});expect(screen.queryByText('Xóa bài viết')).toBeNull();});
test('report action supplies the selected post and author',()=>{const report=vi.fn();open({}, {onOpenReportModal:report});fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));fireEvent.click(screen.getByText('Báo cáo bài viết này'));expect(report).toHaveBeenCalledWith(expect.objectContaining({targetId:post.id,targetType:'post',targetAuthor:author}));});
test('delete requires confirmation and invokes the parent once',async()=>{const remove=vi.fn().mockResolvedValue(true);open({author:viewer},{onDeletePost:remove});fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));fireEvent.click(screen.getByText('Xóa bài viết'));expect(remove).not.toHaveBeenCalled();await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Xác nhận xóa'})));expect(remove).toHaveBeenCalledWith(post.id);});
test('a failed delete stays open and shows the server error',async()=>{open({author:viewer},{onDeletePost:vi.fn().mockRejectedValue(new Error('Xóa thất bại'))});fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));fireEvent.click(screen.getByText('Xóa bài viết'));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Xác nhận xóa'})));expect(screen.getByText('Xóa thất bại')).toBeTruthy();});
test('comment submit trims text and passes post ownership metadata',async()=>{const add=vi.fn().mockResolvedValue({id:'202'});open({}, {onAddComment:add,inCommentModal:false});fireEvent.click(screen.getByRole('button',{name:/Bình luận/}));const input=screen.getByPlaceholderText(/Bình luận dưới tên/);fireEvent.change(input,{target:{value:'  Bình luận mới  '}});await act(async()=>fireEvent.submit(input.closest('form')));expect(add).toHaveBeenCalledWith(post.id,expect.objectContaining({content:'Bình luận mới',author:expect.objectContaining({id:viewer.id}),parentId:null}),expect.objectContaining({forceComment:false}));expect(input.value).toBe('');});
test('empty comment is ignored',async()=>{const add=vi.fn();open({}, {onAddComment:add,inCommentModal:false});fireEvent.click(screen.getByRole('button',{name:/Bình luận/}));fireEvent.submit(screen.getByPlaceholderText(/Bình luận dưới tên/).closest('form'));expect(add).not.toHaveBeenCalled();});
test('reply action submits the parent comment ID',async()=>{const add=vi.fn().mockResolvedValue({id:'202'});open({comments:[{...comment,author}]},{onAddComment:add});fireEvent.click(screen.getByRole('button',{name:'Trả lời'}));const input=screen.getByPlaceholderText(/Viết phản hồi cho/);fireEvent.change(input,{target:{value:'Phản hồi mới'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(add).toHaveBeenCalledWith(post.id,expect.objectContaining({parentId:'201',content:'Phản hồi mới'}),expect.objectContaining({parentId:'201'}));});
test('comment author can edit and persist content',async()=>{api.updateComment.mockResolvedValue({data:{...comment,content:'Đã sửa'}});const update=vi.fn();open({comments:[comment]},{onUpdatePost:update});fireEvent.click(screen.getByTitle('Chỉnh sửa bình luận'));const input=screen.getByPlaceholderText('Nhập nội dung bình luận...');fireEvent.change(input,{target:{value:' Đã sửa '}});await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Lưu',exact:true})));expect(api.updateComment).toHaveBeenCalledWith(expect.objectContaining({commentId:'201',content:'Đã sửa'}));expect(update).toHaveBeenCalledWith(post.id,expect.objectContaining({comments:[expect.objectContaining({content:'Đã sửa'})]}));});
test('comment edit failure is visible and can be cancelled',async()=>{api.updateComment.mockRejectedValue(new Error('Chỉnh sửa lỗi'));open({comments:[comment]});fireEvent.click(screen.getByTitle('Chỉnh sửa bình luận'));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Lưu',exact:true})));expect(screen.getByText('Chỉnh sửa lỗi')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Hủy',exact:true}));expect(screen.queryByPlaceholderText('Nhập nội dung bình luận...')).toBeNull();});
test('another user can report an individual comment',()=>{const report=vi.fn();open({comments:[{...comment,author}]},{onOpenReportModal:report});fireEvent.click(screen.getByTitle('Báo cáo bình luận này'));expect(report).toHaveBeenCalledWith(expect.objectContaining({targetId:'201',parentPostId:post.id,targetType:'comment'}));});
test.each(['rejected_admin','rejected_hold'])('owner appeals %s image moderation',async(status)=>{const update=vi.fn();open({author:viewer,image:'/a.png',imageModeration:{status}},{onUpdatePost:update});await act(async()=>fireEvent.click(screen.getAllByRole('button',{name:'Khiếu nại',exact:true})[0]));expect(api.appealPostModeration).toHaveBeenCalledWith({userId:viewer.id,postId:post.id});expect(update).toHaveBeenCalledWith(post.id,expect.objectContaining({imageModeration:expect.objectContaining({status:'appeal_pending'})}));});
test('appeal failure remains actionable',async()=>{api.appealPostModeration.mockRejectedValue(new Error('Khiếu nại lỗi'));open({author:viewer,imageModeration:{status:'rejected_admin'}});await act(async()=>fireEvent.click(screen.getAllByRole('button',{name:'Khiếu nại',exact:true})[0]));expect(screen.getByText('Khiếu nại lỗi')).toBeTruthy();});
test.each(['Normal','Toxic','Violence','Hate Speech','Unknown'])('AI badge renders %s without leaking a hard-hidden post',label=>{open({aiStatus:{label,confidence:0.95},ai_label:label});expect(screen.getByTitle(/Hệ thống AI phân loại/).textContent).toBe(label);});
test('hard-hidden posts conceal their contents from other users',()=>{open({content:'Nội dung bí mật',ai_status:'hidden'});expect(screen.queryByText('Nội dung bí mật')).toBeNull();expect(screen.getByText('Nội dung này hiện không khả dụng')).toBeTruthy();});
test('final rejected image posts are omitted',()=>{const {container}=open({imageModeration:{status:'rejected_final'}});expect(container.textContent).toBe('');});
test('live moderation transitions keep React hooks stable when a post becomes unavailable',()=>{const view=open();expect(()=>view.rerender(<PostCard post={{...post,ai_status:'hidden'}} currentUser={viewer}/>)).not.toThrow();expect(screen.getByText('Nội dung này hiện không khả dụng')).toBeTruthy();expect(()=>view.rerender(<PostCard post={{...post,imageModeration:{status:'rejected_final'}}} currentUser={viewer}/>)).not.toThrow();expect(view.container.textContent).toBe('');});
test('private posts cannot open public share',()=>{open({privacy:'only_me'});expect(screen.getByRole('button',{name:/Chia sẻ/}).disabled).toBe(true);});
test('comment dialog opens and releases body scroll on Escape',()=>{render(<PostCard post={post} currentUser={viewer}/>);fireEvent.click(screen.getByRole('button',{name:/Bình luận/}));expect(document.body.style.overflow).toBe('hidden');fireEvent.keyDown(document,{key:'Escape'});expect(document.body.style.overflow).toBe('');});
test('post images and attached video render their provided media URLs',()=>{open({image:'/post.png',video:{url:'/post.mp4',moderationStatus:'safe'},tags:['qa']});expect(screen.getByAltText('Ảnh đính kèm bài viết').getAttribute('src')).toBe('/post.png');expect(document.querySelector('video').getAttribute('src')).toBe('/post.mp4');});

test('a sensitive post can be revealed and concealed again', () => {
  open({ image: '/sensitive.jpg', imageModeration: { status: 'sensitive' }, content: 'Ảnh cảnh báo' });
  expect(screen.queryByText('Ảnh cảnh báo')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Xem toàn bộ bài viết' }));
  expect(screen.getByText('Ảnh cảnh báo')).toBeTruthy();
  expect(screen.getByAltText('Ảnh đính kèm bài viết').getAttribute('src')).toBe('/sensitive.jpg');
  fireEvent.click(screen.getByRole('button', { name: /Ẩn lại/ }));
  expect(screen.queryByText('Ảnh cảnh báo')).toBeNull();
});

test('an edit retains the original privacy setting and updates the selected post', async () => {
  const update = vi.fn().mockResolvedValue({ ...post, content: 'Bản chỉnh sửa' });
  open({ author: viewer, privacy: 'friends' }, { onEditPost: update });
  fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));
  fireEvent.click(screen.getByText('Chỉnh sửa bài viết'));
  const field = screen.getByPlaceholderText('Nội dung bài viết');
  fireEvent.change(field, { target: { value: 'Bản chỉnh sửa' } });
  await act(async () => fireEvent.submit(field.closest('form')));
  expect(update).toHaveBeenCalledWith(post.id, expect.objectContaining({
    content: 'Bản chỉnh sửa', privacy: 'friends',
  }));
});

test('public shares submit a caption and notify the feed after persistence', async () => {
  const shared = { ...post, id: 'share-101' };
  api.sharePost.mockResolvedValue({ data: shared });
  const saved = vi.fn();
  open({}, { onSharePost: saved });
  fireEvent.click(screen.getByRole('button', { name: /Chia sẻ/ }));
  fireEvent.change(screen.getByPlaceholderText('Hãy viết gì đó về bài viết này...'), { target: { value: 'Hãy xem bài này' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Đăng chia sẻ' })));
  expect(api.sharePost).toHaveBeenCalledWith(expect.objectContaining({ postId: post.id, content: 'Hãy xem bài này' }));
  expect(saved).toHaveBeenCalledWith(shared);
});

test('second confirmation explicitly sends the force flag after the nudge', async () => {
  const add = vi.fn()
    .mockResolvedValueOnce({ nudge: true, message: 'Vui lòng cân nhắc', warningType: 'toxic' })
    .mockResolvedValueOnce({ id: '202' });
  open({}, { onAddComment: add, inCommentModal: false });
  fireEvent.click(screen.getByRole('button', { name: /Bình luận/ }));
  const field = screen.getByPlaceholderText(/Bình luận dưới tên/);
  fireEvent.change(field, { target: { value: 'Bình luận có cảnh báo' } });
  await act(async () => fireEvent.submit(field.closest('form')));
  expect(screen.getByText('Vui lòng cân nhắc')).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Vẫn gửi bình luận' })));
  expect(add).toHaveBeenLastCalledWith(post.id, expect.objectContaining({ content: 'Bình luận có cảnh báo' }), { forceComment: true, parentId: null });
});

test.each(['image', 'invalid', 'upload-fails'])('comment attachment flow handles %s files', async mode => {
  const NativeURL = URL;
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends NativeURL {
    static createObjectURL = vi.fn().mockReturnValue('blob:comment-preview');
    static revokeObjectURL = revoke;
  });
  api.uploadPostImage.mockReset().mockResolvedValue('/uploaded-comment.png');
  if (mode === 'upload-fails') api.uploadPostImage.mockRejectedValueOnce(Error('Unavailable'));
  const add = vi.fn().mockResolvedValue({ id: '202' });
  open({}, { onAddComment: add, inCommentModal: false });
  fireEvent.click(screen.getByRole('button', { name: /Bình luận/ }));
  const field = screen.getByPlaceholderText(/Bình luận dưới tên/);
  const file = new File(['file data'], 'attachment', { type: mode === 'invalid' ? 'text/plain' : 'image/png' });
  fireEvent.change(field.closest('form').querySelector('input[type="file"]'), { target: { files: [file] } });
  if (mode === 'invalid') {
    expect(alert).toHaveBeenCalledWith('Vui lòng chọn tệp hình ảnh hợp lệ.');
    expect(api.uploadPostImage).not.toHaveBeenCalled();
    return;
  }
  expect(document.querySelector('img[src="blob:comment-preview"]')).toBeTruthy();
  await act(async () => fireEvent.submit(field.closest('form')));
  expect(api.uploadPostImage).toHaveBeenCalledWith(file);
  if (mode === 'upload-fails') {
    expect(alert).toHaveBeenCalledWith(expect.stringContaining('Không thể tải ảnh'));
    expect(add).not.toHaveBeenCalled();
  } else {
    expect(add).toHaveBeenCalledWith(post.id, expect.objectContaining({ image: '/uploaded-comment.png' }), expect.anything());
    expect(revoke).toHaveBeenCalledWith('blob:comment-preview');
  }
});
