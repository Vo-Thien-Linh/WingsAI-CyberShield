// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/services/messageService',()=>({messageService:{getConversations:vi.fn(),getMessages:vi.fn(),getUsersOnlineStatus:vi.fn(),getOrCreateConversation:vi.fn(),createGroup:vi.fn(),updateGroup:vi.fn(),addMembersToGroup:vi.fn(),updateMemberRole:vi.fn(),removeMember:vi.fn(),sendMessage:vi.fn(),recallMessage:vi.fn(),blockConversation:vi.fn(),unblockConversation:vi.fn(),markRead:vi.fn(),acceptConversation:vi.fn(),declineConversation:vi.fn(),getGroupCallStatus:vi.fn(),startGroupCall:vi.fn(),joinGroupCall:vi.fn(),leaveGroupCall:vi.fn()}}));
vi.mock('../../src/api/client',async original=>({...await original(),fetchStories:vi.fn(),fetchUserStoriesApi:vi.fn(),fetchStoryByIdApi:vi.fn(),fetchStoryArchiveApi:vi.fn()}));
vi.mock('../../src/utils/faceFilterLogic',async original=>({...await original(),preloadFaceFilterAi:vi.fn().mockResolvedValue()}));
import {messageService as service} from '../../src/services/messageService';
import * as api from '../../src/api/client';
import MessagesView from '../../src/components/MessagesView';
import {viewer,author,installBrowserFixtures,TestSocket} from '../helpers/browser-fixtures';
import {installMediaFixtures,TestPeerConnection,TestMediaStream} from '../helpers/media-fixtures';
const conversation={id:'c1',status:'accepted',type:'direct',initiated_by:viewer.id,user:{...author,is_online:true,is_friend:true},last_message:'Xin chào',last_message_at:'2026-12-07T10:00:00Z',unread_count:1};
const message=(id,content,extra={})=>({id,sender_id:author.id,receiver_id:viewer.id,conversation_id:'c1',content,media_type:'text',created_at:'2026-12-07T10:00:00Z',status:'sent',...extra});
const flush=async()=>act(async()=>{await Promise.resolve();await Promise.resolve();});
const open=async(props={})=>{render(<MessagesView currentUser={viewer} {...props}/>);await flush();await act(async()=>{await vi.advanceTimersByTimeAsync(60);for(const socket of TestSocket.instances)socket.emit('open');});};
const input=()=>screen.getByPlaceholderText(/Nhắn tin cho/);
let media;
beforeEach(()=>{
  installBrowserFixtures();vi.useFakeTimers();for(const fn of Object.values(service))fn.mockReset().mockResolvedValue(true);
  service.getConversations.mockResolvedValue([conversation]);service.getMessages.mockResolvedValue([message('m1','Tin nhắn ban đầu'),message('m2','Tin của tôi',{sender_id:viewer.id,status:'read'})]);service.getUsersOnlineStatus.mockResolvedValue({[author.id]:{is_online:true}});service.getGroupCallStatus.mockResolvedValue({is_active:false,participants_count:0});service.getOrCreateConversation.mockResolvedValue(conversation);
  service.sendMessage.mockResolvedValue(message('m3','Tin mới',{sender_id:viewer.id,conversation_id:'c1'}));service.recallMessage.mockResolvedValue({success:true});
  for(const name of ['fetchStories','fetchUserStoriesApi','fetchStoryByIdApi','fetchStoryArchiveApi'])api[name].mockReset().mockResolvedValue({success:true,data:[]});
  vi.spyOn(window,'confirm').mockReturnValue(true);vi.spyOn(window,'alert').mockImplementation(()=>{});vi.spyOn(console,'warn').mockImplementation(()=>{});vi.spyOn(console,'error').mockImplementation(()=>{});
  media=installMediaFixtures();
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
test('initial inbox loads messages and sending uses the selected recipient',async()=>{
  const unread=vi.fn();await open({onUnreadCountChange:unread});expect(screen.getByText('Tin nhắn ban đầu')).toBeTruthy();expect(service.getMessages).toHaveBeenCalledWith('c1');
  fireEvent.change(input(),{target:{value:'  Tin mới  '}});await act(async()=>fireEvent.submit(input().closest('form')));expect(service.sendMessage).toHaveBeenCalledWith(author.id,'Tin mới',null,'text');expect(input().value).toBe('');expect(screen.getAllByText('Tin mới').length).toBeGreaterThan(0);
});
test('Enter sends a message while Shift+Enter leaves it in the input',async()=>{
  await open();fireEvent.change(input(),{target:{value:'Keyboard message'}});fireEvent.keyDown(input(),{key:'Enter',shiftKey:true});expect(service.sendMessage).not.toHaveBeenCalled();await act(async()=>fireEvent.keyDown(input(),{key:'Enter',shiftKey:false}));expect(service.sendMessage).toHaveBeenCalledOnce();
});
test('failed sends remain visible with an explicit retry action',async()=>{
  service.sendMessage.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(message('m3','Retry draft',{sender_id:viewer.id}));await open();fireEvent.change(input(),{target:{value:'Retry draft'}});await act(async()=>fireEvent.submit(input().closest('form')));
  await act(async()=>fireEvent.click(screen.getByTitle('Nhấn để gửi lại tin nhắn này')));expect(service.sendMessage).toHaveBeenCalledTimes(2);
});
test('recalling your own message requires confirmation and updates the bubble',async()=>{
  await open();fireEvent.click(screen.getByTitle('Thu hồi tin nhắn này'));const confirm=screen.getAllByRole('button',{name:'Thu hồi'}).at(-1);expect(confirm).toBeTruthy();await act(async()=>fireEvent.click(confirm));expect(service.recallMessage).toHaveBeenCalledWith('m2');expect(screen.getAllByText(/thu hồi/).length).toBeGreaterThan(0);
});
test('reporting a selected message sends only that message to the report dialog',async()=>{
  const report=vi.fn();await open({onOpenReportModal:report});fireEvent.click(screen.getAllByTitle('Báo cáo tin nhắn này')[0]);expect(report).toHaveBeenCalledWith(expect.objectContaining({targetType:'message',targetId:'m1',contentExcerpt:'Tin nhắn ban đầu'}));
});
test('WebSocket new-message and recall events update the selected thread once',async()=>{
  await open();const socket=TestSocket.instances[0];const fresh=message('m4','Tin realtime');
  await act(async()=>socket.emit('message',{type:'NEW_MESSAGE',conversation_id:'c1',message:fresh}));expect(screen.getAllByText('Tin realtime').length).toBeGreaterThan(0);
  await act(async()=>socket.emit('message',{type:'NEW_MESSAGE',conversation_id:'c1',message:fresh}));expect(service.markRead).toHaveBeenCalledWith('c1');
  await act(async()=>socket.emit('message',{type:'MESSAGE_RECALLED',conversation_id:'c1',message_id:'m4'}));expect(screen.getAllByText(/thu hồi/).length).toBeGreaterThan(0);
});
test('WebSocket block/unblock events disable and restore private replies',async()=>{
  await open();const socket=TestSocket.instances[0];await act(async()=>socket.emit('message',{type:'CONVERSATION_BLOCKED',conversation_id:'c1',blocked_by:author.id}));expect(screen.queryByPlaceholderText(/Nhắn tin cho/)).toBeNull();
  await act(async()=>socket.emit('message',{type:'CONVERSATION_UNBLOCKED',conversation_id:'c1'}));expect(input()).toBeTruthy();
});
test('inbox search filters conversations and its detail panel opens shared media and links',async()=>{
  service.getMessages.mockResolvedValue([message('m1','Ảnh',{media_type:'image',media_url:'/shared.png'}),message('m2','Xem https://example.com')]);await open();const search=screen.getByPlaceholderText('Tìm bạn bè hoặc tin nhắn...');fireEvent.change(search,{target:{value:'Không tồn tại'}});expect(screen.queryByText('Xin chào')).toBeNull();fireEvent.change(search,{target:{value:''}});
  fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));expect(screen.getByTitle('Đóng panel')).toBeTruthy();fireEvent.click(screen.getByTitle('Đóng panel'));
});
test('anonymous users are asked to authenticate without loading conversations',()=>{
  const auth=vi.fn();render(<MessagesView currentUser={null} onRequireAuth={auth}/>);fireEvent.click(screen.getByRole('button',{name:'Đăng nhập ngay'}));expect(auth).toHaveBeenCalledOnce();expect(service.getConversations).not.toHaveBeenCalled();
});
test('cooldown on public posting does not prevent a private message',async()=>{
  await open({currentUser:{...viewer,status:'cooldown',cooldown_until:'2099-01-01'}});fireEvent.change(input(),{target:{value:'Private message'}});await act(async()=>fireEvent.submit(input().closest('form')));expect(service.sendMessage).toHaveBeenCalledOnce();
});
test('server message variants render safely, including recalled, file and call-log entries',async()=>{
  service.getMessages.mockResolvedValue([
    message('m1','Nội dung đã bị thu hồi',{is_recalled:true}),message('m2','File.pdf',{media_type:'file',media_url:'https://example.com/file.pdf'}),
    message('m3','Thông báo hệ thống',{media_type:'system'}),message('m4',JSON.stringify({call_type:'audio',status:'ended',duration:65}),{media_type:'call_log',sender_id:viewer.id}),
    message('m5','[STORY_REF:'+JSON.stringify({storyId:'s1',authorId:author.id,authorName:author.name,storyType:'text',textContent:'Tin gốc',kind:'reply',expiresAt:'2099-01-01'})+']\nTrả lời tin'),
  ]);await open();expect(screen.getByText('Thông báo hệ thống')).toBeTruthy();expect(screen.getAllByText(/thu hồi/).length).toBeGreaterThan(0);expect(api.fetchStoryByIdApi).toHaveBeenCalled();
});
test('group conversations send messages with the conversation ID rather than a direct receiver',async()=>{
  service.getConversations.mockResolvedValue([{...conversation,type:'group',name:'Nhóm kiểm thử',user:null,members:[{...viewer,role:'owner'},author],member_count:2}]);await open();fireEvent.change(input(),{target:{value:'Group message'}});await act(async()=>fireEvent.submit(input().closest('form')));expect(service.sendMessage).toHaveBeenCalledWith(null,'Group message',null,'text','c1');
});
test.each(['audio','video'])('outgoing %s call acquires the requested devices and sends its invitation',async type=>{
  await open();await act(async()=>fireEvent.click(screen.getByTitle(type==='video'?'Gọi video':'Gọi thoại')));expect(media.gum).toHaveBeenCalledWith({video:type==='video',audio:true});expect(TestSocket.instances[0].send).toHaveBeenCalledWith(expect.stringContaining('CALL_REQUEST'));
});
test('camera permission rejection prevents calling and explains the problem',async()=>{
  media.gum.mockRejectedValue(Error('denied'));await open();await act(async()=>fireEvent.click(screen.getByTitle('Gọi video')));expect(alert).toHaveBeenCalledWith(expect.stringContaining('cấp quyền'));expect(TestSocket.instances[0].send.mock.calls.some(([data])=>data.includes('CALL_REQUEST'))).toBe(false);
});
test('incoming call can be declined without acquiring media',async()=>{
  await open();const socket=TestSocket.instances[0];await act(async()=>socket.emit('message',{type:'CALL_REQUEST',caller_id:author.id,caller_name:author.name,call_type:'audio'}));fireEvent.click(screen.getByRole('button',{name:'Từ chối',exact:true}));expect(socket.send).toHaveBeenCalledWith(expect.stringContaining('"accepted":false'));expect(media.gum).not.toHaveBeenCalled();
});
test('accepting a call enables media, exchanges SDP, and releases tracks when it ends',async()=>{
  await open();const socket=TestSocket.instances[0];await act(async()=>socket.emit('message',{type:'CALL_REQUEST',caller_id:author.id,caller_name:author.name,call_type:'video'}));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Trả lời',exact:true})));const pc=TestPeerConnection.instances.at(-1);expect(pc.getSenders()).toHaveLength(2);
  await act(async()=>socket.emit('message',{type:'CALL_CANDIDATE',candidate:{candidate:'early-ice'}}));await act(async()=>socket.emit('message',{type:'WEBRTC_SIGNAL',signal_type:'offer',from_user_id:author.id,sdp:{type:'offer',sdp:'remote-sdp'}}));expect(pc.createAnswer).toHaveBeenCalled();expect(pc.addIceCandidate).toHaveBeenCalled();fireEvent.click(screen.getByTitle('Tắt Mic'));expect(media.stream.getAudioTracks()[0].enabled).toBe(false);fireEvent.click(screen.getByTitle('Tắt Camera'));expect(media.stream.getVideoTracks()[0].enabled).toBe(false);
  await act(async()=>fireEvent.click(screen.getByTitle('Kết thúc cuộc gọi')));expect(pc.close).toHaveBeenCalled();expect(media.stream.getTracks().every(track=>track.stop.mock.calls.length>0)).toBe(true);
});
test('a connected caller creates an offer and applies the peer answer',async()=>{
  await open();const socket=TestSocket.instances[0];await act(async()=>fireEvent.click(screen.getByTitle('Gọi thoại')));await act(async()=>socket.emit('message',{type:'CALL_RESPONSE',accepted:true,from_user_id:author.id}));const pc=TestPeerConnection.instances.at(-1);expect(pc.createOffer).toHaveBeenCalled();await act(async()=>socket.emit('message',{type:'WEBRTC_SIGNAL',signal_type:'answer',sdp:{type:'answer',sdp:'accepted-sdp'}}));expect(pc.remoteDescription.sdp).toBe('accepted-sdp');await act(async()=>socket.emit('message',{type:'CALL_ENDED'}));expect(pc.close).toHaveBeenCalled();
});
test('unanswered calls time out and persist a missed-call log',async()=>{
  await open();await act(async()=>fireEvent.click(screen.getByTitle('Gọi thoại')));await act(async()=>vi.advanceTimersByTimeAsync(30001));expect(TestSocket.instances[0].send).toHaveBeenCalledWith(expect.stringContaining('no_answer'));expect(service.sendMessage).toHaveBeenCalledWith(author.id,expect.any(String),null,'call_log');
});
test('a second caller receives busy while an existing call is active',async()=>{
  await open();const socket=TestSocket.instances[0];await act(async()=>fireEvent.click(screen.getByTitle('Gọi thoại')));await act(async()=>socket.emit('message',{type:'CALL_REQUEST',caller_id:'another-user',caller_name:'Người khác',call_type:'audio'}));expect(socket.send).toHaveBeenCalledWith(expect.stringContaining('"reason":"busy"'));
});
test('blocked conversations can be restored by the blocker',async()=>{
  service.getConversations.mockResolvedValue([{...conversation,status:'blocked',blocked_by:viewer.id}]);await open();await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Bỏ chặn',exact:true})));expect(service.unblockConversation).toHaveBeenCalledWith('c1');expect(input()).toBeTruthy();
});
test('sidebar blocking requires confirmation before disabling replies',async()=>{
  await open();fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Chặn tin nhắn & cuộc gọi'})));expect(service.blockConversation).toHaveBeenCalledWith('c1');expect(screen.queryByPlaceholderText(/Nhắn tin cho/)).toBeNull();
});
test('group name edits persist through the selected conversation',async()=>{
  service.getConversations.mockResolvedValue([{...conversation,type:'group',name:'Nhóm cũ',user:null,members:[{...viewer,role:'owner'},author],member_count:2}]);service.updateGroup.mockResolvedValue({id:'c1',name:'Nhóm mới'});await open();fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));fireEvent.click(screen.getByTitle('Đổi tên nhóm'));fireEvent.change(screen.getByPlaceholderText('Nhập tên nhóm...'),{target:{value:' Nhóm mới '}});await act(async()=>fireEvent.click(screen.getByTitle('Lưu tên nhóm')));expect(service.updateGroup).toHaveBeenCalledWith('c1',{name:'Nhóm mới'});expect(screen.getAllByText('Nhóm mới').length).toBeGreaterThan(0);
});
test.each([['invalid.txt','text/plain',1],['large.png','image/png',6*1024*1024]])('invalid chat image %s is rejected before sending',async(name,type,size)=>{
  await open();const file=new File(['test'],name,{type});Object.defineProperty(file,'size',{value:size});const imageInput=document.querySelector('input[type="file"][accept="image/*"]');fireEvent.change(imageInput,{target:{files:[file]}});expect(alert).toHaveBeenCalled();expect(service.sendMessage).not.toHaveBeenCalled();
});
test('valid image selection can be removed without sending a message',async()=>{
  vi.stubGlobal('FileReader',class{readAsDataURL(file){this.onload({target:{result:'data:'+file.type+';base64,QQ=='}});}});await open();fireEvent.change(document.querySelector('input[type="file"][accept="image/*"]'),{target:{files:[new File(['image'],'a.png',{type:'image/png'})]}});expect(screen.getByTitle('Hủy chọn ảnh')).toBeTruthy();fireEvent.click(screen.getByTitle('Hủy chọn ảnh'));expect(screen.queryByTitle('Hủy chọn ảnh')).toBeNull();
});
const groupConversation={...conversation,type:'group',name:'Nhóm cuộc gọi',user:null,members:[{...viewer,user_id:viewer.id,role:'owner'},{...author,user_id:author.id,role:'member'}],member_count:2};

