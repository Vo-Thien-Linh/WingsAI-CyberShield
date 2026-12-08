import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, expect, test, vi } from 'vitest';
import request from 'supertest';
import gateway from '../../gateway/server.js';
import notificationApp from '../../services/notification-service/server.js';
import { createRealtimeRouter } from '../../services/notification-service/src/routes/realtimeRouter.js';
import { realtimeService } from '../src/services/realtimeService.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function proxyRequest(pathname = '/api/posts') {
  const req = new EventEmitter();
  Object.assign(req, {
    url: pathname,
    method: 'GET',
    headers: { host: 'gateway.test', authorization: 'Bearer test' },
    pipe: vi.fn(),
  });
  const res = new EventEmitter();
  Object.assign(res, {
    headersSent: false,
    setHeader: vi.fn(),
    writeHead: vi.fn(function writeHead(status, headers = {}) {
      this.statusCode = status;
      this.headers = headers;
      this.headersSent = true;
    }),
    end: vi.fn(function end(body) {
      this.body = body;
      this.writableFinished = true;
    }),
  });
  return { req, res };
}

test('gateway loads optional env values, supports both quotes, and keeps existing values', async () => {
  const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backend/.env');
  const originalArg = process.argv[1];
  process.argv[1] = path.resolve('vitest.integration.config.js');
  vi.stubEnv('GATEWAY_PORT', '');
  for (const key of ['PLATFORM_SERVICE_URL', 'AI_SERVICE_URL', 'USER_SERVICE_URL', 'POST_SERVICE_URL', 'MODERATION_SERVICE_URL', 'REALTIME_SERVICE_URL']) {
    vi.stubEnv(key, '');
  }
  vi.stubEnv('COVERAGE_GATEWAY_KEEP', 'preserved');
  const exists = vi.spyOn(fs, 'existsSync').mockImplementation(candidate => String(candidate) === envPath);
  const read = vi.spyOn(fs, 'readFileSync').mockImplementation((candidate, encoding) => {
    if (String(candidate) === envPath && encoding === 'utf8') {
      return 'COVERAGE_GATEWAY_DOUBLE="double quoted"\nCOVERAGE_GATEWAY_SINGLE=\'single quoted\'\nCOVERAGE_GATEWAY_KEEP=from file\nnot an env assignment';
    }
    throw new Error('Unexpected file read in isolated gateway env test');
  });
  try {
    await import(`${pathToFileURL(path.resolve('../gateway/server.js')).href}?env-present=${Date.now()}`);
    expect(exists).toHaveBeenCalledWith(envPath);
    expect(read).toHaveBeenCalledWith(envPath, 'utf8');
    expect(process.env.COVERAGE_GATEWAY_DOUBLE).toBe('double quoted');
    expect(process.env.COVERAGE_GATEWAY_SINGLE).toBe('single quoted');
    expect(process.env.COVERAGE_GATEWAY_KEEP).toBe('preserved');
  } finally {
    process.argv[1] = originalArg;
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  }
});

test('gateway maps health states and safely reports proxy and client socket errors', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: true, status: 200 })
    .mockResolvedValueOnce({ ok: false, status: 503 })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal('fetch', fetchMock);
  const health = await request(gateway).get('/api/health');
  expect(health.status).toBe(207);
  expect(health.body.services.map(service => service.status)).toEqual(['UP', 'DEGRADED', 'DOWN', 'UP', 'UP', 'UP']);

  const requestError = gateway.listeners('clientError')[0];
  const socket = { writable: true, end: vi.fn() };
  requestError({ code: 'ECONNRESET' }, socket);
  requestError({ code: 'EBADREQUEST', message: 'bad request' }, { ...socket, writable: false });
  requestError({ code: 'EBADREQUEST', message: 'bad request' }, socket);
  expect(socket.end).toHaveBeenCalledWith('HTTP/1.1 400 Bad Request\r\n\r\n');

  const outgoing = new EventEmitter();
  outgoing.destroy = vi.fn();
  vi.spyOn(http, 'request').mockReturnValue(outgoing);
  const { req, res } = proxyRequest();
  gateway.emit('request', req, res);
  req.emit('error', Object.assign(new Error('client reset'), { code: 'ECONNRESET' }));
  req.emit('error', Object.assign(new Error('client stream failed'), { code: 'EPIPE' }));
  res.emit('error', Object.assign(new Error('response reset'), { code: 'ECONNRESET' }));
  res.emit('error', new Error('response stream failed'));
  outgoing.emit('error', Object.assign(new Error('upstream reset'), { code: 'ECONNRESET' }));
  expect(outgoing.destroy).toHaveBeenCalled();
  expect(res.statusCode).toBe(503);
  expect(errors).not.toHaveBeenCalledWith(expect.stringContaining('upstream reset'));
  expect(warnings).toHaveBeenCalled();

  const secondOutgoing = new EventEmitter();
  secondOutgoing.destroy = vi.fn();
  http.request.mockReturnValueOnce(secondOutgoing);
  const second = proxyRequest();
  second.res.headersSent = true;
  gateway.emit('request', second.req, second.res);
  secondOutgoing.emit('error', new Error('upstream failed after headers'));
  expect(errors).toHaveBeenCalledWith(expect.stringContaining('Gateway Proxy Error'), 'upstream failed after headers');
  expect(second.res.writeHead).not.toHaveBeenCalled();
});

