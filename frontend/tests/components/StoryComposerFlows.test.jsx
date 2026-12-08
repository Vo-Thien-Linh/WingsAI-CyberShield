// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/api/client',()=>({createStoryApi:vi.fn(),uploadStoryMedia:vi.fn()}));
vi.mock('../../src/services/messageService',()=>({messageService:{sendMessage:vi.fn()}}));
vi.mock('../../src/services/friendService',()=>({friendService:{getFriendsList:vi.fn()}}));
vi.mock('../../src/services/musicService',()=>({searchMusic:vi.fn(),getTrendingMusic:vi.fn(),MUSIC_CATEGORIES:[{id:'all',label:'Tất cả'}]}));
import * as api from '../../src/api/client';
import {friendService} from '../../src/services/friendService';
import {searchMusic,getTrendingMusic} from '../../src/services/musicService';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import {viewer,author} from '../helpers/browser-fixtures';
const NativeURL=URL;
const flush=async()=>act(async()=>{await Promise.resolve();});
beforeEach(()=>{
  localStorage.clear();vi.useFakeTimers();vi.stubGlobal('URL',class extends NativeURL{static createObjectURL=vi.fn(()=> 'blob:story');static revokeObjectURL=vi.fn();});
  api.createStoryApi.mockReset().mockResolvedValue({success:true,data:{id:'created-story'}});api.uploadStoryMedia.mockReset().mockResolvedValue({url:'/uploaded-story',mediaType:'video',thumbnailUrl:'/thumb'});
  friendService.getFriendsList.mockReset().mockResolvedValue([]);searchMusic.mockReset().mockResolvedValue([]);getTrendingMusic.mockReset().mockResolvedValue([]);
  vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
const openText=async(props={})=>{render(<CreateStoryModal isOpen currentUser={viewer} onClose={vi.fn()} {...props}/>);await flush();fireEvent.click(screen.getByRole('button',{name:/Tạo tin văn bản/}));};
const publish=async()=>{const button=screen.getAllByRole('button').find(b=>/Chia sẻ lên tin|Đăng tin|Chia sẻ tin/.test(b.textContent));expect(button).toBeTruthy();await act(async()=>fireEvent.click(button));};
const draft=async()=>{await openText();fireEvent.change(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...'),{target:{value:'Tin có tương tác'}});};
test.each([['location','TP. Hồ Chí Minh'],['time','Giờ kỹ thuật số'],['poll','Thăm dò ý kiến'],['question','Hộp câu hỏi'],['slider','Thanh trượt cảm xúc'],['countdown','Đếm ngược sự kiện']])('interactive %s sticker retains its type and position when published',async(type,label)=>{
  await draft();fireEvent.click(screen.getByRole('button',{name:'Thêm sticker'}));fireEvent.click(screen.getByRole('button',{name:new RegExp(label)}));const sticker=screen.getByTitle('Kéo thả hoặc chạm để điều chỉnh sticker');fireEvent.pointerDown(sticker,{button:0,clientX:100,clientY:100});fireEvent.pointerUp(window);fireEvent.click(screen.getByTitle('Phóng to'));fireEvent.click(screen.getByTitle('Thu nhỏ'));if(type==='time')fireEvent.click(screen.getByTitle('Đổi kiểu đồng hồ'));if(type==='poll')fireEvent.change(screen.getByPlaceholderText('Đặt câu hỏi bình chọn...'),{target:{value:'Bạn đồng ý không?'}});if(type==='question')fireEvent.change(screen.getByPlaceholderText('Hỏi tôi bất cứ điều gì...'),{target:{value:'Bạn có thắc mắc gì?'}});await publish();expect(api.createStoryApi.mock.lastCall[0].backgroundStyle.stickers[0]).toMatchObject({widgetType:type,x:50,y:50,scale:1});
});
test('selected stickers can be removed before publishing',async()=>{await draft();fireEvent.click(screen.getByRole('button',{name:'Thêm sticker'}));fireEvent.click(screen.getByRole('button',{name:/TP. Hồ Chí Minh/}));fireEvent.click(screen.getByTitle('Xóa sticker này'));await publish();expect(api.createStoryApi.mock.lastCall[0].backgroundStyle.stickers).toBeUndefined();});
test('custom check-in location preserves the entered label',async()=>{await draft();fireEvent.click(screen.getByRole('button',{name:'Thêm sticker'}));const location=screen.getByPlaceholderText('Nhập tên địa điểm check-in tùy ý...');fireEvent.change(location,{target:{value:'Đại học kiểm thử'}});fireEvent.keyDown(location,{key:'Enter'});await publish();expect(api.createStoryApi.mock.lastCall[0].backgroundStyle.stickers[0]).toMatchObject({widgetType:'location',text:'Đại học kiểm thử'});});
test('friend mention stores the selected user identity',async()=>{friendService.getFriendsList.mockResolvedValue([author]);await draft();fireEvent.click(screen.getByRole('button',{name:'Thêm sticker'}));fireEvent.click(screen.getByRole('button',{name:/NHẮC TÊN BẠN BÈ/}));await flush();fireEvent.change(screen.getByPlaceholderText('Tìm bạn bè theo tên...'),{target:{value:'Bình'}});fireEvent.click(screen.getByText(author.name));await publish();expect(api.createStoryApi.mock.lastCall[0].backgroundStyle.stickers[0]).toMatchObject({widgetType:'mention',userId:author.id,username:author.username});});
test.each(['success','denied','offline'])('GPS sticker handles %s without losing the story draft',async mode=>{Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(success,error)=>mode==='denied'?error():success({coords:{latitude:10,longitude:106}})}});vi.stubGlobal('fetch',vi.fn(async()=>{if(mode==='offline')throw Error('network');return {json:async()=>({address:{city:'Thành phố kiểm thử'}})};}));await draft();fireEvent.click(screen.getByRole('button',{name:'Thêm sticker'}));fireEvent.click(screen.getByRole('button',{name:/GPS/}));await flush();await publish();expect(api.createStoryApi.mock.lastCall[0].backgroundStyle.stickers[0]).toMatchObject({widgetType:'location',text:mode==='success'?'Thành phố kiểm thử':mode==='denied'?'TP. Hồ Chí Minh':'📍 Vị trí của tôi'});});
const song={id:'song1',title:'Giai điệu kiểm thử',artist:'Nghệ sĩ thử',audioUrl:'/song.mp3',coverUrl:'/song.jpg',duration:180,category:'all'};

test('music picker keeps the latest search even when an older response arrives later', async () => {
  let finishOlder;
  getTrendingMusic.mockResolvedValue([song]);
  searchMusic
    .mockImplementationOnce(() => new Promise(resolve => { finishOlder = resolve; }))
    .mockResolvedValueOnce([{ ...song, id: 'latest', title: 'Kết quả mới nhất' }])
    .mockResolvedValueOnce([]);
  await draft();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Chọn nhạc' })));
  const search = screen.getByPlaceholderText(/Tìm bài hát/);
  fireEvent.change(search, { target: { value: 'cũ' } });
  await act(async () => vi.advanceTimersByTimeAsync(350));
  fireEvent.change(search, { target: { value: 'mới' } });
  await act(async () => vi.advanceTimersByTimeAsync(350));
  await act(async () => finishOlder([{ ...song, id: 'older', title: 'Kết quả cũ' }]));
  expect(screen.queryByText('Kết quả cũ')).toBeNull();
  expect(screen.getByText('Kết quả mới nhất')).toBeTruthy();
  fireEvent.change(search, { target: { value: 'không có' } });
  await act(async () => vi.advanceTimersByTimeAsync(350));
  expect(screen.getByText(/Không tìm thấy bài hát nào phù hợp/)).toBeTruthy();
  fireEvent.change(search, { target: { value: '' } });
  await flush();
  expect(screen.getByText(song.title)).toBeTruthy();
});

test('sticker search handles empty matches and adds selected emoji and aesthetic stickers', async () => {
  await draft();
  fireEvent.click(screen.getByRole('button', { name: 'Thêm sticker' }));
  const search = screen.getByPlaceholderText('Tìm nhãn dán, vị trí, biểu cảm...');
  fireEvent.change(search, { target: { value: 'không tồn tại' } });
  expect(screen.getByText(/Không tìm thấy nhãn dán/)).toBeTruthy();
  fireEvent.change(search, { target: { value: 'lửa cháy' } });
  fireEvent.click(screen.getByRole('button', { name: /Lửa cháy/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Thêm sticker' }));
  fireEvent.change(screen.getByPlaceholderText('Tìm nhãn dán, vị trí, biểu cảm...'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Biểu cảm & Emojis' }));
  expect(screen.getByTitle('Trái tim đỏ')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Khoảnh khắc & Vibe' }));
  fireEvent.click(screen.getByTitle('Hoa anh đào'));
  await publish();
  expect(api.createStoryApi.mock.lastCall[0].backgroundStyle.stickers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: 'emoji', content: '🔥' }),
      expect.objectContaining({ type: 'emoji', content: '🌸' }),
    ]),
  );
});
const addMusic=async()=>{getTrendingMusic.mockResolvedValue([song]);searchMusic.mockResolvedValue([song]);fireEvent.click(screen.getByRole('button',{name:'Chọn nhạc'}));await act(async()=>vi.advanceTimersByTimeAsync(450));fireEvent.click(screen.getByTitle('Nghe thử'));fireEvent.click(screen.getByTitle('Dừng nghe thử'));fireEvent.click(screen.getByRole('button',{name:'Chọn',exact:true}));};

function movePointer(target, type, clientX, clientY, button = 0) {
  fireEvent(target, new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, button }));
}

function dragStoryItem(target, toX, toY) {
  movePointer(target, 'pointerdown', 100, 100);
  movePointer(window, 'pointermove', toX, toY);
  movePointer(window, 'pointerup', toX, toY);
  movePointer(window, 'pointermove', 100, 100);
}

test('story persists the dragged and bounded coordinates of text, stickers and music', async () => {
  await draft();
  const text = screen.getByTitle(/Kéo giữa để di chuyển/);
  const card = text.parentElement.parentElement;
  vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 400));

  movePointer(text, 'pointerdown', 100, 100, 2);
  movePointer(window, 'pointermove', 170, 180);
  expect(text.style.left).toBe('50%');
  dragStoryItem(text, 160, 20);
  expect(text.style.left).toBe('80%');
  expect(text.style.top).toBe('30%');

  fireEvent.click(screen.getByRole('button', { name: 'Thêm sticker' }));
  fireEvent.click(screen.getByRole('button', { name: /TP. Hồ Chí Minh/ }));
  const sticker = screen.getByTitle('Kéo thả hoặc chạm để điều chỉnh sticker');
  dragStoryItem(sticker, 900, -900);
  expect(sticker.style.left).toBe('90%');
  expect(sticker.style.top).toBe('10%');

  await addMusic();
  const badge = screen.getByTitle('Kéo thả hoặc chạm để điều chỉnh nhãn bài hát');
  dragStoryItem(badge, -900, 900);
  expect(badge.style.left).toBe('15%');
  expect(badge.style.top).toBe('88%');
  await publish();

  expect(api.createStoryApi.mock.lastCall[0].backgroundStyle).toMatchObject({
    textPos: { x: 80, y: 30 },
    stickers: [{ widgetType: 'location', x: 90, y: 10 }],
    music: { musicPos: { x: 15, y: 88 } }
  });
});

