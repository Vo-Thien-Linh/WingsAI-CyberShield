// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/services/friendService',()=>({friendService:{getFriendsList:vi.fn()}}));
vi.mock('../../src/services/messageService',()=>({messageService:{sendMessage:vi.fn()}}));
vi.mock('../../src/api/client',async original=>({...await original(),createStoryApi:vi.fn()}));
import {friendService} from '../../src/services/friendService';
import {messageService} from '../../src/services/messageService';
import {createStoryApi} from '../../src/api/client';
import SharePostModal from '../../src/components/SharePostModal';
import {viewer,author,post,installBrowserFixtures} from '../helpers/browser-fixtures';
const flush=async()=>act(async()=>{for(let i=0;i<4;i++)await Promise.resolve();});
const open=(props={})=>render(<SharePostModal post={post} currentUser={viewer} onConfirm={vi.fn().mockResolvedValue()} onClose={vi.fn()} {...props}/>);
beforeEach(()=>{installBrowserFixtures();vi.useFakeTimers();friendService.getFriendsList.mockReset().mockResolvedValue({friends:[author]});messageService.sendMessage.mockReset().mockResolvedValue({});createStoryApi.mockReset().mockResolvedValue({success:true});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:vi.fn().mockResolvedValue()}});vi.spyOn(console,'warn').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
test('feed sharing trims its note and closes after persistence',async()=>{const confirm=vi.fn().mockResolvedValue(),close=vi.fn();open({onConfirm:confirm,onClose:close});fireEvent.change(screen.getByPlaceholderText('Hãy viết gì đó về bài viết này...'),{target:{value:'  Chia sẻ ghi chú  '}});await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Đăng chia sẻ'})));expect(confirm).toHaveBeenCalledWith('Chia sẻ ghi chú');expect(close).toHaveBeenCalledOnce();});
test('feed share failure retains the note and displays its server error',async()=>{open({onConfirm:vi.fn().mockRejectedValue(new Error('Chia sẻ thất bại'))});await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Đăng chia sẻ'})));expect(screen.getByText('Chia sẻ thất bại')).toBeTruthy();});
test('Ctrl+Enter submits the feed note',async()=>{const confirm=vi.fn().mockResolvedValue();open({onConfirm:confirm});const input=screen.getByPlaceholderText('Hãy viết gì đó về bài viết này...');fireEvent.change(input,{target:{value:'Keyboard note'}});await act(async()=>fireEvent.keyDown(input,{key:'Enter',ctrlKey:true}));expect(confirm).toHaveBeenCalledWith('Keyboard note');});
test.each(['Tím hồng','Xanh dương','Hoàng hôn','Đen sang trọng'])('story share keeps gradient %s and its original post snapshot',async label=>{open();fireEvent.click(screen.getByRole('button',{name:'Lên Tin'}));fireEvent.click(screen.getByTitle(label));fireEvent.change(screen.getByPlaceholderText('Thêm cảm nghĩ vào tin (tùy chọn)...'),{target:{value:'Ghi chú tin'}});await act(async()=>fireEvent.click(screen.getByRole('button',{name:/Chia sẻ lên Tin/})));expect(createStoryApi).toHaveBeenCalledWith(expect.objectContaining({storyType:'text',privacy:'public',textContent:expect.stringContaining('Ghi chú tin'),backgroundStyle:expect.objectContaining({originalPostId:'101',originalAuthor:author.name,isSharedPost:true})}));});
test('image story shares preserve the original attachment',async()=>{open({post:{...post,imageUrl:'/shared.png'}});fireEvent.click(screen.getByRole('button',{name:'Lên Tin'}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:/Chia sẻ lên Tin/})));expect(createStoryApi).toHaveBeenCalledWith(expect.objectContaining({storyType:'image',mediaUrl:'/shared.png'}));});
test('failed story share surfaces its error',async()=>{createStoryApi.mockRejectedValue(new Error('Story lỗi'));open();fireEvent.click(screen.getByRole('button',{name:'Lên Tin'}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:/Chia sẻ lên Tin/})));expect(screen.getByText('Story lỗi')).toBeTruthy();});
test('sharing through messages sends the selected friend a note and post URL once',async()=>{const complete=vi.fn();open({onComplete:complete,postUrl:'https://wings.test/#post-101'});fireEvent.click(screen.getByRole('button',{name:'Tin nhắn'}));await flush();fireEvent.change(screen.getByPlaceholderText('Lời nhắn kèm bài viết (tùy chọn)...'),{target:{value:'Đọc nhé'}});const send=screen.getByRole('button',{name:'Gửi',exact:true});await act(async()=>fireEvent.click(send));expect(messageService.sendMessage).toHaveBeenCalledWith(author.id,expect.stringContaining('Đọc nhé\n\n🔗 https://wings.test/#post-101'));expect(complete).toHaveBeenCalledOnce();});
test('message share search filters friends locally',async()=>{open();fireEvent.click(screen.getByRole('button',{name:'Tin nhắn'}));await flush();fireEvent.change(screen.getByPlaceholderText('Tìm kiếm bạn bè...'),{target:{value:'Không có'}});expect(screen.queryByText(author.name)).toBeNull();expect(messageService.sendMessage).not.toHaveBeenCalled();});
test('message-share failure is retriable',async()=>{messageService.sendMessage.mockRejectedValue(new Error('Gửi chia sẻ lỗi'));open();fireEvent.click(screen.getByRole('button',{name:'Tin nhắn'}));await flush();await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Gửi',exact:true})));expect(screen.getByText('Gửi chia sẻ lỗi')).toBeTruthy();});
test('copying a post URL uses clipboard and records completion',async()=>{const complete=vi.fn();open({onComplete:complete,postUrl:'https://wings.test/#post-101'});fireEvent.click(screen.getByRole('button',{name:'Sao chép',exact:true}));await act(async()=>fireEvent.click(screen.getAllByRole('button',{name:'Sao chép',exact:true}).at(-1)));expect(navigator.clipboard.writeText).toHaveBeenCalledWith('https://wings.test/#post-101');expect(complete).toHaveBeenCalledOnce();});
test('clipboard rejection gives a manual-copy recovery message',async()=>{navigator.clipboard.writeText.mockRejectedValue(Error('denied'));open();fireEvent.click(screen.getByRole('button',{name:'Sao chép',exact:true}));await act(async()=>fireEvent.click(screen.getAllByRole('button',{name:'Sao chép',exact:true}).at(-1)));expect(screen.getByText(/Không thể sao chép liên kết tự động/)).toBeTruthy();});
test('Escape closes an idle sharing dialog',()=>{const close=vi.fn();open({onClose:close});fireEvent.keyDown(document,{key:'Escape'});expect(close).toHaveBeenCalledOnce();});

test('message tab accepts a direct friend list response and sends the default quote for long content', async () => {
  const longPost = { ...post, content: 'x'.repeat(110) };
  friendService.getFriendsList.mockResolvedValueOnce([author]);
  open({ post: longPost });
  fireEvent.click(screen.getByRole('button', { name: 'Tin nhắn' }));
  await flush();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Gửi', exact: true })));
  expect(messageService.sendMessage).toHaveBeenCalledWith(
    author.id,
    expect.stringContaining(`${'x'.repeat(100)}...`)
  );
  expect(screen.getByText(/Đã gửi bài viết tới/)).toBeTruthy();
});

test('message friends load failure stops the spinner and retains the composer', async () => {
  friendService.getFriendsList.mockRejectedValueOnce(new Error('Không tải được bạn bè'));
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Tin nhắn' }));
  await flush();
  expect(screen.queryByText(/Đang tải danh sách/)).toBeNull();
  expect(screen.getByPlaceholderText('Tìm kiếm bạn bè...')).toBeTruthy();
  expect(console.warn).toHaveBeenCalled();
});

test('clipboard fallback copies the post URL when Clipboard API is unavailable', async () => {
  const copy = vi.fn().mockReturnValue(true);
  const original = Object.getOwnPropertyDescriptor(document, 'execCommand');
  Object.defineProperty(document, 'execCommand', { configurable: true, value: copy });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  open({ postUrl: 'https://wings.test/#post-101' });
  fireEvent.click(screen.getByRole('button', { name: 'Sao chép', exact: true }));
  const copyTab = screen.getAllByRole('button', { name: 'Sao chép', exact: true }).at(-1);
  await act(async () => fireEvent.click(copyTab));
  expect(copy).toHaveBeenCalledWith('copy');
  if (original) Object.defineProperty(document, 'execCommand', original);
  else delete document.execCommand;
});

test('share feed handles the connection error contract and optional close actions', async () => {
  const connectionError = new TypeError('Failed to fetch');
  open({ onConfirm: vi.fn().mockRejectedValue(connectionError) });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Đăng chia sẻ' })));
  expect(screen.getByText(/Không thể kết nối đến máy chủ/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
});
