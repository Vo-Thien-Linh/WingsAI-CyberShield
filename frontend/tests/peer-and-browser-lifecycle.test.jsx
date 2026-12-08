// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { MeshCallManager } from '../src/utils/meshCallManager';
import { playNotificationSound } from '../src/utils/soundUtil';
import { getCurrentLanguage, setAppLanguage, t, translateNotificationText, useTranslation } from '../src/utils/i18n';
import { installMediaFixtures, TestMediaStream } from './helpers/media-fixtures';

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.lang = '';
});

test('early ICE candidates are queued until a remote offer arrives', async () => {
  installMediaFixtures();
  const signal = vi.fn();
  const mesh = new MeshCallManager();
  mesh.init({ onSignal: signal });
  await mesh.handleSignal('peer-1', { candidate: { candidate: 'early' } });
  expect(mesh.getPeersCount()).toBe(0);
  await mesh.handleSignal('peer-1', { sdp: { type: 'offer', sdp: 'test' } });
  const peer = await mesh.createPeer('peer-1');
  expect(peer.addIceCandidate).toHaveBeenCalledWith(expect.objectContaining({ candidate: 'early' }));
  expect(signal).toHaveBeenCalledWith('peer-1', { sdp: expect.objectContaining({ type: 'answer' }) });
  await mesh.handleSignal('peer-1', { candidate: { candidate: 'late' } });
  expect(peer.addIceCandidate).toHaveBeenCalledWith(expect.objectContaining({ candidate: 'late' }));
  expect(mesh.pendingCandidates.has('peer-1')).toBe(false);
  mesh.destroy();
});

test('a failed candidate leaves the next candidate and answer usable', async () => {
  installMediaFixtures();
  const mesh = new MeshCallManager();
  mesh.init({});
  const peer = await mesh.createPeer('peer-1', true);
  for (const candidate of ['bad', 'good']) {
    await mesh.handleSignal('peer-1', { candidate: { candidate } });
  }
  peer.addIceCandidate.mockRejectedValueOnce(Error('Unsupported candidate'));
  await mesh.handleSignal('peer-1', { sdp: { type: 'answer', sdp: 'accepted' } });
  expect(peer.remoteDescription).toMatchObject({ type: 'answer' });
  expect(peer.addIceCandidate).toHaveBeenCalledTimes(2);
  expect(peer.addIceCandidate).toHaveBeenLastCalledWith(expect.objectContaining({ candidate: 'good' }));
  expect(mesh.pendingCandidates.size).toBe(0);
  mesh.destroy();
});

test('peer tracks, screen share changes and connection loss reach their subscribers', async () => {
  const { stream } = installMediaFixtures();
  const subscribe = vi.fn(), signal = vi.fn(), removed = vi.fn(), sharing = vi.fn();
  const mesh = new MeshCallManager();
  mesh.init({ localStream: stream, onSignal: signal, onRemoteStream: subscribe, onPeerLeft: removed, onScreenShareChange: sharing });
  const peer = await mesh.createPeer(22);
  const track = { kind: 'video' };
  peer.ontrack({ track, streams: [] });
  expect(subscribe.mock.calls[0][1].getTracks()).toContain(track);
  const offered = new TestMediaStream([track]);
  peer.ontrack({ track, streams: [offered] });
  expect(subscribe).toHaveBeenLastCalledWith('22', offered);
  peer.onicecandidate({ candidate: null });
  expect(signal).not.toHaveBeenCalled();
  peer.onicecandidate({ candidate: { candidate: 'outbound' } });
  expect(signal).toHaveBeenCalledWith('22', { candidate: { candidate: 'outbound' } });
  await mesh.handleSignal(22, { type: 'SCREEN_SHARE_CHANGE', is_sharing: true });
  expect(sharing).toHaveBeenCalledWith('22', true);
  peer.connectionState = 'failed';
  peer.onconnectionstatechange();
  expect(removed).toHaveBeenCalledWith('22');
  expect(mesh.getPeersCount()).toBe(0);
  mesh.destroy();
});

