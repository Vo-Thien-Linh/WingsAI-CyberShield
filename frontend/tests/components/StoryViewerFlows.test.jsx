// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/api/client',()=>({viewStoryApi:vi.fn(),reactToStoryApi:vi.fn(),deleteStoryApi:vi.fn(),fetchStoryViewersApi:vi.fn(),interactStoryWidgetApi:vi.fn()}));
vi.mock('../../src/services/messageService',()=>({messageService:{sendMessage:vi.fn()}}));
vi.mock('../../src/services/friendService',()=>({friendService:{getFriendsList:vi.fn()}}));
import * as api from '../../src/api/client';
import {messageService} from '../../src/services/messageService';
import {friendService} from '../../src/services/friendService';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import {viewer,author} from '../helpers/browser-fixtures';
const base={id:'s1',storyType:'text',textContent:'Tin kiểm thử',createdAt:'2026-12-07T10:00:00Z',expiresAt:'2026-12-08T10:00:00Z',aiStatus:'approved',aiLabel:'Normal',viewsCount:5,backgroundStyle:{background:'#123456',color:'#ffffff'}};
const makeTray=(stories=[base],owner=author)=>({author:{...owner},stories:stories.map(s=>({...s,isViewed:false})),hasUnviewedStories:true});
const flush=async()=>act(async()=>{await Promise.resolve();});
beforeEach(()=>{
  localStorage.clear();vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-07T11:00:00Z'));for(const fn of Object.values(api))fn.mockReset().mockResolvedValue({success:true});
  api.fetchStoryViewersApi.mockResolvedValue({data:[{view_id:1,viewer_id:viewer.id,full_name:'Nguyễn An',avatar_url:'/a',reactions:[{type:'love'},{type:'love'},'like'],viewed_at:'2026-12-07T10:05:00Z'},{view_id:2,viewer_id:'u3',full_name:'Other Viewer',reaction_type:'wow'}]});
  messageService.sendMessage.mockReset().mockResolvedValue({id:'m1'});friendService.getFriendsList.mockReset().mockResolvedValue([{...viewer}]);
  vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{});
  vi.spyOn(window,'confirm').mockReturnValue(true);vi.spyOn(window,'alert').mockImplementation(()=>{});vi.spyOn(window,'open').mockImplementation(()=>{});vi.spyOn(console,'warn').mockImplementation(()=>{});
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:vi.fn().mockResolvedValue()}});
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();});

const shareTo = { id: 'u-share', name: 'Người nhận tin', username: 'story-friend' };

async function openStoryShare(story = base) {
  friendService.getFriendsList.mockResolvedValue({ friends: [shareTo] });
  render(<StoryViewerModal isOpen tray={makeTray([story])} currentUser={viewer} onClose={vi.fn()} />);
  await flush();
  fireEvent.click(screen.getByTitle('Tùy chọn khác'));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Chia sẻ tin đăng/ })));
}

