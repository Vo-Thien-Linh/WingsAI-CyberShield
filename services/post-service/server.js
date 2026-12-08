import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../backend/.env') });

import pool from '../../backend/src/config/db.js';
import { createPostRepository } from './src/repositories/postRepository.js';
import { createPostReactionsRouter } from './src/routes/postReactionsRouter.js';
import { createPostsRouter } from './src/routes/postsRouter.js';
import { createModerationAppealRouter } from './src/routes/moderationAppealRouter.js';
import { createImagePreviewRouter } from './src/routes/imagePreviewRouter.js';
import { createUploadRouter } from './src/routes/uploadRouter.js';
import { createStoriesRouter } from './src/routes/storiesRouter.js';
import { createCommunityGroupsRouter } from './src/routes/communityGroupsRouter.js';
import { createHashtagsRouter } from './src/routes/hashtagsRouter.js';
import { realtimeService } from '../../backend/src/services/realtimeService.js';
import { attachRealtimePublisher } from '../../backend/src/services/postgresRealtimeBridge.js';
import { createCorsOptions, securityHeaders } from '../../backend/src/middleware/security.js';

const app = express();
app.disable('x-powered-by');
attachRealtimePublisher({ pool, realtimeService });
app.use(cors(createCorsOptions()));
app.use(securityHeaders);
app.use(express.json());

// Health Check
app.get('/health', (_req, res) => {
  res.json({
    service: 'post-service',
    status: 'UP',
    port: process.env.POST_SERVICE_PORT || 5002,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    service: 'post-service',
    status: 'UP',
    port: process.env.POST_SERVICE_PORT || 5002,
    timestamp: new Date().toISOString()
  });
});

// Mount Routes
app.use('/api/upload', createUploadRouter({ pool }));
app.use('/api/posts', createPostReactionsRouter({ pool }));
app.use('/api/posts', createPostsRouter({ pool }));
app.use('/api/posts', createModerationAppealRouter({ pool }));
app.use('/api/posts/preview-image', createImagePreviewRouter({ pool }));
app.use('/api/stories', createStoriesRouter({ pool }));
app.use('/api/groups', createCommunityGroupsRouter({ pool, realtimeService }));
app.use('/api/hashtags', createHashtagsRouter({ pool, postRepository: createPostRepository({ pool }) }));

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[Post-Service Error]:', err.message);
  res.status(err.statusCode || 500).json({
    service: 'post-service',
    success: false,
    code: err.code,
    message: err.statusCode ? err.message : 'Lỗi hệ thống Post Service'
  });
});

const PORT = process.env.POST_SERVICE_PORT || 5002;
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Microservice 2: Post & Content Service] đang chạy tại http://localhost:${PORT}`);
  });
}

export default app;

