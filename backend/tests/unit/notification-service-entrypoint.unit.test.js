import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, test, vi } from 'vitest';
import request from 'supertest';
import notificationApp from '../../../services/notification-service/server.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test('notification service exposes its API health endpoint', async () => {
  vi.stubEnv('NOTIFICATION_SERVICE_PORT', '');
  const response = await request(notificationApp).get('/api/health');
  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({ service: 'notification-service', status: 'UP', port: 5004 });
});

test('direct notification-service execution attaches realtime handlers and listens', async () => {
  const app = { disable: vi.fn(), use: vi.fn(), get: vi.fn(), listen: vi.fn((_port, _host, callback) => { callback(); return {}; }) };
  const expressFactory = Object.assign(vi.fn(() => app), { json: vi.fn(() => vi.fn()) });
  const attachRealtimePublisher = vi.fn();
  const startRealtimeListener = vi.fn();
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.doMock('express', () => ({ default: expressFactory }));
  vi.doMock('cors', () => ({ default: vi.fn(() => vi.fn()) }));
  vi.doMock('../../../services/notification-service/src/routes/notificationsRouter.js', () => ({ createNotificationsRouter: vi.fn(() => vi.fn()) }));
  vi.doMock('../../../services/notification-service/src/routes/realtimeRouter.js', () => ({ createRealtimeRouter: vi.fn(() => vi.fn()) }));
  vi.doMock('../../src/config/db.js', () => ({ default: {} }));
  vi.doMock('../../src/services/realtimeService.js', () => ({ realtimeService: {} }));
  vi.doMock('../../src/services/postgresRealtimeBridge.js', () => ({ attachRealtimePublisher, startRealtimeListener }));

  const entrypoint = path.resolve('../services/notification-service/server.js');
  const originalArg = process.argv[1];
  process.argv[1] = entrypoint;
  vi.stubEnv('NOTIFICATION_SERVICE_PORT', '0');
  try {
    await import(`${pathToFileURL(entrypoint).href}?unit-direct-run=${Date.now()}`);
    expect(attachRealtimePublisher).toHaveBeenCalledOnce();
    expect(startRealtimeListener).toHaveBeenCalledOnce();
    expect(app.listen).toHaveBeenCalledWith('0', '0.0.0.0', expect.any(Function));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Notification & Realtime Service'));
  } finally {
    process.argv[1] = originalArg;
    for (const id of [
      'express',
      'cors',
      '../../../services/notification-service/src/routes/notificationsRouter.js',
      '../../../services/notification-service/src/routes/realtimeRouter.js',
      '../../src/config/db.js',
      '../../src/services/realtimeService.js',
      '../../src/services/postgresRealtimeBridge.js',
    ]) vi.doUnmock(id);
    vi.resetModules();
  }
});
