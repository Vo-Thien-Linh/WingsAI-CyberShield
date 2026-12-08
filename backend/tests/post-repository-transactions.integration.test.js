import { beforeEach, expect, test } from 'vitest';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { createPostRepository } from '../../services/post-service/src/repositories/postRepository.js';
import { createUserRepository } from '../../services/user-service/src/repositories/userRepository.js';
import { createStoryRepository } from '../../services/post-service/src/repositories/storyRepository.js';

let seed;
const repository = createPostRepository({ pool });
beforeEach(async () => { seed = await resetDb(); });

test('failed insert and unauthorized delete roll back without changing stored posts', async () => {
  const countBefore = (await pool.query('SELECT COUNT(*) AS total FROM posts')).rows[0].total;
  await expect(repository.createPost({ authorId: '99999999-9999-4999-8999-999999999999', content: 'Must roll back #tag' })).rejects.toMatchObject({ code: '23503' });
  expect((await pool.query('SELECT COUNT(*) AS total FROM posts')).rows[0].total).toBe(countBefore);
  await expect(repository.deletePost({ postId: seed.seedPostId, authorId: USERS.regular2.id })).rejects.toMatchObject({ statusCode: 404 });
  expect(await repository.findByIdForOwnerAction(seed.seedPostId)).toMatchObject({ author_id: USERS.regular.id });
  // A failed transaction must return a clean, reusable connection to the pool.
  expect((await pool.query('SELECT 1 AS healthy')).rows[0].healthy).toBe(1);
});

test('private-state changes and missing comment updates cannot alter another author\'s content', async () => {
  await expect(repository.updatePostPrivacy({ postId: seed.seedPostId, authorId: USERS.regular2.id, privacy: 'only_me' })).rejects.toMatchObject({ statusCode: 404 });
  expect((await pool.query('SELECT privacy FROM posts WHERE id = $1', [seed.seedPostId])).rows[0].privacy).toBe('public');
  expect(await repository.findCommentById('not-a-number')).toBeNull();
  expect(await repository.findCommentById('99999999')).toBeNull();
  expect(await repository.updateComment({ postId: seed.seedPostId, commentId: 99999999, authorId: USERS.regular.id, content: 'Missing' })).toBeNull();
});

test('feed sorts normal comments newest first and soft-hidden comments last, including tied timestamps', async () => {
  const ids = [];
  for (const [content, soft] of [['Old normal', false], ['New normal', false], ['Tied normal', false], ['Soft hidden', true]]) {
    const comment = await repository.createComment({ postId: seed.seedPostId, authorId: USERS.regular.id, content, isSoftHidden: soft });
    ids.push(Number(comment.id));
  }
  await pool.query("UPDATE comments SET created_at = CASE WHEN id = $1 THEN '2026-01-01'::timestamptz ELSE '2026-02-01'::timestamptz END WHERE post_id = $2", [ids[0], seed.seedPostId]);
  const posts = await repository.findVisiblePosts({ viewerId: USERS.regular.id });
  const comments = posts.find(post => String(post.id) === String(seed.seedPostId)).comments;
  expect(comments.map(comment => Number(comment.id))).toEqual([ids[2], ids[1], ids[0], ids[3]]);
});

test('saved-post validation rejects anonymous or malformed IDs and preserves existing saves', async () => {
  await expect(repository.toggleSavePost({ userId: null, postId: seed.seedPostId })).rejects.toMatchObject({ statusCode: 401 });
  await expect(repository.toggleSavePost({ userId: USERS.regular.id, postId: 'invalid' })).rejects.toMatchObject({ statusCode: 400 });
  await repository.toggleSavePost({ userId: USERS.regular.id, postId: seed.seedPostId });
  const saved = await repository.getSavedPosts({ userId: USERS.regular.id });
  expect(saved.map(post => String(post.id))).toContain(String(seed.seedPostId));
});

test('profile reads expire cooldowns and clear every stale sanction field in PostgreSQL', async () => {
  const users = createUserRepository({ pool });
  await pool.query("UPDATE users SET status='cooldown', cooldown_until=NOW()-INTERVAL '1 hour', cooldown_reason='expired', cooldown_violation_text='old' WHERE id=$1", [USERS.regular.id]);
  expect(await users.findProfileById(USERS.regular.id, USERS.regular2.id)).toMatchObject({ status: 'active', cooldown_until: null, cooldown_reason: null, cooldown_violation_text: null });
  expect((await pool.query('SELECT status,cooldown_reason,cooldown_violation_text FROM users WHERE id=$1', [USERS.regular.id])).rows[0]).toEqual({ status: 'active', cooldown_reason: null, cooldown_violation_text: null });
});

