// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/api/client',async original=>({...await original(),fetchPostById:vi.fn(),createComment:vi.fn(),updatePostReaction:vi.fn(),uploadPostImage:vi.fn(),appealPostModeration:vi.fn(),appealCommentModeration:vi.fn()}));
import * as api from '../../src/api/client';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import {viewer,author,post,installBrowserFixtures} from '../helpers/browser-fixtures';
const comment={id:'201',author,content:'Bình luận bài gốc',createdAt:'2026-12-07T10:00:00Z',reactionCounts:{like:1}};
const flush=async()=>act(async()=>{for(let i=0;i<4;i++)await Promise.resolve();});
const open=async(data={},props={})=>{const source={...post,comments:[comment],...data};api.fetchPostById.mockResolvedValue({data:source});render(<OriginalPostModal isOpen post={source} currentUser={viewer} onClose={vi.fn()} {...props}/>);await flush();};
beforeEach(()=>{installBrowserFixtures();vi.useFakeTimers();for(const name of ['fetchPostById','createComment','updatePostReaction','uploadPostImage','appealPostModeration','appealCommentModeration'])api[name].mockReset().mockResolvedValue({success:true,data:{}});api.createComment.mockResolvedValue({data:{id:'202',content:'Bình luận mới',author:viewer}});api.updatePostReaction.mockResolvedValue({data:{myReaction:'like',reactionCounts:{like:2}}});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:vi.fn().mockResolvedValue()}});vi.spyOn(window,'alert').mockImplementation(()=>{});vi.spyOn(window,'open').mockImplementation(()=>{});vi.spyOn(console,'error').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
test('opening without optional allPosts fetches its snapshot exactly once',async()=>{await open();expect(api.fetchPostById).toHaveBeenCalledOnce();expect(screen.getByText('Bình luận bài gốc')).toBeTruthy();});
test.each([['like','Thích'],['love','Yêu thích'],['haha','Haha'],['wow','Wow'],['sad','Buồn'],['angry','Phẫn nộ']])('original post reaction %s sends the API type and count update',async(type,label)=>{api.updatePostReaction.mockResolvedValue({data:{myReaction:type,reactionCounts:{[type]:2}}});const update=vi.fn();await open({}, {onUpdatePost:update});fireEvent.mouseEnter(screen.getAllByRole('button',{name:'Thích',exact:true})[0]);await act(async()=>fireEvent.click(screen.getAllByTitle(label).at(-1)));expect(api.updatePostReaction).toHaveBeenCalledWith({userId:viewer.id,postId:'101',type,action:'set'});expect(update).toHaveBeenCalledWith('101',expect.objectContaining({reactionCounts:{[type]:2},myReaction:type,totalReactions:2}));});
test('anonymous original-post reactions request authentication',async()=>{const auth=vi.fn();await open({}, {currentUser:null,onRequireAuth:auth});await act(async()=>fireEvent.click(screen.getAllByRole('button',{name:'Thích',exact:true})[0]));expect(auth).toHaveBeenCalled();expect(api.updatePostReaction).not.toHaveBeenCalled();});
test('original post comments persist their trimmed content and update their parent',async()=>{const update=vi.fn();await open({}, {onUpdatePost:update});const input=screen.getByPlaceholderText('Viết bình luận công khai...');fireEvent.change(input,{target:{value:' Bình luận mới '}});await act(async()=>fireEvent.submit(input.closest('form')));expect(api.createComment).toHaveBeenCalledWith(expect.objectContaining({userId:viewer.id,postId:'101',content:'Bình luận mới'}));expect(screen.getByText('Bình luận mới')).toBeTruthy();expect(update).toHaveBeenCalledWith('101',expect.objectContaining({commentsCount:2}));});
test('original post replies retain parent IDs',async()=>{await open();fireEvent.click(screen.getByRole('button',{name:'Trả lời',exact:true}));const input=screen.getByPlaceholderText(/Trả lời @/);fireEvent.change(input,{target:{value:'Trả lời mới'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(api.createComment).toHaveBeenCalledWith(expect.objectContaining({parentId:'201'}));});
test('blacklisted comments stay absent after submission',async()=>{api.createComment.mockResolvedValue({isAuthorBlacklisted:true});await open();const input=screen.getByPlaceholderText('Viết bình luận công khai...');fireEvent.change(input,{target:{value:'Hidden'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(screen.queryByText('Hidden')).toBeNull();expect(alert).toHaveBeenCalled();});
test('comment failure keeps the draft and explains the error',async()=>{api.createComment.mockRejectedValue(new Error('Bình luận lỗi'));await open();const input=screen.getByPlaceholderText('Viết bình luận công khai...');fireEvent.change(input,{target:{value:'Draft'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(input.value).toBe('Draft');expect(alert).toHaveBeenCalledWith('Bình luận lỗi');});
test('share copies a permalink that opens the original post', async () => {
  await open();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sao chép link' })));
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
    `${location.origin}${location.pathname}#post-${post.id}`
  );
});
test('Escape closes the original post without modifying its content',async()=>{const close=vi.fn();await open({}, {onClose:close});fireEvent.keyDown(document,{key:'Escape'});expect(close).toHaveBeenCalledOnce();});
test('post and comment images open through their intended preview callbacks',async()=>{const preview=vi.fn();await open({image:'/original.png',comments:[{...comment,image:'/comment.png'}]},{onOpenLightbox:preview});const image=document.querySelector('img[src="/original.png"]');fireEvent.click(image);expect(preview).toHaveBeenCalled();});

test('share reports clipboard failure without claiming the link was copied', async () => {
  navigator.clipboard.writeText.mockRejectedValue(new Error('denied'));
  await open();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sao chép link' })));
  expect(screen.getByRole('alert').textContent).toBe('Không thể sao chép liên kết.');
  expect(screen.queryByText(/Đã sao chép/i)).toBeNull();
});

test('a slow request from a previously opened post cannot replace the current comments', async () => {
  let resolveFirst;
  api.fetchPostById.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
  const nextPost = { ...post, id: '102', comments: [] };
  api.fetchPostById.mockResolvedValueOnce({
    data: { ...nextPost, comments: [{ ...comment, id: '203', content: 'Bình luận đúng bài' }] }
  });
  const close = vi.fn();
  const { rerender } = render(
    <OriginalPostModal isOpen post={post} currentUser={viewer} onClose={close} />
  );
  rerender(<OriginalPostModal isOpen post={nextPost} currentUser={viewer} onClose={close} />);
  await flush();
  await act(async () => resolveFirst({ data: { ...post, comments: [comment] } }));
  expect(screen.getByText('Bình luận đúng bài')).toBeTruthy();
  expect(screen.queryByText(comment.content)).toBeNull();
});

test('an image-only comment uploads first and saves the returned URL', async () => {
  const file = new File(['png'], 'photo.png', { type: 'image/png' });
  api.uploadPostImage.mockResolvedValue('/uploads/photo.png');
  api.createComment.mockResolvedValue({ data: { id: '202', image: '/uploads/photo.png', author: viewer } });
  await open();
  const form = screen.getByPlaceholderText('Viết bình luận công khai...').closest('form');
  fireEvent.change(form.querySelector('input[type=file]'), { target: { files: [file] } });
  await act(async () => fireEvent.submit(form));
  expect(api.uploadPostImage).toHaveBeenCalledWith(file);
  expect(api.createComment).toHaveBeenCalledWith(
    expect.objectContaining({ content: '', imageUrl: '/uploads/photo.png', parentId: null })
  );
  expect(document.querySelector('img[src="/uploads/photo.png"]')).toBeTruthy();
});

test('an upload failure keeps the draft and avoids sending a comment', async () => {
  api.uploadPostImage.mockRejectedValue(new Error('upload unavailable'));
  await open();
  const input = screen.getByPlaceholderText('Viết bình luận công khai...');
  const form = input.closest('form');
  fireEvent.change(input, { target: { value: 'Bản nháp' } });
  fireEvent.change(form.querySelector('input[type=file]'), {
    target: { files: [new File(['png'], 'photo.png', { type: 'image/png' })] }
  });
  await act(async () => fireEvent.submit(form));
  expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Không thể tải ảnh'));
  expect(api.createComment).not.toHaveBeenCalled();
  expect(input.value).toBe('Bản nháp');
});

test.each(['post', 'comment'])('original %s appeal retains its target on retry', async target => {
  const moderation = { status: 'rejected_admin' };
  const update = vi.fn();
  const appeal = target === 'post' ? api.appealPostModeration : api.appealCommentModeration;
  appeal.mockRejectedValueOnce(new Error('Máy chủ đang bận')).mockResolvedValueOnce({
    data: { appealedAt: '2026-12-07T10:00:00Z' }
  });
  await open(target === 'post' ? { author: viewer, imageModeration: moderation } : {
    comments: [{ ...comment, author: viewer, imageModeration: moderation }]
  }, { onUpdatePost: update });

  const button = () => screen.getByRole('button', { name: 'Khiếu nại' });
  await act(async () => fireEvent.click(button()));
  expect(screen.getByText('Máy chủ đang bận')).toBeTruthy();
  await act(async () => fireEvent.click(button()));
  expect(appeal).toHaveBeenCalledTimes(2);
  expect(appeal).toHaveBeenLastCalledWith({
    userId: viewer.id, postId: post.id, ...(target === 'comment' ? { commentId: comment.id } : {})
  });
  const pending = expect.objectContaining({ status: 'appeal_pending' });
  expect(update).toHaveBeenCalledWith(post.id, target === 'post' ? { imageModeration: pending } : {
    commentModeration: { id: comment.id, imageModeration: pending }
  });
  expect(screen.queryByRole('button', { name: 'Khiếu nại' })).toBeNull();
});
