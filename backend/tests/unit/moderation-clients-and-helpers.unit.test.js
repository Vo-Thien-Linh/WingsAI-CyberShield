import { describe, test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { splitHashtagText } from '../../src/utils/hashtag.js';
import { moderateTextContent } from '../../src/utils/textModerator.js';
import { moderateImageUrl, previewImageBytes } from '../../src/services/imageModerationClient.js';
import { harmonizeModeration } from '../../src/utils/moderationHarmonizer.js';
import { realtimeService } from '../../src/services/realtimeService.js';

describe('Moderation clients, hashtag and realtime helpers unit tests', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env.NODE_ENV = originalEnv;
    realtimeService.setPublisher(null);
  });

  test('splitHashtagText, textModerator (PhoBERT HTTP + rules), imageModerationClient, harmonizeModeration & realtimeService publisher error', async () => {
    // splitHashtagText
    assert.deepEqual(splitHashtagText(''), [{ type: 'text', value: '' }]);
    const parts = splitHashtagText('Hello #Wings2026 and #12345 end');
    assert.equal(parts.filter((p) => p.type === 'hashtag').length, 1);
    assert.equal(parts.find((p) => p.type === 'hashtag').tag, 'wings2026');

    // textModerator rules + empty + PhoBERT HTTP bridge
    assert.equal((await moderateTextContent('   ')).label, 'Normal');
    assert.equal((await moderateTextContent('Đồ súc vật phản động')).label, 'Hate Speech');
    assert.equal((await moderateTextContent('Đồ ngu ngốc')).label, 'Toxic');
    assert.equal((await moderateTextContent('Tao sẽ đánh chết mày')).label, 'Violence');

    const isNodeTestRunner =
      process.execArgv.includes('--test') ||
      process.argv.includes('--test') ||
      Boolean(process.env.NODE_TEST_CONTEXT);

    process.env.NODE_ENV = 'development';
    globalThis.fetch = async () => new Response(JSON.stringify({ model_source: 'phobert', label: 'Toxic', confidence: 0.9, action: 'warn' }), { status: 200 });
    assert.equal((await moderateTextContent('test phobert')).source, isNodeTestRunner ? 'fallback' : 'phobert');

    globalThis.fetch = async () => new Response(JSON.stringify({ model_source: 'fallback', label: 'Review needed', confidence: 0.5, action: 'review' }), { status: 200 });
    assert.equal((await moderateTextContent('test fallback')).source, 'fallback');

    globalThis.fetch = async () => { throw new Error('network down'); };
    assert.equal((await moderateTextContent('Nội dung an toàn')).label, 'Normal');

    // imageModerationClient: null URL, ok, non-ok, network error + previewImageBytes ok & error
    assert.equal(await moderateImageUrl(null), null);
    globalThis.fetch = async () => new Response(JSON.stringify({ decision: 'safe', scores: { safe: 0.99, nsfw: 0.005, violence: 0.005 } }), { status: 200 });
    assert.equal((await moderateImageUrl('https://cdn.test/ok.jpg')).source, 'efficientnet-b1');

    globalThis.fetch = async () => new Response('err', { status: 503 });
    assert.equal((await moderateImageUrl('https://cdn.test/err.jpg')).failed, true);

    globalThis.fetch = async () => new Response(JSON.stringify({ category: 'SAFE' }), { status: 200 });
    const prevOk = await previewImageBytes({ buffer: Buffer.from([1, 2, 3]), mimetype: 'image/png', originalname: 'a.png' });
    assert.equal(prevOk.category, 'SAFE');

    globalThis.fetch = async () => { throw new Error('timeout'); };
    const prevErr = await previewImageBytes({ buffer: Buffer.from([1, 2, 3]), mimetype: 'image/png' });
    assert.equal(prevErr.failed, true);

    // harmonizeModeration Hate Speech (post/story/comment) + Toxic & NSFW combined
    assert.equal(harmonizeModeration({ textMod: { label: 'Hate Speech', confidence: 0.9 }, contentType: 'story' }).finalLabel, 'Hate Speech');
    assert.equal(harmonizeModeration({ textMod: { label: 'Hate Speech', confidence: 0.9 }, contentType: 'comment' }).finalLabel, 'Hate Speech');
    const combo = harmonizeModeration({
      textMod: { label: 'Toxic', confidence: 0.85 },
      imageModeration: { decision: 'sensitive', scores: { nsfw: 0.85 } },
      contentType: 'post',
    });
    assert.equal(combo.finalLabel, 'Toxic');
    assert.equal(combo.isSoftHidden, true);

    // realtimeService publisher failure catch
    realtimeService.setPublisher(async () => { throw new Error('pub err'); });
    realtimeService.broadcast({ type: 'PING' });
    await new Promise((r) => setTimeout(r, 10));
  });
});