test('gateway websocket errors and process-level connection events are handled', () => {
  const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const upgrade = gateway.listeners('upgrade')[0];
  let upstreamSocket;
  vi.spyOn(net, 'connect').mockImplementation((_port, _host, connected) => {
    upstreamSocket = new EventEmitter();
    upstreamSocket.write = vi.fn();
    upstreamSocket.pipe = vi.fn();
    queueMicrotask(connected);
    return upstreamSocket;
  });
  const client = new EventEmitter();
  client.destroy = vi.fn();
  client.pipe = vi.fn();
  upgrade({ url: '/api/messages/ws/u1', method: 'GET', httpVersion: '1.1', headers: {} }, client, Buffer.alloc(0));
  client.emit('error', new Error('client socket failed'));
  upstreamSocket.emit('error', new Error('upstream socket failed'));
  expect(client.destroy).toHaveBeenCalled();
  expect(errors).toHaveBeenCalledWith(expect.stringContaining('Gateway WebSocket Error'), 'upstream socket failed');

  net.connect.mockImplementation(() => { throw new Error('invalid endpoint'); });
  const rejectedClient = new EventEmitter();
  rejectedClient.destroy = vi.fn();
  upgrade({ url: '/api/v1/livestreams/ws/live/user', method: 'GET', httpVersion: '1.1', headers: {} }, rejectedClient, Buffer.alloc(0));
  expect(rejectedClient.destroy).toHaveBeenCalledOnce();

  const uncaught = process.listeners('uncaughtException').find(listener => listener.toString().includes('Gateway Uncaught Exception'));
  const rejection = process.listeners('unhandledRejection').find(listener => listener.toString().includes('Gateway Unhandled Rejection'));
  expect(uncaught).toBeTypeOf('function');
  expect(rejection).toBeTypeOf('function');
  uncaught(Object.assign(new Error('socket reset'), { code: 'ECONNRESET' }));
  uncaught(new Error('unexpected gateway failure'));
  rejection(new Error('unhandled gateway rejection'));
  expect(warnings).toHaveBeenCalled();
  expect(errors).toHaveBeenCalledWith(expect.stringContaining('Gateway Uncaught Exception'), expect.any(Error));
});

test('gateway rejects WebSocket upgrades outside its owned API paths', () => {
  const socket = new EventEmitter();
  socket.destroy = vi.fn();
  gateway.emit('upgrade', { url: '/api/posts/ws/post-1' }, socket, Buffer.alloc(0));
  expect(socket.destroy).toHaveBeenCalledOnce();
});

test('gateway executable entrypoint starts the listener and prints its ready message', async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const entrypoint = path.resolve('../gateway/server.js');
  const originalArg = process.argv[1];
  const previousUncaught = process.listeners('uncaughtException');
  const previousRejections = process.listeners('unhandledRejection');
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubEnv('GATEWAY_PORT', String(port));
  process.argv[1] = entrypoint;
  let runningServer;
  try {
    runningServer = (await import(`${pathToFileURL(entrypoint).href}?direct-run=${Date.now()}`)).default;
    if (!runningServer.listening) await new Promise(resolve => runningServer.once('listening', resolve));
    expect(runningServer.listening).toBe(true);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[API GATEWAY]'));
  } finally {
    process.argv[1] = originalArg;
    if (runningServer?.listening) await new Promise((resolve, reject) => runningServer.close(error => error ? reject(error) : resolve()));
    for (const listener of process.listeners('uncaughtException')) {
      if (!previousUncaught.includes(listener) && listener.toString().includes('Gateway Uncaught Exception')) process.removeListener('uncaughtException', listener);
    }
    for (const listener of process.listeners('unhandledRejection')) {
      if (!previousRejections.includes(listener) && listener.toString().includes('Gateway Unhandled Rejection')) process.removeListener('unhandledRejection', listener);
    }
  }
});