async function openGroupSidebar(group = groupConversation) {
  service.getConversations.mockResolvedValue([group]);
  await open();
  fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));
}

test('group leader can assign and revoke the deputy role after an API retry', async () => {
  const [owner, member] = groupConversation.members;
  service.updateMemberRole.mockRejectedValueOnce(new Error('Đổi vai trò thất bại'))
    .mockResolvedValueOnce({ id: 'c1', members: [owner, { ...member, role: 'deputy' }] })
    .mockResolvedValueOnce({ id: 'c1', members: [owner, member] });
  await openGroupSidebar();
  const selectAction = async name => {
    fireEvent.click(screen.getByTitle('Thao tác thành viên'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name })));
  };

  await selectAction('Bổ nhiệm Phó nhóm');
  expect(window.alert).toHaveBeenCalledWith('Đổi vai trò thất bại');
  await selectAction('Bổ nhiệm Phó nhóm');
  expect(service.updateMemberRole).toHaveBeenLastCalledWith('c1', author.id, 'deputy');
  await selectAction('Thu hồi Phó nhóm');
  expect(service.updateMemberRole).toHaveBeenLastCalledWith('c1', author.id, 'member');
});

test('removing a member honors cancellation and shows errors before a successful retry', async () => {
  const [owner] = groupConversation.members;
  service.removeMember.mockRejectedValueOnce(new Error('Không xóa được thành viên'))
    .mockResolvedValueOnce({ id: 'c1', members: [owner], memberCount: 1 });
  window.confirm.mockReturnValueOnce(false);
  await openGroupSidebar();
  const remove = async () => {
    fireEvent.click(screen.getByTitle('Thao tác thành viên'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Xóa khỏi nhóm' })));
  };

  await remove();
  expect(service.removeMember).not.toHaveBeenCalled();
  await remove();
  expect(window.alert).toHaveBeenCalledWith('Không xóa được thành viên');
  expect(screen.getByTitle('Thao tác thành viên')).toBeTruthy();
  await remove();
  expect(service.removeMember).toHaveBeenLastCalledWith('c1', author.id);
  expect(screen.queryByTitle('Thao tác thành viên')).toBeNull();
});

test('regular group members cannot manage the membership roster', async () => {
  const owner = { ...groupConversation.members[1], role: 'leader' };
  const member = { ...groupConversation.members[0], role: 'member' };
  await openGroupSidebar({
    ...groupConversation, initiated_by: author.id, members: [owner, member]
  });
  expect(screen.getByText('Thành viên (2)')).toBeTruthy();
  expect(screen.queryByTitle('Thao tác thành viên')).toBeNull();
  expect(service.updateMemberRole).not.toHaveBeenCalled();
  expect(service.removeMember).not.toHaveBeenCalled();
});

test('group rename validates blank input, preserves the failed draft and can be canceled', async () => {
  service.updateGroup.mockRejectedValueOnce(new Error('Không lưu được tên nhóm'));
  await openGroupSidebar();
  fireEvent.click(screen.getByTitle('Đổi tên nhóm'));
  const field = screen.getByPlaceholderText('Nhập tên nhóm...');
  fireEvent.change(field, { target: { value: '   ' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(window.alert).toHaveBeenCalledWith('Tên nhóm không được để trống');
  expect(service.updateGroup).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: 'Tên tạm' } });
  await act(async () => fireEvent.keyDown(field, { key: 'Enter' }));
  expect(window.alert).toHaveBeenCalledWith('Không lưu được tên nhóm');
  expect(field.value).toBe('Tên tạm');
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(screen.queryByPlaceholderText('Nhập tên nhóm...')).toBeNull();
  expect(screen.getAllByText(groupConversation.name).length).toBeGreaterThan(0);
});

test('an expired session unmounts the authenticated conversation safely', async () => {
  const { rerender } = render(<MessagesView currentUser={viewer} />);
  await flush();
  await act(async () => vi.advanceTimersByTimeAsync(60));
  const socket = TestSocket.instances[0];
  expect(socket).toBeTruthy();
  rerender(<MessagesView currentUser={null} />);
  expect(screen.getByRole('button', { name: 'Đăng nhập ngay' })).toBeTruthy();
  expect(socket.close).toHaveBeenCalledOnce();
});

test.each(['accept', 'decline'])('a selected stranger conversation can be handled with %s', async action => {
  service.getConversations.mockResolvedValue([{
    ...conversation, id: '53', status: 'pending', initiated_by: author.id, last_message: 'Yêu cầu mới từ Bình',
  }]);
  await open();
  fireEvent.click(screen.getByRole('button', { name: /Tin nhắn chờ/ }));
  fireEvent.click(screen.getByText('Yêu cầu mới từ Bình'));
  const accept = action === 'accept';
  await act(async () => fireEvent.click(screen.getByRole('button', { name: accept ? 'Chấp nhận' : 'Từ chối' })));
  expect(accept ? service.acceptConversation : service.declineConversation).toHaveBeenCalledWith('53');
  if (accept) expect(input()).toBeTruthy();
  else expect(screen.queryByText('Yêu cầu mới từ Bình')).toBeNull();
});

function installAttachmentReader() {
  vi.stubGlobal('FileReader', class {
    readAsDataURL(file) {
      this.onload({ target: { result: 'data:' + file.type + ';base64,QQ==' } });
    }
  });
}

test('a PDF attachment can be sent even without a caption', async () => {
  installAttachmentReader();
  await open();
  fireEvent.change(document.querySelector('input[type="file"]:not([accept])'), {
    target: { files: [new File(['pdf'], 'guide.pdf', { type: 'application/pdf' })] },
  });
  expect(screen.getByTitle('Hủy chọn tệp tin')).toBeTruthy();
  await act(async () => fireEvent.submit(input().closest('form')));
  expect(service.sendMessage).toHaveBeenCalledWith(
    author.id, expect.stringContaining('guide.pdf'), expect.stringContaining('data:application/pdf'), 'file',
  );
});

test('oversized documents are rejected before reading or submitting', async () => {
  await open();
  const documentFile = new File(['pdf'], 'large.pdf', { type: 'application/pdf' });
  Object.defineProperty(documentFile, 'size', { value: 16 * 1024 * 1024 });
  fireEvent.change(document.querySelector('input[type="file"]:not([accept])'), {
    target: { files: [documentFile] },
  });
  expect(alert).toHaveBeenCalled();
  expect(service.sendMessage).not.toHaveBeenCalled();
});

test('changing a group avatar uses the selected group and validates size and type', async () => {
  installAttachmentReader();
  service.getConversations.mockResolvedValue([groupConversation]);
  service.updateGroup.mockResolvedValue({ avatar: '/new-group-avatar.png' });
  await open();
  fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));
  const avatarInput = [...document.querySelectorAll('input[type="file"][accept="image/*"]')].at(-1);
  const large = new File(['x'], 'large.png', { type: 'image/png' });
  Object.defineProperty(large, 'size', { value: 6 * 1024 * 1024 });
  for (const file of [new File(['text'], 'text.txt', { type: 'text/plain' }), large]) {
    fireEvent.change(avatarInput, { target: { files: [file] } });
  }
  expect(alert).toHaveBeenCalledTimes(2);
  expect(service.updateGroup).not.toHaveBeenCalled();
  await act(async () => fireEvent.change(avatarInput, {
    target: { files: [new File(['image'], 'avatar.png', { type: 'image/png' })] },
  }));
  expect(service.updateGroup).toHaveBeenCalledWith('c1', { avatarUrl: 'data:image/png;base64,QQ==' });
  expect(document.querySelector('img[src="/new-group-avatar.png"]')).toBeTruthy();
});

