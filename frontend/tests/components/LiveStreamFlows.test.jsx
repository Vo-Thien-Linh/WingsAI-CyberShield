// @vitest-environment jsdom
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
vi.mock('../../src/services/livestreamService',()=>({livestreamService:{getComments:vi.fn(),getStreamDetail:vi.fn(),postComment:vi.fn()}}));
vi.mock('../../src/utils/faceFilterLogic',async original=>({...await original(),preloadFaceFilterAi:vi.fn(),FaceFilterManager:class{async init(stream){this.stream=stream;}setFilter(){}getFilteredStream(){return this.stream;}destroy(){}}}));
import {livestreamService as service} from '../../src/services/livestreamService';
import CreateLiveStreamModal from '../../src/components/CreateLiveStreamModal';
import LiveStreamModal from '../../src/components/LiveStreamModal';
import {viewer,author,installBrowserFixtures,TestSocket} from '../helpers/browser-fixtures';
import {installMediaFixtures,TestPeerConnection,TestMediaStream} from '../helpers/media-fixtures';
const session={id:'l1',title:'Live kiểm thử',streamer_id:author.id,streamer_name:author.name,status:'LIVE',viewer_count:2};
const flush=async()=>act(async()=>{for(let i=0;i<6;i++)await Promise.resolve();});
let media;
const open=async(props={})=>{render(<LiveStreamModal isOpen session={session} currentUser={viewer} {...props}/>);await flush();await act(async()=>{for(const socket of TestSocket.instances)socket.emit('open');});};
const emit=async data=>{await act(async()=>TestSocket.instances.at(-1).emit('message',data));await flush();};
beforeEach(()=>{installBrowserFixtures();vi.useFakeTimers();media=installMediaFixtures();service.getComments.mockReset().mockResolvedValue([]);service.getStreamDetail.mockReset().mockResolvedValue(session);service.postComment.mockReset().mockResolvedValue({id:'c1',content:'REST comment',user_name:viewer.name});vi.spyOn(console,'warn').mockImplementation(()=>{});vi.spyOn(console,'error').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();delete window.__wings_active_broadcast_stream;});
test('create live validates title length before transferring the camera stream',async()=>{const create=vi.fn().mockResolvedValue(),close=vi.fn();render(<CreateLiveStreamModal isOpen onCreateStream={create} onClose={close}/>);await flush();const title=document.getElementById('input-livestream-title');fireEvent.change(title,{target:{value:'ab'}});await act(async()=>fireEvent.submit(title.closest('form')));expect(create).not.toHaveBeenCalled();expect(screen.getByText(/ít nhất 3 ký tự/)).toBeTruthy();fireEvent.change(title,{target:{value:' Live mới '}});fireEvent.change(document.getElementById('input-livestream-desc'),{target:{value:' Mô tả '}});fireEvent.change(document.getElementById('select-livestream-category'),{target:{value:'Học tập'}});await act(async()=>fireEvent.submit(title.closest('form')));expect(create).toHaveBeenCalledWith({title:'Live mới',description:'Mô tả',category:'Học tập'},media.stream);expect(close).toHaveBeenCalledOnce();});
test('create live surfaces server failure without discarding the title',async()=>{render(<CreateLiveStreamModal isOpen onCreateStream={vi.fn().mockRejectedValue(new Error('Tạo live lỗi'))} onClose={vi.fn()}/>);await flush();const title=document.getElementById('input-livestream-title');fireEvent.change(title,{target:{value:'Live mới'}});await act(async()=>fireEvent.submit(title.closest('form')));expect(screen.getByText('Tạo live lỗi')).toBeTruthy();expect(title.value).toBe('Live mới');});
test.each([1,2])('camera fallback after %s denied requests still offers a preview',async count=>{for(let i=0;i<count;i++)media.gum.mockRejectedValueOnce(new Error('Permission denied'));render(<CreateLiveStreamModal isOpen onClose={vi.fn()}/>);await flush();expect(media.gum).toHaveBeenCalledTimes(count===1?2:2);if(count===2){await act(async()=>vi.advanceTimersByTimeAsync(40));expect(media.context.fillRect).toHaveBeenCalled();}expect(document.querySelector('video').srcObject).toBeTruthy();});
test('closed create-live modal does not acquire a camera',()=>{render(<CreateLiveStreamModal isOpen={false}/>);expect(media.gum).not.toHaveBeenCalled();});
test('viewer loads chat history and requests a broadcast over WebSocket',async()=>{service.getComments.mockResolvedValue([{id:'old',content:'Lịch sử chat',user_name:author.name}]);await open();expect(screen.getByText('Lịch sử chat')).toBeTruthy();await act(async()=>vi.advanceTimersByTimeAsync(210));expect(TestSocket.instances.at(-1).send).toHaveBeenCalledWith(expect.stringContaining('STREAM_REQUEST'));});
test('live comments travel through WebSocket with the authenticated display name',async()=>{await open();const input=screen.getByPlaceholderText('Gửi bình luận văn minh...');fireEvent.change(input,{target:{value:' Xin chào live '}});await act(async()=>fireEvent.submit(input.closest('form')));expect(TestSocket.instances.at(-1).send).toHaveBeenCalledWith(JSON.stringify({type:'LIVE_CHAT',content:'Xin chào live',user_name:viewer.full_name}));expect(input.value).toBe('');});
test('disconnected chat falls back to the REST endpoint',async()=>{await open();TestSocket.instances.at(-1).readyState=3;const input=screen.getByPlaceholderText('Gửi bình luận văn minh...');fireEvent.change(input,{target:{value:'REST comment'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(service.postComment).toHaveBeenCalledWith('l1','REST comment');expect(screen.getByText('REST comment')).toBeTruthy();});
test('REST moderation errors remain visible for five seconds',async()=>{service.postComment.mockRejectedValue(new Error('Bình luận không an toàn'));await open();TestSocket.instances.at(-1).readyState=3;const input=screen.getByPlaceholderText('Gửi bình luận văn minh...');fireEvent.change(input,{target:{value:'Nội dung'}});await act(async()=>fireEvent.submit(input.closest('form')));expect(screen.getByText('Bình luận không an toàn')).toBeTruthy();await act(async()=>vi.advanceTimersByTimeAsync(5001));expect(screen.queryByText('Bình luận không an toàn')).toBeNull();});
test('new chat and moderation events update the visible conversation',async()=>{await open();await emit({type:'NEW_LIVE_COMMENT',id:'c2',content:'Bình luận realtime',user_name:author.name});expect(screen.getByText('Bình luận realtime')).toBeTruthy();await emit({type:'CHAT_MODERATION_ALERT',message:'Đã ẩn do vi phạm'});expect(screen.getByText('Đã ẩn do vi phạm')).toBeTruthy();await emit({type:'FLOATING_REACTION',reaction:'🔥'});expect(screen.getAllByText('🔥').length).toBeGreaterThan(0);});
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