test('notification service exposes both health paths', async () => {
  expect((await request(notificationApp).get('/health')).body.service).toBe('notification-service');
  const response = await request(notificationApp).get('/api/health');
  expect(response.status).toBe(200);
  expect(response.body.status).toBe('UP');
});

test('notification-service main entrypoint starts its real components only when executed directly', async () => {
  const app = { use: vi.fn(), get: vi.fn(), listen: vi.fn((_port, _host, callback) => { callback(); return {}; }) };
  const expressFactory = Object.assign(vi.fn(() => app), { json: vi.fn(() => vi.fn()) });
  const attachRealtimePublisher = vi.fn();
  const startRealtimeListener = vi.fn();
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.doMock('express', () => ({ default: expressFactory }));
  vi.doMock('cors', () => ({ default: vi.fn(() => vi.fn()) }));
  vi.doMock('../../services/notification-service/src/routes/notificationsRouter.js', () => ({ createNotificationsRouter: vi.fn(() => vi.fn()) }));
  vi.doMock('../../services/notification-service/src/routes/realtimeRouter.js', () => ({ createRealtimeRouter: vi.fn(() => vi.fn()) }));
  vi.doMock('../src/config/db.js', () => ({ default: {} }));
  vi.doMock('../src/services/realtimeService.js', () => ({ realtimeService: {} }));
  vi.doMock('../src/services/postgresRealtimeBridge.js', () => ({ attachRealtimePublisher, startRealtimeListener }));
  const originalArg = process.argv[1];
  const entrypoint = path.resolve('../services/notification-service/server.js');
  process.argv[1] = entrypoint;
  vi.stubEnv('NOTIFICATION_SERVICE_PORT', '0');
  try {
    await import(`${pathToFileURL(entrypoint).href}?direct-run=${Date.now()}`);
    expect(attachRealtimePublisher).toHaveBeenCalledOnce();
    expect(startRealtimeListener).toHaveBeenCalledOnce();
    expect(app.listen).toHaveBeenCalledWith('0', '0.0.0.0', expect.any(Function));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Notification & Realtime Service'));
  } finally {
    process.argv[1] = originalArg;
    for (const id of ['express', 'cors', '../../services/notification-service/src/routes/notificationsRouter.js', '../../services/notification-service/src/routes/realtimeRouter.js', '../src/config/db.js', '../src/services/realtimeService.js', '../src/services/postgresRealtimeBridge.js']) {
      vi.doUnmock(id);
    }
    vi.resetModules();
  }
});

test('SSE identifies clients from query, header or anonymous access and handles keepalive writes', async () => {
  const router = createRealtimeRouter();
  const handler = router.stack.find(layer => layer.route?.path === '/stream').route.stack[0].handle;
  const addClient = vi.spyOn(realtimeService, 'addClient');
  const removeClient = vi.spyOn(realtimeService, 'removeClient');
  vi.useFakeTimers();

  for (const [query, headers, expectedId] of [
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
    expect(addClient).toHaveBeenLastCalledWith(res, expectedId);
    await vi.advanceTimersByTimeAsync(25000);
    expect(res.write).toHaveBeenCalledWith(': keep-alive\n\n');
    req.emit('close');
    expect(removeClient).toHaveBeenLastCalledWith(res);
  }

  const req = new EventEmitter();
  req.query = {};
  req.header = () => undefined;
  const res = { writeHead: vi.fn(), write: vi.fn().mockImplementationOnce(() => true).mockImplementation(() => { throw new Error('closed stream'); }) };
  handler(req, res);
  await vi.advanceTimersByTimeAsync(25000);
  expect(res.write).toHaveBeenCalledTimes(2);
  req.emit('close');
  expect(removeClient).toHaveBeenLastCalledWith(res);
});
