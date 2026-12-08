import { EventEmitter } from 'node:events';
import { afterEach, expect, test, vi } from 'vitest';
import { createRealtimeRouter } from '../../../services/notification-service/src/routes/realtimeRouter.js';
import { realtimeService } from '../../src/services/realtimeService.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('SSE connects users from query or header, sends keepalive, and removes disconnected clients', async () => {
  const router = createRealtimeRouter();
  const handler = router.stack.find(layer => layer.route?.path === '/stream').route.stack[0].handle;
  const addClient = vi.spyOn(realtimeService, 'addClient');
  const removeClient = vi.spyOn(realtimeService, 'removeClient');
  vi.useFakeTimers();

  for (const [query, headers, expectedUser] of [
    [{ userId: 'query-user' }, { 'x-user-id': 'header-user' }, 'query-user'],
    [{}, { 'x-user-id': 'header-user' }, 'header-user'],
    [{}, {}, null],
  ]) {
    const req = new EventEmitter();
    req.query = query;
    req.header = name => headers[name];
    const res = { writeHead: vi.fn(), write: vi.fn() };

    handler(req, res);
    expect(res.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ 'Content-Type': 'text/event-stream' }));
    expect(res.write).toHaveBeenCalledWith('data: {"type":"CONNECTED"}\n\n');
    expect(addClient).toHaveBeenLastCalledWith(res, expectedUser);
    await vi.advanceTimersByTimeAsync(25000);
    expect(res.write).toHaveBeenCalledWith(': keep-alive\n\n');
    req.emit('close');
    expect(removeClient).toHaveBeenLastCalledWith(res);
  }

  const req = new EventEmitter();
  req.query = {};
  req.header = () => undefined;
  const res = {
    writeHead: vi.fn(),
    write: vi.fn().mockImplementationOnce(() => true).mockImplementation(() => { throw new Error('closed stream'); }),
  };
  handler(req, res);
  await vi.advanceTimersByTimeAsync(25000);
  expect(res.write).toHaveBeenCalledTimes(2);
  req.emit('close');
  expect(removeClient).toHaveBeenLastCalledWith(res);
});