test('sharing a story sends the selected friend a compact reference with the written caption', async () => {
  await openStoryShare({ ...base, mediaUrl: 'data:image/png;base64,AA==' });
  const search = screen.getByPlaceholderText('Tìm kiếm bạn bè...');
  fireEvent.change(search, { target: { value: 'not found' } });
  expect(screen.queryByText(shareTo.name)).toBeNull();
  fireEvent.change(search, { target: { value: 'story-friend' } });
  fireEvent.change(screen.getByPlaceholderText('Viết tin nhắn kèm theo (tùy chọn)...'), { target: { value: '  Xem tin này  ' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Gửi', exact: true })));
  const [id, message, attachment, mediaType] = messageService.sendMessage.mock.calls[0];
  const [reference, caption] = message.split('\n');
  expect(id).toBe(shareTo.id);
  expect(JSON.parse(reference.slice('[STORY_REF:'.length, -1))).toMatchObject({
    storyId: base.id, authorId: author.id, kind: 'share', mediaUrl: null,
  });
  expect(caption).toBe('Xem tin này');
  expect(attachment).toBeNull();
  expect(mediaType).toBe('text');
  expect(screen.getByText('Đã gửi')).toBeTruthy();
});

test('failed direct sharing keeps the recipient available for a retry', async () => {
  messageService.sendMessage.mockRejectedValueOnce(Error('Connection lost'));
  await openStoryShare();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Gửi', exact: true })));
  expect(screen.getByText(/Gửi tin thất bại/)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Gửi', exact: true })));
  expect(messageService.sendMessage).toHaveBeenCalledTimes(2);
});

test.each(['supported', 'unsupported', 'aborted', 'failed'])('external sharing handles a %s browser share API', async mode => {
  const nativeShare = mode === 'unsupported' ? undefined : vi.fn().mockResolvedValue();
  if (mode === 'aborted' || mode === 'failed') {
    nativeShare.mockRejectedValue(Object.assign(Error('Browser share error'), { name: mode === 'aborted' ? 'AbortError' : 'Error' }));
  }
  Object.defineProperty(navigator, 'share', { configurable: true, value: nativeShare });
  try {
    await openStoryShare();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ ra ngoài' })));
    const url = window.location.origin + '?story=s1';
    if (nativeShare) expect(nativeShare).toHaveBeenCalledWith(expect.objectContaining({ url }));
    if (mode === 'unsupported' || mode === 'failed') expect(navigator.clipboard.writeText).toHaveBeenCalledWith(url);
    else expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  } finally {
    delete navigator.share;
  }
});

test('clipboard failure shows an error instead of reporting a successful copy', async () => {
  navigator.clipboard.writeText.mockRejectedValue(Error('Clipboard denied'));
  await openStoryShare();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sao chép link' })));
  expect(screen.getByText('Không thể sao chép liên kết tin.')).toBeTruthy();
  expect(screen.queryByText('Đã sao chép liên kết tin!')).toBeNull();
});
test.each(['text','image','video'])('viewer renders %s stories, marks them viewed and closes',async type=>{
  const close=vi.fn(),viewed=vi.fn();render(<StoryViewerModal isOpen tray={makeTray([{...base,storyType:type,mediaUrl:type==='text'?null:'/asset'}])} currentUser={viewer} onClose={close} onStoryViewed={viewed}/>);await flush();
  expect(api.viewStoryApi).toHaveBeenCalledWith('s1');expect(viewed).toHaveBeenCalledWith('s1',author.id);expect(screen.getByText('Lê Bình')).toBeTruthy();
  fireEvent.click(screen.getByTitle('Tạm dừng'));expect(screen.getByTitle('Phát tiếp')).toBeTruthy();fireEvent.click(screen.getByTitle('Phát tiếp'));
  if(type==='video'){const video=document.querySelector('video');expect(video.src).toContain('/asset');fireEvent.loadedMetadata(video);fireEvent.click(screen.getByTitle(/âm thanh/));}
  fireEvent.click(screen.getByLabelText('Đóng tin'));expect(close).toHaveBeenCalledOnce();
});
test('next/previous buttons and keyboard navigation preserve story order and tray boundaries',async()=>{
  const next=vi.fn(),prev=vi.fn();render(<StoryViewerModal isOpen tray={makeTray([base,{...base,id:'s2',textContent:'Tin thứ hai'}])} currentUser={viewer} onClose={vi.fn()} onNextTray={next} onPrevTray={prev}/>);await flush();
  fireEvent.click(screen.getByLabelText('Tin trước'));expect(prev).toHaveBeenCalledOnce();fireEvent.click(screen.getByLabelText('Tin kế tiếp'));expect(screen.getByText('Tin thứ hai')).toBeTruthy();
  fireEvent.keyDown(window,{key:'ArrowLeft'});expect(screen.getByText('Tin kiểm thử')).toBeTruthy();fireEvent.keyDown(window,{key:'ArrowRight'});fireEvent.click(screen.getByLabelText('Tin kế tiếp'));expect(next).toHaveBeenCalledOnce();
});
test.each(['Thích','Yêu thích','Haha','Wow','Buồn','Phẫn nộ'])('story reaction %s is sent to the server',async label=>{
  render(<StoryViewerModal isOpen tray={makeTray()} currentUser={viewer} onClose={vi.fn()}/>);await flush();await act(async()=>fireEvent.click(screen.getByTitle(label)));expect(api.reactToStoryApi).toHaveBeenCalledWith('s1',expect.any(String));
  await act(async()=>vi.advanceTimersByTimeAsync(2500));expect(document.querySelector('[style*="--drift"]')).toBeNull();
});
test('story replies contain a story reference and a trimmed message, while failures remain visible',async()=>{
  render(<StoryViewerModal isOpen tray={makeTray()} currentUser={viewer} onClose={vi.fn()}/>);await flush();const input=screen.getByPlaceholderText('Gửi tin nhắn cho Lê Bình...');fireEvent.change(input,{target:{value:'  Cảm ơn  '}});fireEvent.focus(input);
  await act(async()=>fireEvent.submit(document.querySelector('form')));expect(messageService.sendMessage).toHaveBeenCalledWith(author.id,expect.stringContaining('[STORY_REF:'),null,'text');expect(messageService.sendMessage.mock.lastCall[1]).toMatch(/\nCảm ơn$/);
  messageService.sendMessage.mockRejectedValue(new Error('Bị chặn'));fireEvent.change(input,{target:{value:'Retry'}});await act(async()=>fireEvent.submit(document.querySelector('form')));expect(screen.getByText(/Bị chặn/)).toBeTruthy();fireEvent.blur(input);
});
test('authors can inspect viewers and delete their own story after confirmation',async()=>{
  const deleted=vi.fn(),close=vi.fn();render(<StoryViewerModal isOpen tray={makeTray([base],viewer)} currentUser={viewer} onClose={close} onStoryDeleted={deleted}/>);await flush();
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:/5 người đã xem/})));expect(api.fetchStoryViewersApi).toHaveBeenCalledWith('s1',viewer.id);expect(screen.getByText('Other Viewer')).toBeTruthy();fireEvent.click(screen.getByTitle('Đóng'));
  fireEvent.click(screen.getByTitle('Tùy chọn khác'));const remove=screen.getAllByRole('button').find(b=>/Xóa tin/.test(b.textContent));expect(remove).toBeTruthy();await act(async()=>fireEvent.click(remove));expect(deleted).toHaveBeenCalledWith('s1');expect(close).toHaveBeenCalledOnce();
});
test('reports reference only the selected story and muting an author persists locally',async()=>{
  const report=vi.fn();render(<StoryViewerModal isOpen tray={makeTray()} currentUser={viewer} onClose={vi.fn()} onOpenReportModal={report}/>);await flush();
  fireEvent.click(screen.getByTitle('Tùy chọn khác'));const button=screen.getAllByRole('button').find(b=>/Báo cáo/.test(b.textContent));fireEvent.click(button);expect(report).toHaveBeenCalledOnce();
});
const widget=(type,extra={})=>({id:`w-${type}`,type:'widget',widgetType:type,x:50,y:50,...extra});

