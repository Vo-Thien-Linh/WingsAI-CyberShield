import { EventEmitter } from 'node:events';
import { afterEach, expect, test, vi } from 'vitest';
import { attachRealtimePublisher, startRealtimeListener } from '../../src/services/postgresRealtimeBridge.js';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
function client() {
  const result = new EventEmitter();
  result.query = vi.fn().mockResolvedValue({});
  result.release = vi.fn();
  return result;
}
test('publisher rejects oversized notifications before contacting PostgreSQL', async () => {
  let publish;
  const pool = { query: vi.fn() };
  attachRealtimePublisher({ pool, realtimeService: { setPublisher: callback => { publish = callback; } } });
  await expect(publish({ text: 'é'.repeat(5000) })).rejects.toThrow('payload limit');
  expect(pool.query).not.toHaveBeenCalled();
});
test('listener ignores malformed, empty and unrelated notifications and releases the connection', async () => {
  const listener = client(), broadcastLocal = vi.fn();
  const stop = startRealtimeListener({ pool: { connect: async () => listener }, realtimeService: { broadcastLocal } });
  await flush();vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const message of [{ channel: 'other', payload: '{}' }, { channel: 'nexussocial_realtime' }, { channel: 'nexussocial_realtime', payload: '{' }, { channel: 'nexussocial_realtime', payload: '{}' }]) listener.emit('notification', message);
  expect(broadcastLocal).not.toHaveBeenCalled();
  listener.emit('notification', { channel: 'nexussocial_realtime', payload: JSON.stringify({ source: 'remote', event: { type: 'POST_UPDATED' } }) });
  expect(broadcastLocal).toHaveBeenCalledWith({ type: 'POST_UPDATED' });
  listener.query.mockRejectedValueOnce(new Error('UNLISTEN failed'));await stop();expect(listener.release).toHaveBeenCalledOnce();
});
test('disconnected listeners reconnect once and shutdown cancels future retries', async () => {
  vi.useFakeTimers();vi.spyOn(console, 'warn').mockImplementation(() => {});
  const first = client(), second = client();
  const connect = vi.fn().mockResolvedValueOnce(first).mockResolvedValue(second);
  const stop = startRealtimeListener({ pool: { connect }, realtimeService: { broadcastLocal: vi.fn() }, retryDelayMs: 20 });
  await flush();first.emit('error', new Error('connection lost'));expect(first.release).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(20);expect(connect).toHaveBeenCalledTimes(2);await stop();
  expect(second.release).toHaveBeenCalledOnce();await vi.advanceTimersByTimeAsync(100);expect(connect).toHaveBeenCalledTimes(2);
});
test('connection and LISTEN failures are retried without leaking the acquired client', async () => {
  vi.useFakeTimers();vi.spyOn(console, 'warn').mockImplementation(() => {});
  const listener = client();listener.query.mockRejectedValueOnce(new Error('LISTEN failed'));
  const connect = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(listener);
  const stop = startRealtimeListener({ pool: { connect }, realtimeService: { broadcastLocal: vi.fn() }, retryDelayMs: 20 });
  await flush();await vi.advanceTimersByTimeAsync(20);expect(listener.release).toHaveBeenCalledOnce();
  await stop();await vi.advanceTimersByTimeAsync(100);expect(connect).toHaveBeenCalledTimes(2);
});