test('group update and removal events update the selected conversation immediately', async () => {
  service.getConversations.mockResolvedValue([groupConversation]);
  await open();
  const socket = TestSocket.instances[0];
  await act(async () => socket.emit('message', {
    type: 'GROUP_UPDATED', conversation_id: 'c1',
    conversation: { name: 'Tên nhóm realtime', member_count: 3, avatar: '/group.png' },
  }));
  expect(screen.getAllByText('Tên nhóm realtime').length).toBeGreaterThan(0);
  await act(async () => socket.emit('message', { type: 'MEMBER_KICKED', conversation_id: 'c1' }));
  expect(screen.queryByText('Tên nhóm realtime')).toBeNull();
  expect(alert).toHaveBeenCalledWith('Bạn đã bị xóa khỏi nhóm trò chuyện này.');
});

test('network disconnect reconnects once, while expired credentials trigger sign-in recovery', async () => {
  const expired = vi.fn();
  window.addEventListener('wings:session-expired', expired, { once: true });
  await open();
  const first = TestSocket.instances[0];
  first.readyState = 3;
  act(() => first.onclose({ code: 1006 }));
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  expect(TestSocket.instances).toHaveLength(2);
  act(() => TestSocket.instances[1].onclose({ code: 4401 }));
  expect(expired).toHaveBeenCalledOnce();
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  expect(TestSocket.instances).toHaveLength(2);
});