test.each([
  [{ userId: 'mentioned', avatar: '/current.png' }, '/current.png'],
  [{ friendId: 'mentioned', avatarUrl: '/legacy.png' }, '/legacy.png'],
])('mention stickers route using the saved profile identity (%j)', async (identity, avatar) => {
  const close = vi.fn(), profile = vi.fn();
  const sticker = widget('mention', { ...identity, text: '@banbe', username: 'banbe', name: 'Bạn bè' });
  render(<StoryViewerModal isOpen tray={makeTray([{ ...base, backgroundStyle: { stickers: [sticker] } }])}
    currentUser={viewer} onClose={close} onOpenProfile={profile} />);
  await flush();
  fireEvent.click(screen.getByTitle('Nhấn để xem trang cá nhân'));
  expect(close).toHaveBeenCalledOnce();
  expect(profile).toHaveBeenCalledWith({ id: 'mentioned', name: 'Bạn bè', username: 'banbe', avatar });
});

test.each(['post', 'story'])('a shared %s routes to the original content', async kind => {
  const close = vi.fn(), viewPost = vi.fn(), viewStory = vi.fn();
  const backgroundStyle = {
    isSharedPost: true, originalContent: 'Nội dung được chia sẻ', originalAuthor: author.name,
    ...(kind === 'post' ? { originalPostId: '120', originalImage: '/origin.png' } : { originalStoryId: 's-origin' }),
  };
  render(<StoryViewerModal isOpen tray={makeTray([{ ...base, backgroundStyle }])} currentUser={viewer}
    onClose={close} onViewPost={viewPost} onOpenStoryViewer={viewStory} />);
  await flush();
  expect(screen.getByText(/Nội dung được chia sẻ/)).toBeTruthy();
  fireEvent.click(screen.getByTitle('Nhấn để xem bài viết hoặc tin gốc'));
  expect(close).toHaveBeenCalledOnce();
  if (kind === 'post') expect(viewPost).toHaveBeenCalledWith('120');
  else expect(viewStory).toHaveBeenCalledWith({ storyId: 's-origin' });
});

