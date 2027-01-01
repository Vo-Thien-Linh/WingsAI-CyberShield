// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/services/livestreamService',()=>({livestreamService:{getComments:vi.fn(),getStreamDetail:vi.fn(),postComment:vi.fn()}}));
vi.mock('../../src/utils/faceFilterLogic',async original=>({...await original(),preloadFaceFilterAi:vi.fn(),FaceFilterManager:class{async init(stream){this.stream=stream;}setFilter(){}getFilteredStream(){return this.stream;}destroy(){}}}));
import {livestreamService as service} from '../../src/services/livestreamService';
import CreateLiveStreamModal from '../../src/components/CreateLiveStreamModal';
import LiveStreamModal from '../../src/components/LiveStreamModal';
import {viewer,author,installBrowserFixtures,TestSocket} from '../helpers/browser-fixtures';
import {installMediaFixtures,TestPeerConnection,TestMediaStream,makeStream} from '../helpers/media-fixtures';
const session={id:'l1',title:'Live kiểm thử',streamer_id:author.id,streamer_name:author.name,status:'LIVE',viewer_count:2};
const flush=async()=>act(async()=>{for(let i=0;i<6;i++)await Promise.resolve();});
let media;
const open=async(props={})=>{render(<LiveStreamModal isOpen session={session} currentUser={viewer} {...props}/>);await flush();await act(async()=>{for(const socket of TestSocket.instances)socket.emit('open');});};
const emit=async data=>{await act(async()=>TestSocket.instances.at(-1).emit('message',data));await flush();};

test('remembers a muted microphone after reopening the broadcast and only acquires it on explicit unmute',async()=>{
  await open({mode:'broadcast',initialStream:media.stream});
  fireEvent.click(screen.getByTitle('Tắt micro'));
  expect(sessionStorage.getItem('wings:live-mic-off')).toBe('true');
  cleanup();
  const videoOnly=new TestMediaStream(media.stream.getVideoTracks());
  media.gum.mockReset().mockResolvedValueOnce(videoOnly);
  await open({mode:'broadcast'});
  expect(media.gum).toHaveBeenCalledTimes(1);
  expect(media.gum).toHaveBeenCalledWith(expect.objectContaining({audio:false}));
  expect(screen.getByTitle('Bật micro')).toBeTruthy();
  media.gum.mockResolvedValueOnce(new TestMediaStream(media.stream.getAudioTracks()));
  await act(async()=>fireEvent.click(screen.getByTitle('Bật micro')));
  expect(media.gum).toHaveBeenLastCalledWith({audio:true,video:false});
  expect(videoOnly.getAudioTracks()).toHaveLength(1);
  expect(sessionStorage.getItem('wings:live-mic-off')).toBe('false');
});

test('creation preview does not request microphone when muted and handles both devices off',async()=>{
  sessionStorage.setItem('wings:live-mic-off','true');
  const videoOnly=new TestMediaStream(media.stream.getVideoTracks());
  media.gum.mockResolvedValueOnce(videoOnly);
  render(<CreateLiveStreamModal isOpen onClose={vi.fn()} onCreateStream={vi.fn()}/>);
  await flush();
  expect(media.gum).toHaveBeenCalledWith(expect.objectContaining({audio:false}));
  expect(screen.getByRole('button',{name:'Bật micro'})).toBeTruthy();
  cleanup();
  sessionStorage.setItem('wings:live-camera-off','true');
  media.gum.mockClear();
  render(<CreateLiveStreamModal isOpen onClose={vi.fn()} onCreateStream={vi.fn()}/>);
  await flush();
  expect(media.gum).not.toHaveBeenCalled();
  expect(screen.getByRole('button',{name:'Bật camera'})).toBeTruthy();
  expect(screen.getByRole('button',{name:'Bật micro'})).toBeTruthy();
});