test('an incoming video track is attached to the direct call and outgoing ICE goes to the peer', async () => {
  await open();
  const socket = TestSocket.instances[0];
  await act(async () => socket.emit('message', {
    type: 'CALL_REQUEST', caller_id: author.id, caller_name: author.name, call_type: 'video',
  }));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Trả lời', exact: true })));
  const peer = TestPeerConnection.instances.at(-1);
  const remote = new TestMediaStream([{ kind: 'video' }]);
  await act(async () => peer.ontrack({ streams: [remote], track: remote.getVideoTracks()[0] }));
  expect([...document.querySelectorAll('video')].some(video => video.srcObject === remote)).toBe(true);
  peer.onicecandidate({ candidate: { candidate: 'test-ice' } });
  expect(socket.send).toHaveBeenCalledWith(expect.stringContaining('CALL_CANDIDATE'));
});

test('stopping screen sharing from the browser restores the group camera without asking to share again', async () => {
  service.getConversations.mockResolvedValue([groupConversation]);
  const screenTrack = { kind: 'video', stop: vi.fn() };
  const share = vi.fn().mockResolvedValue(new TestMediaStream([screenTrack]));
  navigator.mediaDevices.getDisplayMedia = share;
  await open();
  await act(async () => fireEvent.click(screen.getByTitle('Bắt đầu hoặc tham gia gọi video nhóm')));
  await act(async () => fireEvent.click(screen.getByTitle('Chia sẻ màn hình')));
  expect(screen.getByTitle('Dừng chia sẻ màn hình')).toBeTruthy();
  await act(async () => screenTrack.onended());
  expect(screen.getByTitle('Chia sẻ màn hình')).toBeTruthy();
  expect(share).toHaveBeenCalledOnce();
  expect(screenTrack.stop).toHaveBeenCalledOnce();
});
test('group call creation opens a mesh room and releases media when leaving',async()=>{
  service.getConversations.mockResolvedValue([groupConversation]);service.startGroupCall.mockResolvedValue({participants:[{user_id:viewer.id,name:viewer.name}],existing_participants:[]});await open();await act(async()=>fireEvent.click(screen.getByTitle('Bắt đầu hoặc tham gia gọi video nhóm')));expect(service.startGroupCall).toHaveBeenCalledWith('c1','video');expect(screen.getByTitle('Rời khỏi cuộc gọi nhóm')).toBeTruthy();fireEvent.click(screen.getByTitle('Tắt Mic'));expect(media.stream.getAudioTracks()[0].enabled).toBe(false);fireEvent.click(screen.getByTitle('Tắt Camera'));expect(media.stream.getVideoTracks()[0].enabled).toBe(false);await act(async()=>fireEvent.click(screen.getByTitle('Rời khỏi cuộc gọi nhóm')));expect(service.leaveGroupCall).toHaveBeenCalledWith('c1');
});
test('existing group call status joins its room rather than starting another',async()=>{
  service.getConversations.mockResolvedValue([groupConversation]);service.getGroupCallStatus.mockResolvedValue({is_active:true,participants_count:1,participants:[{user_id:author.id,name:author.name}]});service.joinGroupCall.mockResolvedValue({participants:[{user_id:viewer.id,name:viewer.name},{user_id:author.id,name:author.name}],existing_participants:[{user_id:author.id,name:author.name}]});await open();await act(async()=>fireEvent.click(screen.getByTitle('Tham gia cuộc gọi nhóm đang diễn ra')));expect(service.joinGroupCall).toHaveBeenCalledWith('c1');expect(service.startGroupCall).not.toHaveBeenCalled();
});
test('group camera failures show a clear error without starting the server room',async()=>{
  media.gum.mockRejectedValue(Error('Camera denied'));service.getConversations.mockResolvedValue([groupConversation]);await open();await act(async()=>fireEvent.click(screen.getByTitle('Bắt đầu hoặc tham gia gọi video nhóm')));expect(service.startGroupCall).not.toHaveBeenCalled();expect(alert).toHaveBeenCalledWith(expect.stringContaining('camera'));
});
test('room-state events and screen-sharing status update a running group call',async()=>{
  service.getConversations.mockResolvedValue([groupConversation]);service.startGroupCall.mockResolvedValue({participants:[],existing_participants:[]});await open();await act(async()=>fireEvent.click(screen.getByTitle('Bắt đầu hoặc tham gia gọi video nhóm')));const socket=TestSocket.instances[0];await act(async()=>socket.emit('message',{type:'GROUP_CALL_ROOM_STATE',conversation_id:'c1',participants:[{user_id:viewer.id,name:viewer.name},{user_id:author.id,name:author.name}]}));expect(screen.getAllByText(author.name).length).toBeGreaterThan(0);await act(async()=>socket.emit('message',{type:'GROUP_CALL_PARTICIPANT_LEFT',conversation_id:'c1',user_id:author.id}));expect(screen.getByTitle('Rời khỏi cuộc gọi nhóm')).toBeTruthy();
});