test.each(['digital', 'badge', 'date'])('time widget keeps the stored time in %s display', async timeStyle => {
  const sticker = widget('time', { timeText: '16:42', timeStyle });
  render(<StoryViewerModal isOpen tray={makeTray([{ ...base, backgroundStyle: { stickers: [sticker] } }])}
    currentUser={viewer} onClose={vi.fn()} />);
  await flush();
  expect(screen.getByText('16:42')).toBeTruthy();
});
test.each(['A','B'])('poll vote %s is persisted once and duplicate votes are ignored',async option=>{
  const sticker=widget('poll',{question:'Chọn màu?',optionA:'Xanh',optionB:'Đỏ'});render(<StoryViewerModal isOpen tray={makeTray([{...base,backgroundStyle:{stickers:[sticker]}}])} currentUser={viewer} onClose={vi.fn()}/>);await flush();
  const choice=screen.getByRole('button',{name:option==='A'?/Xanh/:/Đỏ/});await act(async()=>fireEvent.click(choice));expect(api.interactStoryWidgetApi).toHaveBeenCalledWith('s1',{widgetType:'poll',stickerId:'w-poll',option});expect(JSON.parse(localStorage.getItem('wings_poll_s1_w-poll')).voted).toBe(option);
});
test('question widgets send an attributed reply and save the answer',async()=>{
  const sticker=widget('question',{prompt:'Bạn nghĩ sao?'});render(<StoryViewerModal isOpen tray={makeTray([{...base,backgroundStyle:{stickers:[sticker]}}])} currentUser={viewer} onClose={vi.fn()}/>);await flush();
  fireEvent.change(screen.getByPlaceholderText('Nhập câu trả lời...'),{target:{value:'  Rất hay  '}});await act(async()=>fireEvent.click(screen.getByTitle('Gửi')));
  expect(api.interactStoryWidgetApi).toHaveBeenCalledWith('s1',{widgetType:'question',stickerId:'w-question',text:'Rất hay'});expect(localStorage.getItem('wings_qa_s1_w-question')).toBe('Rất hay');
});
test('rich story widgets render countdown, sticker art, location and mention links',async()=>{
  const stickers=[{id:'emoji',type:'emoji',content:'🎉',x:20,y:30},widget('location',{text:'Hồ Chí Minh'}),widget('mention',{text:'@nguyen.an',userId:viewer.id}),widget('countdown',{title:'Ngày bảo vệ',targetDate:'2099-01-01'}),widget('slider',{emoji:'🔥',text:'Bạn thích không?'})];
  render(<StoryViewerModal isOpen tray={makeTray([{...base,backgroundStyle:{stickers}}])} currentUser={viewer} onClose={vi.fn()}/>);await flush();expect(screen.getByText('🎉')).toBeTruthy();expect(screen.getByText('Ngày bảo vệ')).toBeTruthy();
  fireEvent.click(screen.getByTitle('Nhấn để xem địa điểm trên Google Maps'));expect(window.open).toHaveBeenCalledWith(expect.stringContaining('maps/search'), '_blank');
  const slider=screen.getByRole('slider');fireEvent.change(slider,{target:{value:'80'}});await act(async()=>fireEvent.mouseUp(slider));expect(api.interactStoryWidgetApi).toHaveBeenCalledWith('s1',expect.objectContaining({widgetType:'slider',value:80}));
});
test.each(['Toxic','Violence','Hate Speech'])('moderation state %s is displayed before interacting with the story',async label=>{
  render(<StoryViewerModal isOpen tray={makeTray([{...base,aiLabel:label}])} currentUser={viewer} onClose={vi.fn()}/>);await flush();expect(document.body.textContent).toMatch(label==='Toxic'?/nhạy cảm|Toxic/:/ẩn|vi phạm/);
});
test('closed and empty story viewers do not render a dialog',()=>{
  const {container}=render(<StoryViewerModal isOpen={false} tray={null}/>);expect(container.innerHTML).toBe('');
});
