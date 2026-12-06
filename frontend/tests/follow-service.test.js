import test from 'node:test';
import assert from 'node:assert/strict';
import { vi } from 'vitest';

const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

const { friendService } = await import('../src/services/friendService.js');

test('friendService follow, unfollow, following, followers, and follow-status APIs', async () => {
  const validJwt = `hdr.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.sig`;
  localStorage.setItem('nexussocial_token', validJwt);

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      if (url.endsWith('/following')) {
        return { ok: true, json: async () => [10, '20'] };
      }
      if (url.endsWith('/followers')) {
        return { ok: true, json: async () => ['u3'] };
      }
      if (url.endsWith('/follow-status/u2')) {
        return { ok: true, json: async () => ({ target_user_id: 'u2', is_following: true, followers_count: 5, following_count: 2 }) };
      }
      if (url.endsWith('/follow/u2') && opts.method === 'POST') {
        return { ok: true, json: async () => ({ success: true, data: { target_user_id: 'u2', is_following: true } }) };
      }
      if (url.endsWith('/follow/u2') && opts.method === 'DELETE') {
        return { ok: true, json: async () => ({ success: true, data: { target_user_id: 'u2', is_following: false } }) };
      }
      return { ok: false, json: async () => ({ detail: 'error' }) };
    });

    assert.deepEqual(await friendService.getFollowingIds(), ['10', '20']);
    assert.deepEqual(await friendService.getFollowerIds(), ['u3']);
    const status = await friendService.getFollowStatus('u2');
    assert.equal(status.is_following, true);
    assert.equal(status.followers_count, 5);

    const followRes = await friendService.followUser('u2');
    assert.equal(followRes.success, true);
    assert.equal(followRes.data.is_following, true);

    const unfollowRes = await friendService.unfollowUser('u2');
    assert.equal(unfollowRes.success, true);
    assert.equal(unfollowRes.data.is_following, false);

    // Fallback when token missing
    localStorage.removeItem('nexussocial_token');
    assert.equal(await friendService.getFollowingIds(), null);
    assert.equal(await friendService.getFollowerIds(), null);
    assert.equal((await friendService.getFollowStatus('u2')).is_following, false);
  } finally {
    globalThis.fetch = originalFetch;
    localStorage.removeItem('nexussocial_token');
  }
});
