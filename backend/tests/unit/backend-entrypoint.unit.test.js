import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, vi } from 'vitest';

test.each([
  ['production', true, '5017'],
  ['test', false, '5017'],
  ['test', false, ''],
])('direct backend entrypoint starts its listener under NODE_ENV=%s and PORT=%s', async (nodeEnv, shouldWarn, configuredPort) => {
  const app = {
    use: vi.fn(),
    get: vi.fn(),
    listen: vi.fn((_port, callback) => {
      app.startup = callback();
      return {};
    }),
  };
  const expressFactory = Object.assign(vi.fn(() => app), { json: vi.fn(() => vi.fn()) });
  const testDbConnection = vi.fn().mockResolvedValue(true);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

  vi.doMock('express', () => ({ default: expressFactory }));
  vi.doMock('cors', () => ({ default: vi.fn(() => vi.fn()) }));
  vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
  vi.doMock('../../src/config/db.js', () => ({ default: {}, testDbConnection }));
  vi.doMock('../../src/repositories/userRepository.js', () => ({ createUserRepository: vi.fn(() => ({})) }));
  vi.doMock('../../src/repositories/postRepository.js', () => ({ createPostRepository: vi.fn(() => ({})) }));
  vi.doMock('../../src/services/realtimeService.js', () => ({ realtimeService: {} }));

  const routers = [
    ['postReactionsRouter', 'createPostReactionsRouter'],
    ['postsRouter', 'createPostsRouter'],
    ['usersRouter', 'createUsersRouter'],
    ['notificationsRouter', 'createNotificationsRouter'],
    ['imageModerationRouter', 'createImageModerationRouter'],
    ['moderationAppealRouter', 'createModerationAppealRouter'],
    ['imagePreviewRouter', 'createImagePreviewRouter'],
    ['reportsRouter', 'createReportsRouter'],
    ['appealsRouter', 'createAppealsRouter'],
    ['adminRouter', 'createAdminRouter'],
    ['uploadRouter', 'createUploadRouter'],
    ['realtimeRouter', 'createRealtimeRouter'],
    ['hashtagsRouter', 'createHashtagsRouter'],
    ['storiesRouter', 'createStoriesRouter'],
    ['communityGroupsRouter', 'createCommunityGroupsRouter'],
  ];
  for (const [file, factory] of routers) {
    vi.doMock(`../../src/routes/${file}.js`, () => ({ [factory]: vi.fn(() => vi.fn()) }));
  }

  const entrypoint = path.resolve('server.js');
  const originalArg = process.argv[1];
  process.argv[1] = entrypoint;
  vi.stubEnv('PORT', configuredPort);
  vi.stubEnv('NODE_ENV', nodeEnv);
  try {
    await import(`${pathToFileURL(entrypoint).href}?unit-direct-run-${nodeEnv}=${Date.now()}`);
    await app.startup;
    const expectedPort = configuredPort || 5000;
    expect(app.listen).toHaveBeenCalledWith(expectedPort, expect.any(Function));
    expect(testDbConnection).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(`Server Backend đang chạy tại http://localhost:${expectedPort}`);
    expect(warn).toHaveBeenCalledTimes(shouldWarn ? 1 : 0);
  } finally {
    process.argv[1] = originalArg;
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const id of [
      'express', 'cors', 'dotenv', '../../src/config/db.js',
      '../../src/repositories/userRepository.js', '../../src/repositories/postRepository.js',
      '../../src/services/realtimeService.js',
      ...routers.map(([file]) => `../../src/routes/${file}.js`),
    ]) vi.doUnmock(id);
    vi.resetModules();
  }
});