test('a failed peer sender does not prevent screen sharing with the other peers', async () => {
  const { stream } = installMediaFixtures();
  const notify = vi.fn().mockImplementationOnce(() => { throw Error('One peer disconnected'); });
  const mesh = new MeshCallManager();
  mesh.init({ localStream: stream, onSignal: notify });
  const first = await mesh.createPeer('first');
  const next = await mesh.createPeer('next');
  const getVideoSender = (peer) => peer.getSenders().find(({ track }) => track.kind === 'video');
  getVideoSender(first).replaceTrack.mockRejectedValueOnce(Error('Disconnected'));
  const screenTrack = { kind: 'video', id: 'screen' };
  expect(await mesh.replaceVideoTrack(screenTrack)).toBe(true);
  expect(getVideoSender(next).replaceTrack).toHaveBeenCalledWith(screenTrack);
  const status = { type: 'SCREEN_SHARE_CHANGE', is_sharing: true };
  mesh.broadcastSignal(status);
  expect(notify).toHaveBeenCalledWith('next', status);
  mesh.sendSignal('next', { type: 'test' });
  expect(notify).toHaveBeenLastCalledWith('next', { type: 'test' });
  mesh.destroy();
  expect(await mesh.createPeer('next')).toBeNull();
});

test.each(['AudioContext', 'webkitAudioContext'])('notification uses %s and schedules both chimes', (name) => {
  const oscillators = [], gains = [];
  const resume = vi.fn().mockRejectedValue(Error('Autoplay preference'));
  vi.stubGlobal(name, class {
    state = 'suspended';
    currentTime = 4;
    destination = {};
    resume = resume;
    createOscillator() {
      const oscillator = { frequency: { setValueAtTime: vi.fn() }, start: vi.fn(), stop: vi.fn(), connect: vi.fn() };
      oscillators.push(oscillator);
      return oscillator;
    }
    createGain() {
      const gain = { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
      gains.push(gain);
      return gain;
    }
  });
  playNotificationSound();
  expect(resume).toHaveBeenCalledOnce();
  expect(oscillators.map(item => item.frequency.setValueAtTime.mock.calls[0][0])).toEqual([1318.5, 1760]);
  expect(oscillators[0].start).toHaveBeenCalledWith(4);
  expect(oscillators[1].stop).toHaveBeenCalledWith(4.42);
  expect(gains.every(item => item.gain.exponentialRampToValueAtTime.mock.calls[0][0] < 0.1)).toBe(true);
});

test('blocked audio init does not disrupt notifications', () => {
  vi.stubGlobal('AudioContext', class { constructor() { throw Error('Unavailable'); } });
  expect(() => playNotificationSound()).not.toThrow();
});

test.each([
  ['Bình đã thích bài viết của bạn', 'Bình liked your post'],
  ['An đã gửi cho bạn lời mời kết bạn', 'An sent you a friend request'],
  ['Khiếu nại của bạn đã được chấp thuận', 'Your appeal has been approved'],
  ['Bài viết đã bị ẩn sau khi xem xét (Violence).', 'Post hidden after review (Violence).'],
])('translates stored notifications while keeping Vietnamese available', (raw, english) => {
  expect(translateNotificationText(raw, true)).toBe(english);
  expect(translateNotificationText(raw, false)).toBe(raw);
});

test('language change updates the document, stored preferences, and both hook subscribers', () => {
  const initial = renderHook(useTranslation);
  const second = renderHook(useTranslation);
  expect(getCurrentLanguage()).toBe('vi');
  act(() => initial.result.current.setLanguage('en'));
  expect(document.documentElement.lang).toBe('en');
  expect(localStorage.getItem('nexussocial_language')).toBe('en');
  expect(second.result.current.isEn).toBe(true);
  expect(t('unknown.key')).toBe('unknown.key');
  act(() => setAppLanguage('unsupported'));
  expect(second.result.current.language).toBe('vi');
});