test('broadcast with both devices off requests neither until the host unmutes',async()=>{
  sessionStorage.setItem('wings:live-camera-off','true');
  sessionStorage.setItem('wings:live-mic-off','true');
  await open({mode:'broadcast'});
  expect(media.gum).not.toHaveBeenCalled();
  expect(screen.getByTitle('Bật camera')).toBeTruthy();
  expect(screen.getByTitle('Bật micro')).toBeTruthy();
  media.gum.mockResolvedValueOnce(new TestMediaStream(media.stream.getAudioTracks()));
  await act(async()=>fireEvent.click(screen.getByTitle('Bật micro')));
  expect(media.gum).toHaveBeenCalledWith({audio:true,video:false});
  expect(screen.getByTitle('Tắt micro')).toBeTruthy();
  expect(screen.getByTitle('Bật camera')).toBeTruthy();
});

test('keeps the camera off after reopening until the host explicitly enables it',async()=>{
  await open({mode:'broadcast',initialStream:media.stream});
  fireEvent.click(screen.getByTitle('Tắt camera'));
  expect(sessionStorage.getItem('wings:live-camera-off')).toBe('true');
  cleanup();
  media.gum.mockReset().mockResolvedValueOnce(new TestMediaStream(media.stream.getAudioTracks()));
  await open({mode:'broadcast'});
  expect(media.gum).toHaveBeenCalledTimes(1);
  expect(media.gum).toHaveBeenCalledWith({video:false,audio:true});
  expect(screen.getByTitle('Bật camera')).toBeTruthy();
  media.gum.mockResolvedValueOnce(makeStream());
  await act(async()=>fireEvent.click(screen.getByTitle('Bật camera')));
  expect(media.gum).toHaveBeenLastCalledWith(expect.objectContaining({audio:false}));
  expect(sessionStorage.getItem('wings:live-camera-off')).toBe('false');
});

test('does not open the camera in the creation preview when it was disabled',async()=>{
  sessionStorage.setItem('wings:live-camera-off','true');
  media.gum.mockResolvedValueOnce(new TestMediaStream(media.stream.getAudioTracks()));
  render(<CreateLiveStreamModal isOpen onCreateStream={vi.fn()} onClose={vi.fn()}/>);
  await flush();
  expect(media.gum).toHaveBeenCalledTimes(1);
  expect(media.gum).toHaveBeenCalledWith({video:false,audio:true});
  expect(screen.getByRole('button',{name:'Bật camera'})).toBeTruthy();
});
test('previews light/dark controls and transfers the selected camera and microphone states',async()=>{
  const create=vi.fn().mockResolvedValue();
  render(<CreateLiveStreamModal isOpen onCreateStream={create} onClose={vi.fn()}/>);await flush();
  fireEvent.click(screen.getByRole('button',{name:'Tắt camera'}));
  fireEvent.click(screen.getByRole('button',{name:'Tắt micro'}));
  expect(media.stream.getVideoTracks()[0].enabled).toBe(false);
  expect(media.stream.getAudioTracks()[0].enabled).toBe(false);
  expect(screen.getByText('Camera đang tắt')).toBeTruthy();
  const title=document.getElementById('input-livestream-title');
  fireEvent.change(title,{target:{value:'Buổi phát thử'}});
  await act(async()=>fireEvent.submit(title.closest('form')));
  expect(create).toHaveBeenCalledWith(expect.objectContaining({title:'Buổi phát thử'}),media.stream);
});
test('broadcast starts with the camera and microphone disabled by preview',async()=>{
  media.stream.getVideoTracks()[0].enabled=false;media.stream.getAudioTracks()[0].enabled=false;
  await open({mode:'broadcast',initialStream:media.stream});
  expect(screen.getByTitle('Bật camera')).toBeTruthy();
  expect(screen.getByTitle('Bật micro')).toBeTruthy();
  fireEvent.click(screen.getByTitle('Bật camera'));
  fireEvent.click(screen.getByTitle('Bật micro'));
  expect(media.stream.getVideoTracks()[0].enabled).toBe(true);
  expect(media.stream.getAudioTracks()[0].enabled).toBe(true);
});
test('can request the microphone in preview after camera-only fallback',async()=>{
  const cameraOnly=new TestMediaStream([media.stream.getVideoTracks()[0]]);
  const micOnly=new TestMediaStream([media.stream.getAudioTracks()[0]]);
  media.gum.mockRejectedValueOnce(new Error('Microphone unavailable')).mockResolvedValueOnce(cameraOnly).mockResolvedValueOnce(micOnly);
  vi.spyOn(console,'warn').mockImplementation(()=>{});
  render(<CreateLiveStreamModal isOpen onCreateStream={vi.fn()} onClose={vi.fn()}/>);await flush();
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Bật micro'})));
  expect(media.gum).toHaveBeenLastCalledWith({video:false,audio:true});
  expect(cameraOnly.getAudioTracks()[0]).toBe(media.stream.getAudioTracks()[0]);
  expect(screen.getByRole('button',{name:'Tắt micro'})).toBeTruthy();
});
test('rebinds and plays the local video when the camera is turned back on',async()=>{
  await open({mode:'broadcast',initialStream:media.stream});
  const video=document.querySelector('video');
  fireEvent.click(screen.getByTitle('Tắt camera'));
  expect(media.stream.getVideoTracks()[0].enabled).toBe(false);
  await act(async()=>fireEvent.click(screen.getByTitle('Bật camera')));
  expect(media.stream.getVideoTracks()[0].enabled).toBe(true);
  expect(video.srcObject).toBe(media.stream);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
});
test('recovers an ended camera track without replacing the microphone',async()=>{
  await open({mode:'broadcast',initialStream:media.stream});
  fireEvent.click(screen.getByTitle('Tắt camera'));
  media.stream.getVideoTracks()[0].readyState='ended';
  const replacement=makeStream();media.gum.mockResolvedValueOnce(replacement);
  await act(async()=>fireEvent.click(screen.getByTitle('Bật camera')));
  expect(media.gum).toHaveBeenCalledWith(expect.objectContaining({audio:false}));
  const restored=document.querySelector('video').srcObject;
  expect(restored.getVideoTracks()[0]).toBe(replacement.getVideoTracks()[0]);
  expect(restored.getAudioTracks()[0]).toBe(media.stream.getAudioTracks()[0]);
});
test('does not replay the sender reaction when the server echoes it',async()=>{
  await open();
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.75);
  try {
    fireEvent.click(screen.getAllByRole('button',{name:/Thả biểu tượng/})[0]);
    const layer=screen.getByTestId('live-floating-reactions');
    expect(layer.children.length).toBe(1);
    await emit({type:'FLOATING_REACTION',user_id:viewer.id,reaction:'❤️'});
    expect(layer.children.length).toBe(1);
    await act(async()=>vi.advanceTimersByTimeAsync(360));
    expect(layer.children.length).toBe(3);
    expect(layer.className).toContain('absolute');
    expect([...layer.children].every(child=>child.className.includes('animate-float-sway-'))).toBe(true);
  } finally {
    random.mockRestore();
  }
});

