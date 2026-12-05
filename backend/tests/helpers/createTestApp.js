import express from 'express';
import cors from 'cors';
import { pool } from './testDb.js';
import { createUserRepository } from '../../src/repositories/userRepository.js';
import { createPostRepository } from '../../src/repositories/postRepository.js';
import { createPostReactionsRouter } from '../../src/routes/postReactionsRouter.js';
import { createPostsRouter } from '../../src/routes/postsRouter.js';
import { createUsersRouter } from '../../src/routes/usersRouter.js';
import { createNotificationsRouter } from '../../src/routes/notificationsRouter.js';
import { createImageModerationRouter } from '../../src/routes/imageModerationRouter.js';
import { createModerationAppealRouter } from '../../src/routes/moderationAppealRouter.js';
import { createImagePreviewRouter } from '../../src/routes/imagePreviewRouter.js';
import { createReportsRouter } from '../../src/routes/reportsRouter.js';
import { createAppealsRouter } from '../../src/routes/appealsRouter.js';
import { createAdminRouter } from '../../src/routes/adminRouter.js';
import { createUploadRouter } from '../../src/routes/uploadRouter.js';
import { createRealtimeRouter } from '../../src/routes/realtimeRouter.js';
import { createHashtagsRouter } from '../../src/routes/hashtagsRouter.js';
import { createStoriesRouter } from '../../src/routes/storiesRouter.js';
import { createCommunityGroupsRouter } from '../../src/routes/communityGroupsRouter.js';
import { realtimeService } from '../../src/services/realtimeService.js';

/**
 * Mounts ALL real Express routers from backend/src/routes/* with real repositories
 * connected to the real local PostgreSQL *_test pool (no port binding — used with supertest).
 */
export function createTestApp({ customPool = pool, customRealtimeService = realtimeService } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const userRepository = createUserRepository({ pool: customPool });
  const postRepository = createPostRepository({ pool: customPool });

  app.get('/health', (_req, res) => {
    res.json({ status: 'OK', service: 'express-backend' });
  });

  app.use('/api/upload', createUploadRouter({ pool: customPool }));
  app.use('/api/posts', createPostReactionsRouter({ pool: customPool }));
  app.use('/api/posts', createPostsRouter({ pool: customPool }));
  app.use('/api/hashtags', createHashtagsRouter({ pool: customPool, postRepository }));
  app.use('/api/users', createUsersRouter({ pool: customPool }));
  app.use('/api/notifications', createNotificationsRouter({ pool: customPool }));
  app.use('/api/admin/image-moderation', createImageModerationRouter({ pool: customPool }));
  app.use('/api/posts', createModerationAppealRouter({ pool: customPool }));
  app.use('/api/posts/preview-image', createImagePreviewRouter({ pool: customPool }));
  app.use('/api/reports', createReportsRouter({ pool: customPool, userRepository, postRepository }));
  app.use('/api/appeals', createAppealsRouter({ pool: customPool, userRepository }));
  app.use('/api/admin', createAdminRouter({ pool: customPool, userRepository }));
  app.use('/api/stories', createStoriesRouter({ pool: customPool }));
  app.use('/api/groups', createCommunityGroupsRouter({ pool: customPool, realtimeService: customRealtimeService }));
  app.use('/api/realtime', createRealtimeRouter());

  // Centralized error handler mirroring backend/server.js
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({
      success: false,
      code: err.code,
      message: err.statusCode ? err.message : 'Đã có lỗi hệ thống',
    });
  });

  return app;
}

/**
 * Mocks ONLY external HTTP services (AI PhoBERT / EfficientNet FastAPI) via global.fetch.
 * Returns a restore() function to cleanly restore original global.fetch in finally/afterEach.
 */
export function mockExternalAiServices({
  textModeration = null,
  imageModeration = null,
  imagePreview = null,
} = {}) {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (url, init) => {
    const href = String(url);

    if (href.includes('/api/v1/moderate/image/preview')) {
      if (typeof imagePreview === 'function') {
        const res = await imagePreview(href, init);
        if (res instanceof Response) return res;
        return new Response(JSON.stringify(res), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const payload = imagePreview ?? {
        category: 'SAFE',
        decision: 'safe',
        confidence: 0.98,
        confidenceLabel: 'An toàn',
        source: 'efficientnet-b1',
      };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (href.includes('/api/v1/moderate/image')) {
      if (typeof imageModeration === 'function') {
        const res = await imageModeration(href, init);
        if (res instanceof Response) return res;
        return new Response(JSON.stringify(res), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const payload = imageModeration ?? {
        decision: 'safe',
        label: 'Safe',
        scores: { safe: 0.98, nsfw: 0.01, violence: 0.01 },
        images: [{ scores: { safe: 0.98, nsfw: 0.01, violence: 0.01 } }],
        thresholds: { violence_reject: 0.8, nsfw_blur: 0.7, review_floor: 0.4, safe_min: 0.6 },
      };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (href.includes('/api/v1/moderate')) {
      if (typeof textModeration === 'function') {
        const res = await textModeration(href, init);
        if (res instanceof Response) return res;
        return new Response(JSON.stringify(res), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const payload = textModeration ?? {
        model_source: 'phobert',
        label: 'Normal',
        confidence: 0.98,
        action: 'allow',
      };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    return originalFetch(url, init);
  };

  return () => {
    globalThis.fetch = originalFetch;
  };
}
