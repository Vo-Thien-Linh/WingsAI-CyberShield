import express from 'express';
import { createAuthMiddleware } from '../../../../backend/src/middleware/auth.js';
import { createPostsController } from '../controllers/postsController.js';
import { createPostRepository } from '../repositories/postRepository.js';
import { createUserRepository } from '../../../../backend/src/repositories/userRepository.js';
import { createPostService } from '../../../../backend/src/services/postService.js';
import { moderationHook } from '../../../../backend/src/services/moderationHook.js';
import { moderateImageUrl } from '../../../../backend/src/services/imageModerationClient.js';

export function createPostsRouter({ pool }) {
  const router = express.Router();
  const userRepository = createUserRepository({ pool });
  const postRepository = createPostRepository({ pool });
  const postService = createPostService({ postRepository, moderationHook, imageModerationClient: moderateImageUrl });
  const postsController = createPostsController({ postService, postRepository, imageModerationClient: moderateImageUrl });
  const { requireAuth, optionalAuth } = createAuthMiddleware({ userRepository });

  router.get('/', optionalAuth, postsController.listPosts);
  router.get('/saved', requireAuth, postsController.getSavedPosts);
  router.post('/link-preview', requireAuth, postsController.getLinkPreview);
  router.get('/:postId', optionalAuth, postsController.getPost);
  router.post('/', requireAuth, postsController.createPost);
  router.put('/:postId', requireAuth, postsController.editPost);
  router.delete('/:postId', requireAuth, postsController.deletePost);
  router.post('/:postId/comments', requireAuth, postsController.createComment);
  router.put('/:postId/comments/:commentId', requireAuth, postsController.editComment);
  router.post('/:postId/share', requireAuth, postsController.sharePost);
  router.post('/:postId/save', requireAuth, postsController.toggleSavePost);
  router.put('/:postId/pin', requireAuth, postsController.togglePinPost);
  router.post('/:postId/poll/vote', requireAuth, postsController.votePostPoll);
  router.get('/:postId/edit-history', requireAuth, postsController.getPostEditHistory);
  router.get('/:postId/comments/:commentId/edit-history', requireAuth, postsController.getCommentEditHistory);
  router.put('/:postId/comment-permission', requireAuth, postsController.updateCommentPermission);

  return router;
}