test('shows the detected label in a private chat moderation alert',async()=>{
  await open();
  await emit({type:'CHAT_MODERATION_ALERT',message:'Bình luận đã bị chặn',label:'Hate Speech'});
  expect(screen.getByRole('alert').textContent).toContain('Hate Speech');
  expect(screen.getByRole('alert').textContent).toContain('Bình luận đã bị chặn');
});
test('does not display a blocked REST comment and shows its label',async()=>{
  service.postComment.mockResolvedValue({is_blocked:true,content:'Bình luận bị chặn',moderation_label:'Toxic'});
  await open();TestSocket.instances.at(-1).readyState=3;
  const input=screen.getByPlaceholderText('Gửi bình luận văn minh...');
  fireEvent.change(input,{target:{value:'Bình luận bị chặn'}});
  await act(async()=>fireEvent.submit(input.closest('form')));
  expect(screen.getByRole('alert').textContent).toContain('Toxic');
  expect(screen.queryByText('Bình luận bị chặn')).toBeNull();
});
beforeEach(()=>{sessionStorage.clear();installBrowserFixtures();vi.useFakeTimers();media=installMediaFixtures();service.getComments.mockReset().mockResolvedValue([]);service.getStreamDetail.mockReset().mockResolvedValue(session);service.postComment.mockReset().mockResolvedValue({id:'c1',content:'REST comment',user_name:viewer.name});vi.spyOn(console,'warn').mockImplementation(()=>{});vi.spyOn(console,'error').mockImplementation(()=>{});});
afterEach(()=>{cleanup();sessionStorage.clear();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();delete window.__wings_active_broadcast_stream;});
test('create live validates title length before transferring the camera stream',async()=>{const create=vi.fn().mockResolvedValue(),close=vi.fn();render(<CreateLiveStreamModal isOpen onCreateStream={create} onClose={close}/>);await flush();const title=document.getElementById('input-livestream-title');fireEvent.change(title,{target:{value:'ab'}});await act(async()=>fireEvent.submit(title.closest('form')));expect(create).not.toHaveBeenCalled();expect(screen.getByText(/ít nhất 3 ký tự/)).toBeTruthy();fireEvent.change(title,{target:{value:' Live mới '}});fireEvent.change(document.getElementById('input-livestream-desc'),{target:{value:' Mô tả '}});fireEvent.change(document.getElementById('select-livestream-category'),{target:{value:'Học tập'}});await act(async()=>fireEvent.submit(title.closest('form')));expect(create).toHaveBeenCalledWith({title:'Live mới',description:'Mô tả',category:'Học tập'},media.stream);expect(close).toHaveBeenCalledOnce();});
test('create live surfaces server failure without discarding the title',async()=>{render(<CreateLiveStreamModal isOpen onCreateStream={vi.fn().mockRejectedValue(new Error('Tạo live lỗi'))} onClose={vi.fn()}/>);await flush();const title=document.getElementById('input-livestream-title');fireEvent.change(title,{target:{value:'Live mới'}});await act(async()=>fireEvent.submit(title.closest('form')));expect(screen.getByText('Tạo live lỗi')).toBeTruthy();expect(title.value).toBe('Live mới');});
test.each([1,2])('camera fallback after %s denied requests still offers a preview',async count=>{for(let i=0;i<count;i++)media.gum.mockRejectedValueOnce(new Error('Permission denied'));render(<CreateLiveStreamModal isOpen onClose={vi.fn()}/>);await flush();expect(media.gum).toHaveBeenCalledTimes(count===1?2:2);if(count===2){await act(async()=>vi.advanceTimersByTimeAsync(40));expect(media.context.fillRect).toHaveBeenCalled();}expect(document.querySelector('video').srcObject).toBeTruthy();});
test('closed create-live modal does not acquire a camera',()=>{render(<CreateLiveStreamModal isOpen={false}/>);expect(media.gum).not.toHaveBeenCalled();});
test('viewer loads chat history and requests a broadcast over WebSocket',async()=>{service.getComments.mockResolvedValue([{id:'old',content:'Lịch sử chat',user_name:author.name}]);await open();expect(screen.getByText('Lịch sử chat')).toBeTruthy();await act(async()=>vi.advanceTimersByTimeAsync(210));expect(TestSocket.instances.at(-1).send).toHaveBeenCalledWith(expect.stringContaining('STREAM_REQUEST'));});
test('live comments travel through WebSocket with the authenticated display name',async()=>{await open();const input=screen.getByPlaceholderText('Gửi bình luận văn minh...');fireEvent.change(input,{target:{value:' Xin chào live '}});await act(async()=>fireEvent.submit(input.closest('form')));expect(TestSocket.instances.at(-1).send).toHaveBeenCalledWith(JSON.stringify({type:'LIVE_CHAT',content:'Xin chào live',user_name:viewer.full_name}));expect(input.value).toBe('');});
test('disconnected chat falls back to the REST endpoint',async()=>{await open();TestSocket.instances.at(-1).readyState=3;const input=screen.getByPlaceholderText('Gửi bình luận văn minh...');fireEvent.change(input,{target:{value:'REST comment'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(service.postComment).toHaveBeenCalledWith('l1','REST comment');expect(screen.getByText('REST comment')).toBeTruthy();});
test('REST moderation errors remain visible for five seconds',async()=>{service.postComment.mockRejectedValue(new Error('Bình luận không an toàn'));await open();TestSocket.instances.at(-1).readyState=3;const input=screen.getByPlaceholderText('Gửi bình luận văn minh...');fireEvent.change(input,{target:{value:'Nội dung'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(screen.getByText('Bình luận không an toàn')).toBeTruthy();await act(async()=>vi.advanceTimersByTimeAsync(5001));expect(screen.queryByText('Bình luận không an toàn')).toBeNull();});
test('new chat and moderation events update the visible conversation',async()=>{await open();await emit({type:'NEW_LIVE_COMMENT',id:'c2',content:'Bình luận realtime',user_name:author.name});expect(screen.getByText('Bình luận realtime')).toBeTruthy();await emit({type:'CHAT_MODERATION_ALERT',message:'Đã ẩn do vi phạm'});expect(screen.getByText('Đã ẩn do vi phạm')).toBeTruthy();await emit({type:'FLOATING_REACTION',reaction:'🔥'});expect(screen.getByTestId('live-floating-reactions').children.length).toBeGreaterThan(0);});
test('stream end events disable chat and expose a leave action',async()=>{await open();await emit({type:'STREAM_ENDED',message:'Đã kết thúc phiên',streamer_name:author.name});expect(screen.getByPlaceholderText('Buổi phát trực tiếp đã kết thúc').disabled).toBe(true);expect(document.getElementById('btn-leave-ended-livestream')).toBeTruthy();});
test('termination events show the moderation reason',async()=>{await open();await emit({type:'STREAM_TERMINATED',reason:'Vi phạm kiểm thử'});expect(screen.getByText('Vi phạm kiểm thử')).toBeTruthy();});
test('polling discovers ended streams when no WebSocket event arrives',async()=>{service.getStreamDetail.mockResolvedValue({...session,status:'ENDED',ended_at:'2026-12-07T10:30:00Z'});await open();await act(async()=>vi.advanceTimersByTimeAsync(3100));expect(screen.getByPlaceholderText('Buổi phát trực tiếp đã kết thúc').disabled).toBe(true);});
test('viewer accepts an offer and returns an SDP answer',async()=>{await open();await emit({type:'STREAM_OFFER',from_user_id:author.id,offer:{type:'offer',sdp:'remote-sdp'}});const pc=TestPeerConnection.instances.at(-1);expect(pc.setRemoteDescription).toHaveBeenCalled();expect(pc.createAnswer).toHaveBeenCalled();expect(TestSocket.instances.at(-1).send).toHaveBeenCalledWith(expect.stringContaining('STREAM_ANSWER'));});
test('host creates an offer with bitrate limits and applies its answer',async()=>{await open({mode:'broadcast',initialStream:media.stream});await emit({type:'STREAM_REQUEST',from_user_id:author.id});const pc=TestPeerConnection.instances.at(-1);expect(pc.getSenders()).toHaveLength(2);expect(pc.localDescription.sdp).toContain('b=AS:1500');await emit({type:'STREAM_ANSWER',from_user_id:author.id,answer:{type:'answer',sdp:'viewer-sdp'}});expect(pc.remoteDescription.sdp).toBe('viewer-sdp');await emit({type:'STREAM_ICE_CANDIDATE',from_user_id:author.id,candidate:{candidate:'candidate-a'}});expect(pc.addIceCandidate).toHaveBeenCalled();});
test('host toggles local audio and video tracks without dropping the stream',async()=>{await open({mode:'broadcast',initialStream:media.stream});fireEvent.click(screen.getByTitle('Tắt micro'));expect(media.stream.getAudioTracks()[0].enabled).toBe(false);fireEvent.click(screen.getByTitle('Tắt camera'));expect(media.stream.getVideoTracks()[0].enabled).toBe(false);fireEvent.click(screen.getByTitle('Bật micro'));expect(media.stream.getAudioTracks()[0].enabled).toBe(true);});
test('host explicitly ends its session',async()=>{const end=vi.fn();await open({mode:'broadcast',initialStream:media.stream,onEndStream:end});await act(async()=>fireEvent.click(document.getElementById('btn-end-livestream')));expect(end).toHaveBeenCalledWith('l1');});
test('closed viewer never loads comments or connects a socket',()=>{render(<LiveStreamModal isOpen={false} session={session} currentUser={viewer}/>);expect(TestSocket.instances).toHaveLength(0);expect(service.getComments).not.toHaveBeenCalled();});

test('the real viewer renders remote tracks and ends the broadcast when the source track closes', async () => {
  await open();
  await emit({ type: 'STREAM_OFFER', from_user_id: author.id, offer: { type: 'offer', sdp: 'stream' } });
  const peer = TestPeerConnection.instances.at(-1);
  const track = { kind: 'video' };
  const receiver = { playoutDelayHint: 200, jitterBufferTarget: 200 };
  await act(async () => peer.ontrack({ track, receiver }));
  expect(receiver).toEqual({ playoutDelayHint: 0, jitterBufferTarget: 0 });
  expect([...document.querySelectorAll('video')].some(video => video.srcObject?.getTracks().includes(track))).toBe(true);
  peer.onicecandidate({ candidate: { candidate: 'viewer-ice' } });
  expect(TestSocket.instances.at(-1).send).toHaveBeenCalledWith(expect.stringContaining('viewer-ice'));
  service.getStreamDetail.mockResolvedValue({ ...session, status: 'ENDED', ended_at: '2026-12-07T10:30:00Z' });
  await act(async () => track.onended());
  await flush();
  expect(screen.getByPlaceholderText('Buổi phát trực tiếp đã kết thúc').disabled).toBe(true);
});

test('a streamer disconnect notification reloads the authoritative room status', async () => {
  await open();
  service.getStreamDetail.mockResolvedValue({ ...session, ended_at: '2026-12-07T10:30:00Z' });
  await emit({ type: 'STREAMER_DISCONNECTED' });
  expect(service.getStreamDetail).toHaveBeenCalledWith('l1');
  expect(screen.getByPlaceholderText('Buổi phát trực tiếp đã kết thúc')).toBeTruthy();
});

test('room membership and camera updates are reflected without leaving the broadcast', async () => {
  await open();
  await emit({ type: 'ROOM_STATUS', viewer_count: 27, active_user_ids: [author.id, viewer.id] });
  expect(screen.getAllByText(/27/).length).toBeGreaterThan(0);
  await emit({ type: 'STREAMER_STATUS', isVideoOff: true });
  expect(screen.getByPlaceholderText('Gửi bình luận văn minh...')).toBeTruthy();
  await emit({ type: 'ROOM_STATUS', viewer_count: 1, active_user_ids: [viewer.id] });
  expect(service.getStreamDetail).toHaveBeenCalledWith('l1');
});

test('broadcast without a microphone falls back to the camera without audio', async () => {
  const videoOnly = new TestMediaStream(media.stream.getVideoTracks());
  media.gum.mockRejectedValueOnce(Error('No microphone')).mockResolvedValueOnce(videoOnly);
  await open({ mode: 'broadcast' });
  expect(media.gum.mock.calls[1][0].audio).toBe(false);
  expect(videoOnly.getAudioTracks()).toHaveLength(0);
  expect([...document.querySelectorAll('video')].some(video => video.srcObject === videoOnly)).toBe(true);
});

test('broadcast with no camera can use a synthetic video track', async () => {
  media.gum.mockRejectedValue(Error('No camera'));
  await open({ mode: 'broadcast' });
  expect(media.gum).toHaveBeenCalledTimes(2);
  await act(async () => vi.advanceTimersByTimeAsync(40));
  expect(media.context.fillRect).toHaveBeenCalled();
  expect(document.querySelector('video').srcObject).toBeTruthy();
});

test('viewer retries receiving the stream after a manual reconnect action', async () => {
  await open();
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  const socket = TestSocket.instances.at(-1);
  socket.send.mockClear();
  const retry = screen.getByRole('button', { name: 'Làm mới kết nối video' });
  fireEvent.click(retry);
  expect(socket.send).toHaveBeenCalledWith(expect.stringContaining('STREAM_REQUEST'));
});

test('a viewer can send animated stickers and standard reactions', async () => {
  await open();
  const socket = TestSocket.instances.at(-1);
  fireEvent.click(document.getElementById('btn-reaction-❤️'));
  expect(socket.send).toHaveBeenCalledWith(expect.stringContaining('LIVE_REACTION'));
  fireEvent.click(screen.getByTitle('Gửi sticker tương tác'));
  fireEvent.click(screen.getByTitle('Vương miện'));
  expect(socket.send).toHaveBeenCalledWith(expect.stringContaining('👑'));
});