test('development user provisioning sanitizes defaults and remains idempotent', async () => {
  const users = createUserRepository({ pool });
  const id = '99999999-9999-4999-8999-999999999999';
  const created = await users.ensureUserExists({ id });
  expect(created).toMatchObject({ id, username: 'user_99999999999949998999999999999999', full_name: 'Người dùng' });
  expect(await users.ensureUserExists({ id, fullName: 'Must not overwrite' })).toMatchObject({ full_name: 'Người dùng' });
  expect((await pool.query('SELECT COUNT(*)::int AS total FROM users WHERE id=$1', [id])).rows[0].total).toBe(1);
});

test('sanction guards reject missing targets and invalid actions without changing an active account', async () => {
  const users = createUserRepository({ pool });
  await expect(users.updateSanctionStatus({targetUserId:'99999999-9999-4999-8999-999999999999',action:'ban',actorId:USERS.admin.id})).rejects.toMatchObject({statusCode:404});
  await expect(users.updateSanctionStatus({targetUserId:USERS.regular.id,action:'invalid',actorId:USERS.admin.id})).rejects.toMatchObject({statusCode:400});
  expect((await users.findById(USERS.regular.id)).status).toBe('active');
});

test('comment and pin validation cannot mutate content for malformed or foreign identifiers', async () => {
  await expect(repository.createComment({postId:seed.seedPostId,authorId:USERS.regular.id,parentId:'invalid',content:'Bad parent'})).rejects.toMatchObject({statusCode:400});
  await expect(repository.setPostPinned({postId:'invalid',authorId:USERS.regular.id,isPinned:true})).rejects.toMatchObject({statusCode:400});
  expect(await repository.setPostPinned({postId:seed.seedPostId,authorId:USERS.regular2.id,isPinned:true})).toBeNull();
  expect(await repository.updateComment({postId:'bad',commentId:'bad',authorId:USERS.regular.id,content:'Invalid'})).toBeNull();
  expect(await repository.getSavedPosts({userId:null})).toEqual([]);
});

test('story privacy is enforced for anonymous users, nonfriends, and moderation holds', async () => {
  const stories=createStoryRepository({pool});
  const story=await stories.createStory({authorId:USERS.regular.id,storyType:'text',textContent:'Private story',privacy:'friends'});
  expect(await stories.getStoryById(story.id)).toBeNull();
  expect(await stories.getStoryById(story.id,USERS.regular2.id)).toBeNull();
  await pool.query('UPDATE stories SET privacy=$1 WHERE id=$2',['private',story.id]);
  expect(await stories.getStoryById(story.id,USERS.regular2.id)).toBeNull();
  await pool.query("UPDATE stories SET privacy='public',media_moderation_status='pending_review' WHERE id=$1",[story.id]);
  expect(await stories.getStoryById(story.id,USERS.regular2.id)).toBeNull();
  expect(await stories.getStoryById(story.id,USERS.regular.id)).toMatchObject({textContent:'Private story'});
});

test('expired stories expose only expiry metadata and are archived idempotently', async () => {
  const stories=createStoryRepository({pool});
  const story=await stories.createStory({authorId:USERS.regular.id,storyType:'text',textContent:'Expired private text',expiresAt:new Date(Date.now()-1000)});
  expect(await stories.getStoryById(story.id,USERS.regular2.id)).toMatchObject({isExpired:true,canView:false,textContent:null,mediaUrl:null});
  expect(await stories.archiveExpiredStories()).toBe(1);
  expect(await stories.archiveExpiredStories()).toBe(0);
  expect(await stories.listUserStories({targetUserId:null})).toBeNull();
  expect(await stories.markStoryAsViewed({storyId:null,viewerId:USERS.regular.id})).toBe(false);
  expect(await stories.getStoryViewers({storyId:999999,authorId:USERS.regular.id})).toBeNull();
  await expect(stories.reactToStory({storyId:story.id,userId:USERS.regular.id,reactionType:'invalid'})).rejects.toThrow('không hợp lệ');
});
