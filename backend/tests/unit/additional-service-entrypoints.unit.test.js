import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const services = [
  {
    name: 'moderation', file: '../services/moderation-service/server.js', port: 'MODERATION_SERVICE_PORT',
    mocks: [
      ['../../src/config/db.js', () => ({ default: {} })],
      ['../../src/repositories/userRepository.js', () => ({ createUserRepository: vi.fn(() => ({})) })],
      ['../../src/repositories/postRepository.js', () => ({ createPostRepository: vi.fn(() => ({})) })],
      ['../../src/services/realtimeService.js', () => ({ realtimeService: {} })],
      ['../../src/services/postgresRealtimeBridge.js', () => ({ attachRealtimePublisher: vi.fn() })],
      ['../../../services/moderation-service/src/routes/reportsRouter.js', () => ({ createReportsRouter: vi.fn(() => vi.fn()) })],
      ['../../../services/moderation-service/src/routes/appealsRouter.js', () => ({ createAppealsRouter: vi.fn(() => vi.fn()) })],
      ['../../../services/moderation-service/src/routes/adminRouter.js', () => ({ createAdminRouter: vi.fn(() => vi.fn()) })],
      ['../../../services/moderation-service/src/routes/imageModerationRouter.js', () => ({ createImageModerationRouter: vi.fn(() => vi.fn()) })],
    ],
  },
  {
    name: 'post', file: '../services/post-service/server.js', port: 'POST_SERVICE_PORT',
    mocks: [
      ['../../src/config/db.js', () => ({ default: {} })],
      ['../../src/services/realtimeService.js', () => ({ realtimeService: {} })],
      ['../../src/services/postgresRealtimeBridge.js', () => ({ attachRealtimePublisher: vi.fn() })],
      ['../../../services/post-service/src/repositories/postRepository.js', () => ({ createPostRepository: vi.fn(() => ({})) })],
      ...['postReactionsRouter','postsRouter','moderationAppealRouter','imagePreviewRouter','uploadRouter','storiesRouter','communityGroupsRouter','hashtagsRouter'].map((route) => [`../../../services/post-service/src/routes/${route}.js`, () => ({ [`create${route[0].toUpperCase()}${route.slice(1)}`]: vi.fn(() => vi.fn()) })]),
    ],
  },
  {
    name: 'user', file: '../services/user-service/server.js', port: 'USER_SERVICE_PORT',
    mocks: [
      ['../../src/config/db.js', () => ({ default: {} })],
      ['../../../services/user-service/src/routes/usersRouter.js', () => ({ createUsersRouter: vi.fn(() => vi.fn()) })],
    ],
  },
];

for (const service of services) {
  test(`${service.name} service direct startup executes the listen callback`, async () => {
    const app = { disable: vi.fn(), use: vi.fn(), get: vi.fn(), listen: vi.fn((_port, _host, callback) => { callback(); return {}; }) };
    const expressFactory = Object.assign(vi.fn(() => app), { json: vi.fn(() => vi.fn()) });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.doMock('express', () => ({ default: expressFactory }));
    vi.doMock('cors', () => ({ default: vi.fn(() => vi.fn()) }));
    for (const [id, factory] of service.mocks) vi.doMock(id, factory);

    const entrypoint = path.resolve(service.file);
    const originalArg = process.argv[1];
    process.argv[1] = entrypoint;
    vi.stubEnv(service.port, '0');
    try {
      await import(`${pathToFileURL(entrypoint).href}?unit-direct-start-${service.name}-${Date.now()}`);
      expect(app.listen).toHaveBeenCalledWith('0', '0.0.0.0', expect.any(Function));
      expect(log).toHaveBeenCalledWith(expect.stringContaining('đang chạy tại http://localhost:0'));
    } finally {
      process.argv[1] = originalArg;
      vi.doUnmock('express');
      vi.doUnmock('cors');
      for (const [id] of service.mocks) vi.doUnmock(id);
    }
  });
}
