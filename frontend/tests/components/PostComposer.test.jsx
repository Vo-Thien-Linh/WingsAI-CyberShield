// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/api/client',()=>({createPost:vi.fn(),previewPostImage:vi.fn(),uploadPostImage:vi.fn(),uploadPostVideo:vi.fn()}));
import * as api from '../../src/api/client';
import CreatePostCard from '../../src/components/CreatePostCard';
import {viewer,post} from '../helpers/browser-fixtures';
const NativeURL=URL;
beforeEach(()=>{
  localStorage.clear();vi.stubGlobal('URL',class extends NativeURL{static createObjectURL=vi.fn(()=> 'blob:test');static revokeObjectURL=vi.fn();});
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({label:'Normal',confidence:0.99,action:'allow',latency_ms:1})}));
  api.createPost.mockReset().mockResolvedValue({success:true,data:post,cooldown:null});api.uploadPostImage.mockReset().mockResolvedValue('/uploaded.png');api.previewPostImage.mockReset().mockResolvedValue({category:'SAFE'});api.uploadPostVideo.mockReset().mockResolvedValue({url:'/uploaded.mp4',thumbnailUrl:'/thumbnail.png'});
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
const type=text=>fireEvent.change(screen.getByRole('textbox'),{target:{value:text}});
const submit=async()=>act(async()=>fireEvent.submit(document.querySelector('form')));
const pick=async(file)=>{
  if(!document.querySelector('input[type=file]'))fireEvent.click(screen.getByRole('button',{name:/Ảnh|Video/}));
  await act(async()=>fireEvent.change(document.querySelector('input[type=file]'),{target:{files:[file]}}));
};
test('text posts preserve privacy, block repeated submits and clear the composer after success',async()=>{
  let finish;api.createPost.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));const add=vi.fn();render(<CreatePostCard currentUser={viewer} onAddPost={add}/>);
  type('  Bài mới #WINGS  ');fireEvent.scroll(screen.getByRole('textbox'),{target:{scrollTop:10}});await submit();await submit();expect(api.createPost).toHaveBeenCalledOnce();expect(api.createPost.mock.calls[0][0]).toMatchObject({content:'Bài mới #WINGS',privacy:'public',forcePost:false});
  await act(async()=>finish({data:post}));expect(add).toHaveBeenCalledWith(post,undefined);expect(screen.getByRole('textbox').value).toBe('');expect(screen.getByText('Đăng bài thành công')).toBeTruthy();
});
test('empty content and anonymous users cannot create posts',async()=>{
  const login=vi.fn();const {rerender}=render(<CreatePostCard currentUser={viewer} onAddPost={vi.fn()}/>);await submit();expect(screen.getByText('Nội dung là bắt buộc')).toBeTruthy();
  rerender(<CreatePostCard onRequireLogin={login} onRequireAuth={login}/>);fireEvent.click(screen.getByRole('textbox'));await submit();expect(login).toHaveBeenCalled();expect(api.createPost).not.toHaveBeenCalled();
});
test.each(['banned','cooldown'])('%s users cannot submit public content',async status=>{
  render(<CreatePostCard currentUser={{...viewer,status,cooldown_until:status==='cooldown'?new Date(Date.now()+3601000).toISOString():null}}/>);
  expect(screen.getByRole('textbox').disabled).toBe(true);await submit();expect(api.createPost).not.toHaveBeenCalled();
});
test('expired cooldown permits posting and the privacy preference updates through browser events',async()=>{
  render(<CreatePostCard currentUser={{...viewer,status:'cooldown',cooldown_until:'2000-01-01'}} onAddPost={vi.fn()}/>);expect(screen.getByRole('textbox').disabled).toBe(false);
  act(()=>window.dispatchEvent(new CustomEvent('nexussocial_privacy_updated',{detail:{post_default_privacy:'friends'}})));type('Nội dung');await submit();expect(api.createPost.mock.lastCall[0].privacy).toBe('friends');
});
test.each([['Xin chào','Normal'],['Đồ ngu','Toxic'],['Tao đánh mày','Violence']])('AI precheck falls back consistently for %s',async(text,label)=>{
  fetch.mockRejectedValue(new Error('offline'));render(<CreatePostCard currentUser={viewer}/>);type(text);await act(async()=>fireEvent.click(screen.getByRole('button',{name:/Duyệt thử AI/})));expect(screen.getByText(new RegExp(label))).toBeTruthy();
});
test('server AI precheck displays the prediction and changing text clears stale analysis',async()=>{
  render(<CreatePostCard currentUser={viewer}/>);type('Hello');await act(async()=>fireEvent.click(screen.getByRole('button',{name:/Duyệt thử AI/})));expect(screen.getByText(/Normal/)).toBeTruthy();type('Changed');expect(screen.queryByText(/Normal/)).toBeNull();
});
test('nudges retain the draft and confirmation sends forcePost',async()=>{
  api.createPost.mockResolvedValueOnce({nudge:true,message:'Xem lại ngữ cảnh',warningType:'toxic',predictedLabel:'Toxic'}).mockResolvedValueOnce({data:post});render(<CreatePostCard currentUser={viewer} onAddPost={vi.fn()}/>);type('Nội dung cần xem lại');await submit();
  expect(screen.getByText('Xem lại ngữ cảnh')).toBeTruthy();const confirm=screen.getAllByRole('button').find(b=>/Vẫn.*đăng|Vẫn tiếp tục/.test(b.textContent));expect(confirm).toBeTruthy();await act(async()=>fireEvent.click(confirm));expect(api.createPost.mock.lastCall[0].forcePost).toBe(true);
});
test.each(['Failed to fetch','Máy chủ từ chối'])('post error %s keeps the draft available for retry',async message=>{
  api.createPost.mockRejectedValue(new Error(message));render(<CreatePostCard currentUser={viewer} onAddPost={vi.fn()}/>);type('Keep this draft');await submit();expect(screen.getByRole('textbox').value).toBe('Keep this draft');expect(screen.getByText(message==='Failed to fetch'?/Không thể kết nối đến máy chủ bài viết/:message)).toBeTruthy();
});
test('cooldown rejection reports the original draft and media to the parent without a secondary exception',async()=>{
  const cooldown={status:'cooldown',cooldown_until:'2099-01-01'};api.createPost.mockRejectedValue(Object.assign(new Error('Tạm khóa'),{cooldown}));const add=vi.fn();render(<CreatePostCard currentUser={viewer} onAddPost={add}/>);type('Draft content');await submit();expect(add).toHaveBeenCalledWith(null,cooldown,{content:'Draft content',imageUrl:'',label:'Violence'});expect(screen.getByText('Tạm khóa')).toBeTruthy();
});
test('image uploads are moderated, attached to the post, and pending review is visible',async()=>{
  const file=new File(['picture'],'photo.png',{type:'image/png'});api.createPost.mockResolvedValue({data:{...post,imageModeration:{status:'pending_review'}}});render(<CreatePostCard currentUser={viewer} onAddPost={vi.fn()}/>);type('Photo post');await pick(file);expect(api.uploadPostImage).toHaveBeenCalledWith(file);expect(api.previewPostImage).toHaveBeenCalledWith(file,viewer.id);await submit();expect(api.createPost.mock.lastCall[0].imageUrl).toBe('/uploaded.png');expect(screen.getByText(/Ảnh đang được gửi kiểm duyệt/)).toBeTruthy();
});
test('invalid image and upload failure never attach an unusable asset',async()=>{
  render(<CreatePostCard currentUser={viewer} onAddPost={vi.fn()}/>);await pick(new File(['text'],'test.txt',{type:'text/plain'}));expect(api.uploadPostImage).not.toHaveBeenCalled();
  api.uploadPostImage.mockRejectedValue(new Error('Upload lỗi'));await pick(new File(['image'],'test.png',{type:'image/png'}));expect(screen.getByText('Upload lỗi')).toBeTruthy();type('Text only');await submit();expect(api.createPost.mock.lastCall[0].imageUrl).toBeNull();
});
test('image moderation outage leaves the asset pending and still permits a text precheck',async()=>{
  api.previewPostImage.mockRejectedValue(new Error('offline'));render(<CreatePostCard currentUser={viewer} onAddPost={vi.fn()}/>);await pick(new File(['image'],'test.png',{type:'image/png'}));type('Photo');await act(async()=>fireEvent.click(screen.getByRole('button',{name:/Duyệt thử AI/})));expect(api.previewPostImage).toHaveBeenCalledTimes(2);
});
test.each([0,121,10])('video metadata duration %i is validated before uploading',async duration=>{
  const videos=[];const create=document.createElement.bind(document);vi.spyOn(document,'createElement').mockImplementation((name,...args)=>{const node=create(name,...args);if(name==='video')videos.push(node);return node;});
  render(<CreatePostCard currentUser={viewer} onAddPost={vi.fn()}/>);type('Video post');await pick(new File(['video'],'test.mp4',{type:'video/mp4'}));const probe=videos[0];Object.defineProperty(probe,'duration',{value:duration,configurable:true});Object.defineProperty(probe,'videoWidth',{value:640});Object.defineProperty(probe,'videoHeight',{value:360});fireEvent.loadedMetadata(probe);
  if(duration>0&&duration<=120){await submit();expect(api.uploadPostVideo).toHaveBeenCalledWith(expect.any(File),{durationSeconds:10,width:640,height:360});expect(api.createPost.mock.lastCall[0].videoUrl).toBe('/uploaded.mp4');}
  else{expect(screen.getByText(/Video bài viết không được dài quá/)).toBeTruthy();expect(api.uploadPostVideo).not.toHaveBeenCalled();}
});