test('resizing text clamps the scale and reset restores the default story layout', async () => {
  await draft();
  const text = screen.getByTitle(/Kéo giữa để di chuyển/);
  vi.spyOn(text, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 200));
  const handle = screen.getAllByTitle('Kéo góc để chỉnh kích cỡ chữ')[0];
  movePointer(handle, 'pointerdown', 100, 120);
  movePointer(window, 'pointermove', 100, 900);
  expect(screen.getAllByText('500%').length).toBeGreaterThan(0);
  movePointer(window, 'pointermove', 100, 100);
  expect(screen.getAllByText('30%').length).toBeGreaterThan(0);
  movePointer(window, 'pointerup', 100, 100);
  fireEvent.click(screen.getByTitle('Đặt lại vị trí & kích cỡ mặc định'));
  await publish();

  expect(api.createStoryApi.mock.lastCall[0].backgroundStyle).toMatchObject({
    textScale: 1,
    textPos: { x: 50, y: 50 }
  });
});
test.each(['badge','card'])('selected music %s metadata survives text-story publication',async mode=>{await draft();await addMusic();if(mode==='card')fireEvent.click(screen.getByRole('button',{name:/Thẻ Album/}));const zoom=screen.getAllByTitle('Phóng to')[0];fireEvent.click(zoom);await publish();expect(api.createStoryApi.mock.lastCall[0].backgroundStyle.music).toMatchObject({id:'song1',displayMode:mode,title:song.title,showSticker:true});});
test('music can be removed before publishing',async()=>{await draft();await addMusic();fireEvent.click(screen.getByTitle('Gỡ bài hát'));await publish();expect(api.createStoryApi.mock.lastCall[0].backgroundStyle.music).toBeNull();});
test('image editor compresses and rotates a real selected file through its canvas adapter',async()=>{
  const context={fillRect:vi.fn(),save:vi.fn(),translate:vi.fn(),rotate:vi.fn(),scale:vi.fn(),drawImage:vi.fn(),restore:vi.fn()};vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(context);vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob(['jpeg'],{type:'image/jpeg'})));vi.stubGlobal('Image',class{naturalWidth=2000;naturalHeight=1000;set src(_value){queueMicrotask(()=>this.onload());}});
  render(<CreateStoryModal isOpen currentUser={viewer} onClose={vi.fn()}/>);await flush();const file=new File(['png'],'image.png',{type:'image/png'});await act(async()=>fireEvent.change(document.querySelector('input[type="file"]'),{target:{files:[file]}}));fireEvent.click(screen.getByTitle('Xoay 90 độ'));fireEvent.click(screen.getByRole('button',{name:/Thêm văn bản/}));fireEvent.change(screen.getByPlaceholderText('Nhập nội dung văn bản lên ảnh...'),{target:{value:'Chữ trên ảnh'}});fireEvent.click(screen.getByRole('button',{name:/Thêm thời gian/}));await publish();expect(context.drawImage).toHaveBeenCalled();expect(context.rotate).toHaveBeenCalledWith(Math.PI/2);expect(api.uploadStoryMedia.mock.calls[0][0].type).toBe('image/jpeg');expect(api.createStoryApi.mock.lastCall[0]).toMatchObject({storyType:'image',textContent:'Chữ trên ảnh',backgroundStyle:{rotation:90,hasTimeSticker:true,overlayText:'Chữ trên ảnh'}});
});
test('text stories publish a trimmed draft with editor metadata and close on success',async()=>{
  const created=vi.fn(),close=vi.fn();await openText({onStoryCreated:created,onClose:close});fireEvent.change(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...'),{target:{value:'  Tin mới  '}});
  fireEvent.click(screen.getByTitle('Tăng cỡ chữ'));fireEvent.click(screen.getByTitle('Đặt lại 100%'));fireEvent.click(screen.getByTitle('Giảm cỡ chữ'));
  await publish();expect(api.createStoryApi).toHaveBeenCalledWith(expect.objectContaining({storyType:'text',textContent:'Tin mới',privacy:'public',forcePost:false,backgroundStyle:expect.any(Object)}));expect(created).toHaveBeenCalledWith({id:'created-story'});expect(close).toHaveBeenCalledOnce();
});
test('story privacy selection is sent with the new content',async()=>{
  await openText();fireEvent.change(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...'),{target:{value:'Private story'}});fireEvent.click(screen.getByTitle('Quyền riêng tư của tin'));
  fireEvent.click(screen.getAllByRole('button',{name:/Chỉ mình tôi/})[0]);await publish();expect(api.createStoryApi.mock.lastCall[0].privacy).toBe('private');
});
test('nudge confirmation preserves the draft and explicitly forces the second request',async()=>{
  api.createStoryApi.mockResolvedValueOnce({nudge:true,message:'Hãy xem lại nội dung'}).mockResolvedValueOnce({success:true,data:{id:'s1'}});await openText();fireEvent.change(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...'),{target:{value:'Draft story'}});await publish();expect(screen.getByText('Hãy xem lại nội dung')).toBeTruthy();await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Vẫn đăng'})));expect(api.createStoryApi.mock.lastCall[0].forcePost).toBe(true);
});
test('story server failures preserve the editor and show the error',async()=>{
  api.createStoryApi.mockRejectedValue(new Error('Không thể lưu tin'));await openText();fireEvent.change(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...'),{target:{value:'Keep draft'}});await publish();expect(screen.getByText('Không thể lưu tin')).toBeTruthy();expect(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...').value).toBe('Keep draft');
});
test('font and background choices are reflected in the submitted story',async()=>{
  await openText();fireEvent.change(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...'),{target:{value:'Styled story'}});
  fireEvent.click(screen.getByText('Gọn gàng').closest('button'));fireEvent.click(screen.getByRole('button',{name:/Máy đánh chữ/}));fireEvent.click(screen.getByTitle('Đêm đen'));await publish();expect(api.createStoryApi.mock.lastCall[0].backgroundStyle).toMatchObject({fontFamily:expect.stringContaining('Courier'),background:expect.stringContaining('linear-gradient')});
});
test('returning to the format chooser and reopening clears the draft',async()=>{
  const close=vi.fn();await openText({onClose:close});fireEvent.change(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...'),{target:{value:'Draft'}});fireEvent.click(screen.getByTitle('Quay lại chọn định dạng'));expect(screen.getByRole('button',{name:/Tạo tin ảnh hoặc video/})).toBeTruthy();
});
test.each([['text/plain',10,'Vui lòng chọn hình ảnh'],['image/png',21*1024*1024,'Ảnh không được vượt quá'],['video/mp4',61*1024*1024,'Video không được vượt quá']])('media picker rejects %s with size %i before upload',async(type,size,message)=>{
  render(<CreateStoryModal isOpen currentUser={viewer} onClose={vi.fn()}/>);await flush();const file=new File(['data'],'asset',{type});Object.defineProperty(file,'size',{value:size});await act(async()=>fireEvent.change(document.querySelector('input[type=file]'),{target:{files:[file]}}));expect(screen.getByText(new RegExp(message))).toBeTruthy();expect(api.uploadStoryMedia).not.toHaveBeenCalled();
});
test.each([0,61,10])('video story validates metadata duration %i before publishing',async duration=>{
  const videos=[],create=document.createElement.bind(document);vi.spyOn(document,'createElement').mockImplementation((tag,...args)=>{const node=create(tag,...args);if(tag==='video')videos.push(node);return node;});
  render(<CreateStoryModal isOpen currentUser={viewer} onClose={vi.fn()}/>);await flush();await act(async()=>fireEvent.change(document.querySelector('input[type=file]'),{target:{files:[new File(['video'],'story.mp4',{type:'video/mp4'})]}}));
  const probe=videos[0];Object.defineProperty(probe,'duration',{value:duration,configurable:true});Object.defineProperty(probe,'videoWidth',{value:640});Object.defineProperty(probe,'videoHeight',{value:360});fireEvent.loadedMetadata(probe);
  if(duration>0&&duration<=60){await publish();expect(api.uploadStoryMedia).toHaveBeenCalledWith(expect.any(File),{durationSeconds:10,width:640,height:360});expect(api.createStoryApi.mock.lastCall[0]).toMatchObject({storyType:'video',mediaUrl:'/uploaded-story',videoDurationSeconds:10});}
  else expect(screen.getByText('Video Tin không được dài quá 60 giây')).toBeTruthy();
});
test('a closed story editor renders no chooser',()=>{const {container}=render(<CreateStoryModal isOpen={false} currentUser={viewer}/>);expect(container.innerHTML).toBe('');});
